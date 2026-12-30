import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { parseImportJson } from './contract.js';
import { inspectCandidate, type HumanDecision } from './human-review.js';
import type { ImportSection, SourceRecord, ValidationManifest } from './contract.js';
import { choiceEntries, hasExplanationVisual, hasQuestionVisual, questionTable, recordsFromRoot, sourceDigest, sourceRef, vrPassageIssues } from './validate.js';

const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const visuals = (row: SourceRecord) => Array.isArray(row.visuals) ? row.visuals.length : 0;
const cards = (row: SourceRecord) => row.format === 'five_yes_no';

// A pending review is never an ImportedQuestion. Only project display fields for
// one row at a time. In particular, omit source images, paths and review metadata.
function displayRow(row: SourceRecord) {
  const captured = ['review', 'official'].includes(text(row.explanation_source))
    && (row.explanation_read as SourceRecord | undefined)?.status === 'captured';
  return {
    prompt: text(row.prompt_or_combined_text),
    stimulus: text(row.stimulus),
    table: questionTable(row),
    choices: cards(row) ? [] : choiceEntries(row),
    answer: cards(row) ? '' : text(row.correct_answer),
    explanation: captured ? text(row.explanation) : '',
    statements: cards(row) && Array.isArray(row.statements) ? row.statements.map(statement => ({
      text: text(statement.statement), answer: text(statement.answer),
      explanation: captured ? text(statement.explanation) : '',
    })) : [],
    questionVisual: hasQuestionVisual(row),
    explanationVisual: hasExplanationVisual(row),
  };
}

function loadCheckpoint(section: ImportSection, files: string[]) {
  const [bank, candidates, auditBytes, statusBytes] = files.map(file => readFileSync(file));
  const audit = parseImportJson(auditBytes.toString()) as Record<string, unknown>;
  const status = parseImportJson(statusBytes.toString()) as Record<string, unknown>;
  const manifest = parseImportJson(candidates.toString()) as ValidationManifest;
  if (sha(bank) !== audit.bankSHA256 || audit.bankSHA256 !== status.bank_sha256
    || sha(candidates) !== audit.manifestSHA256 || manifest.section !== section
    || manifest.schemaVersion !== 2 || status.records !== audit.records
    || Object.keys(manifest.entries).length !== audit.eligible) throw Error('Checkpoint mismatch');

  const records = recordsFromRoot(parseImportJson(bank.toString()));
  const indexes = new Map<SourceRecord, number>();
  const refs = new Set<string>();
  const groups = new Map<string, SourceRecord[]>();
  const rows = records.filter((row, index) => {
    const ref = sourceRef(row, section, index);
    const entry = manifest.entries[ref];
    if (!entry) return false;
    if (entry.validated !== false || row.section !== section || refs.has(ref)
      || entry.sourceDigest !== sourceDigest(row)) throw Error('Invalid review candidate');
    refs.add(ref);
    indexes.set(row, index);
    if (section === 'VR') {
      const group = text(row.group_id);
      const members = groups.get(group) ?? [];
      members.push(row);
      groups.set(group, members);
    }
    return true;
  });
  if (records.length !== audit.records || rows.length !== audit.eligible || groups.has('')
    || [...groups.values()].some(members => vrPassageIssues(members.map(row => ({
      stimulus: text(row.stimulus), prompt: text(row.prompt_or_combined_text), options: choiceEntries(row),
      type: row.format === 'true_false_cant_tell' ? 'tfct' : 'single',
    }))).length)) throw Error('Incomplete checkpoint');
  // Older exports can interleave passages. Group for display only, retaining
  // source indices for the digest and per-record human decision.
  const ordered = section === 'VR' ? [...groups.values()].flat() : rows;
  const filters = { all: ordered, cards: ordered.filter(cards), visuals: ordered.filter(visuals) };
  return {
    filters, indexes, manifest, checkpoint: audit.bankSHA256 as string,
    summary: {
      section, saved: records.length, candidates: rows.length, cards: filters.cards.length,
      visualRows: filters.visuals.length, placements: rows.reduce((sum, row) => sum + visuals(row), 0),
      passages: groups.size,
    },
  };
}

// The monitor atomically replaces these files. Do not mix generations or fall
// back to cached rows while it is writing a new bank or candidate manifest.
export function savedReviewReader(root: string, validation = false) {
  const cache = new Map<ImportSection, { stamp: string; data: ReturnType<typeof loadCheckpoint> }>();
  return (section: ImportSection, filter: 'all' | 'cards' | 'visuals', position: number, decision?: HumanDecision) => {
    if (!['all', 'cards', 'visuals'].includes(filter) || (decision !== undefined && !validation)) throw Error('Invalid request');
    if (!['QR', 'VR', 'DM'].includes(section) || !Number.isSafeInteger(position) || position < 1) throw Error('Invalid selection');
    const dir = resolve(root, 'data/imported/continuous', section.toLowerCase());
    const files = ['bank.json', 'candidates.json', 'integration.json', 'status.json'].map(name => resolve(dir, name));
    const fingerprint = () => files.map(file => {
      if (realpathSync(file) !== file) throw Error('Unexpected link');
      const stats = statSync(file, { bigint: true });
      if (!stats.isFile()) throw Error('Invalid checkpoint');
      return [stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join('-');
    }).join('/');
    const stamp = fingerprint();
    let checkpoint = cache.get(section);
    if (checkpoint?.stamp !== stamp) {
      checkpoint = { stamp, data: loadCheckpoint(section, files) };
      if (fingerprint() !== stamp) throw Error('Checkpoint changed');
      cache.set(section, checkpoint);
    }
    const { summary, filters } = checkpoint.data;
    const selection = filters[filter];
    const index = Math.min(position, selection.length);
    const source = selection[index - 1];
    const row = source ? displayRow(source) : null;
    if (decision !== undefined && (!decision || !row?.explanation || index !== position)) throw Error('Unavailable decision');
    const review = validation && row?.explanation ? inspectCandidate(root, section, source,
      checkpoint.data.indexes.get(source)!, checkpoint.data.checkpoint, checkpoint.data.manifest, decision) : undefined;
    const passage = section === 'VR' && source && filter === 'all' ? {
      number: Math.ceil(index / 4), question: (index - 1) % 4 + 1,
      category: source.format === 'true_false_cant_tell' ? 'T/F/CT' : 'Reading Comprehension',
    } : undefined;
    return { ...summary, total: selection.length, position: index, row, review, passage };
  };
}

export function savedReviewPlugin(validation = false): Plugin {
  return {
    name: 'local-saved-review', apply: 'serve',
    configureServer(server) {
      const read = savedReviewReader(realpathSync(server.config.root), validation);
      server.middlewares.use('/__saved-review', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const match = /^\/(QR|VR|DM)\/(all|cards|visuals)\/([1-9]\d{0,6})$/.exec(req.url ?? '');
        const approve = validation && req.method === 'POST' && req.headers.origin === 'http://' + req.headers.host
          && req.headers['content-type'] === 'application/json' && req.headers['sec-fetch-mode'] === 'same-origin';
        if (!match || (!approve && req.method !== 'GET') || req.socket.remoteAddress !== '127.0.0.1'
          || req.headers.host !== '127.0.0.1:' + req.socket.localPort
          || req.headers['sec-fetch-site'] !== 'same-origin' || req.headers['x-saved-review'] !== '1'
          || (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) {
          res.statusCode = 404;
          return res.end();
        }
        try {
          let decision: HumanDecision | undefined;
          if (approve) {
            const chunks: Buffer[] = [];
            let length = 0;
            for await (const chunk of req) {
              if ((length += chunk.length) > 8192) throw Error('Invalid decision');
              chunks.push(chunk);
            }
            decision = parseImportJson(Buffer.concat(chunks).toString()) as HumanDecision;
          }
          const result = read(match[1] as ImportSection, match[2] as 'all' | 'cards' | 'visuals', Number(match[3]), decision);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(approve ? { recorded: result.review?.recorded === true } : result));
        } catch {
          res.statusCode = 503;
          res.end();
        }
      });
    },
  };
}
