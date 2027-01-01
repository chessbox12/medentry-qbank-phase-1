import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { catalogue, clockStopped, responseTimeMs, scoreRound, startRound, targetMs, timerValue } from '../../src/trainers/catalogue.js';
import { trainerIds, type TrainerId } from '../../src/trainers/model.js';
import {
  clockText, emptyStore, finishRound, loadProgress, parseStore, progressSession, saveProgress, storeKey, trainerFromSlug,
  type Pace, type Round, type TrainerStore,
} from '../../src/trainers/progress.js';
import { equations, graphCount, keypadSequence } from '../../src/trainers/quantitative.js';
import { readingDurationMs } from '../../src/trainers/verbal.js';

const started = 1_800_000_000_000;
const seed = 0x2357;
const settings = (level = 1, pace: Pace = 1): TrainerStore => ({ ...emptyStore(), level, pace });
const roundFor = (id: TrainerId, level = 1, pace: Pace = 1) => startRound(id, settings(level, pace), seed, started);

describe('Trainer catalogue and clocks', () => {
  it('exposes every trainer through exactly one route and an independent storage key', () => {
    expect(Object.keys(catalogue).sort()).toEqual([...trainerIds].sort());
    expect(new Set(trainerIds.map(storeKey)).size).toBe(trainerIds.length);
    for (const id of trainerIds) {
      expect(trainerFromSlug(id + '-trainer')).toBe(id);
      expect(trainerFromSlug(id)).toBeUndefined();
      const [name, seconds, instructions, tips] = catalogue[id];
      expect(name).toBeTruthy();
      expect(seconds).toBeGreaterThan(0);
      expect(instructions.length).toBeGreaterThan(25);
      expect(tips.length).toBeGreaterThan(25);
    }
    expect(trainerFromSlug(undefined)).toBeUndefined();
    expect(trainerFromSlug('unknown-trainer')).toBeUndefined();
  });

  it('starts a reproducible blank round with a valid score and a positive target at all settings', () => {
    for (const id of trainerIds) {
      for (let level = 1; level <= 10; level++) {
        const limits: number[] = [];
        for (const pace of [1, 1.5, 2] as const) {
          const round = roundFor(id, level, pace);
          expect(round).toMatchObject({ id, level, pace, started, seed, elapsedMs: 0, data: {} });
          expect(round.limitMs).toBeGreaterThan(0);
          expect(roundFor(id, level, pace)).toEqual(round);
          const score = scoreRound(round);
          expect(score.correct).toBe(0);
          expect(score.total).toBeGreaterThan(0);
          expect(score.explanation).toBeTruthy();
          limits.push(round.limitMs);
        }
        expect(limits[0]).toBeLessThan(limits[1]);
        expect(limits[1]).toBeLessThan(limits[2]);
      }
    }
  });

  it('rounds countdowns up, countups down and crosses the minute boundary without a negative display', () => {
    expect(clockText(59_999, true)).toBe('01:00');
    expect(clockText(59_999)).toBe('00:59');
    expect(clockText(60_000)).toBe('01:00');
    expect(clockText(60_001, true)).toBe('01:01');
    expect(clockText(-20)).toBe('00:00');
    expect(clockText(6_000_100)).toBe('100:00');
    for (const id of trainerIds) {
      if (id === 'speed-reading' || id === 'graph-table') continue;
      const round = roundFor(id);
      expect(timerValue(round)).toEqual({ label: 'Time', value: round.limitMs, up: false });
      expect(timerValue({ ...round, elapsedMs: round.limitMs })).toMatchObject({ value: 0 });
      const overtime = timerValue({ ...round, elapsedMs: round.limitMs + 1_250 });
      expect(overtime).toEqual({ label: 'Additional Time', value: 1_250, up: true });
    }
  });

  it('stops the keypad clock on the final correct key, including after reload', () => {
    for (const level of [1, 2, 3, 5, 7, 8, 10]) {
      const round = roundFor('numeric-keypad', level);
      const target = keypadSequence(round.seed, level);
      const keys = [...target.slice(0, -1), '0'];
      round.data.keys = keys.join(',');
      expect(clockStopped(round)).toBe(false);
      round.data.keys += ',=';
      expect(clockStopped(round)).toBe(true);
      const restored = parseStore(JSON.stringify({ ...settings(level), draft: round }), round.id);
      expect(clockStopped(restored.draft!)).toBe(true);
    }
  });

  it('gives reading and comprehension separate clocks, with extra time applied to comprehension', () => {
    for (const level of [1, 5, 10]) {
      for (const pace of [1, 1.5, 2] as const) {
        const round = roundFor('speed-reading', level, pace);
        const duration = readingDurationMs(seed, level, round.reportId);
        expect(round.limitMs).toBe(duration + 60_000 * pace);
        expect(responseTimeMs(round)).toBe(0);
        expect(responseTimeMs({ ...round, elapsedMs: duration + 8_000 }) / 4).toBe(2_000);
        expect(timerValue({ ...round, elapsedMs: duration })).toMatchObject({ value: 0, up: true });
        expect(timerValue({ ...round, elapsedMs: duration + 12_345 })).toMatchObject({ value: 12_345, up: true });
      }
    }
  });

  it('starts graph steps independently and freezes a checked response until the next step', () => {
    for (const level of [1, 5, 10]) {
      const round = roundFor('graph-table', level, 1.5);
      const target = targetMs('graph-table', level, round.pace);
      expect(round.limitMs).toBe(target * 2 * graphCount(level));
      expect(timerValue(round).value).toBe(target);
      const measure = { ...round, elapsedMs: 9_000, data: { stepStart: '5000' } };
      expect(timerValue(measure).value).toBe(target - 4_000);
      expect(timerValue({ ...measure, elapsedMs: 5000 + target + 3210 })).toEqual({
        label: 'Additional Time', value: 3210, up: true,
      });
      const checked = { ...measure, data: { ...measure.data, locked: '1', stepEnd: '8500' } };
      expect(timerValue({ ...checked, elapsedMs: 66_000 }).value).toBe(target - 3_500);
      expect(timerValue({ ...measure, elapsedMs: 66_000, data: { stepStart: '66000' } }).value).toBe(target);
    }
  });
});

describe('Trainer results and persistence', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('round-trips independent drafts and histories for all trainers without losing selections, level or timing', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, raw: string) => values.set(key, raw),
    });
    for (const id of trainerIds) {
      const draft = { ...roundFor(id, 3, 1.5), data: { answer0: '2', index: '1' }, elapsedMs: 4_576 };
      saveProgress(id, { ...settings(3, 1.5), draft });
    }
    for (const id of trainerIds) {
      const state = loadProgress(id);
      const draft = state.draft!;
      expect(draft).toMatchObject({ id, pace: 1.5, level: 3, seed, elapsedMs: 4_576, data: { answer0: '2', index: '1' } });
      const score = scoreRound(draft);
      const next = finishRound(state, draft, score, started + 6_000);
      saveProgress(id, next);
      const loaded = loadProgress(id);
      expect(loaded.draft).toBeUndefined();
      expect(loaded.history).toHaveLength(1);
      expect(loaded.history[0]).toMatchObject({ ...draft, ...score });
      expect(scoreRound(loaded.history[0])).toEqual(score);
    }
    expect(values.size).toBe(trainerIds.length);
  });

  it('rejects invalid and foreign drafts and results, keeping neighbouring valid results', () => {
    const id = 'arithmetic';
    const draft = { ...roundFor(id), data: { answer0: '5', index: '10' } };
    const result = finishRound(emptyStore(), draft, scoreRound(draft), started + 1).history[0];
    const history = [result, null, { ...result, id: 'inference' }, { ...result, total: 0 },
      { ...result, correct: -1 }, { ...result, correct: result.total + 1 },
      { ...result, points: 251 }, { ...result, completed: -1 }, { ...result, explanation: 9 }];
    for (const broken of [
      { id: 'keyword-scanning' }, { seed: 2.5 }, { level: 11 }, { pace: 3 }, { started: -1 }, { elapsedMs: -1 },
      { limitMs: 0 }, { data: [] }, { data: { index: '-1' } }, { data: { answer0: {} } },
    ]) {
      const raw = JSON.stringify({ draft: { ...draft, ...broken }, history, level: 0, pace: 8 });
      const restored = parseStore(raw, id);
      expect(restored.draft).toBeUndefined();
      expect(restored.history).toEqual([result]);
      expect(restored).toMatchObject({ level: 1, pace: 1, automatic: true });
    }
    expect(parseStore(null, id)).toEqual(emptyStore());
    expect(parseStore('null', id)).toEqual(emptyStore());
    expect(parseStore('{}', id)).toEqual(emptyStore());
  });

  it.each(trainerIds)('preserves a damaged %s draft through a new round without scoring or duplicating it', id => {
    const damaged = { ...roundFor(id), elapsedMs: -1, data: { marker: 'synthetic' } };
    let raw = JSON.stringify({ ...emptyStore(), draft: damaged });
    vi.stubGlobal('localStorage', {
      getItem: () => raw,
      setItem: (_: string, value: string) => { raw = value; },
    });
    const session = progressSession(id);
    const state = session.read();
    expect(state).toMatchObject({ unverifiedDrafts: [damaged], history: [], draft: undefined });
    const fresh = startRound(id, state, seed + 1, started + 10);
    session.write({ ...state, draft: fresh });
    const resumed = session.read();
    expect(resumed).toMatchObject({ draft: fresh, unverifiedDrafts: [damaged] });
    session.write(finishRound(resumed, fresh, scoreRound(fresh), started + 20));
    const saved = session.read();
    expect(saved.history).toHaveLength(1);
    expect(saved.history[0].seed).toBe(fresh.seed);
    expect(saved.draft).toBeUndefined();
    expect(saved.unverifiedDrafts).toEqual([damaged]);
  });

  it.each(trainerIds)('keeps damaged %s recovery records separate on repeated saves', id => {
    const valid = roundFor(id);
    const previous = { ...valid, seed: seed + 1, started: started - 100 };
    const result = finishRound(emptyStore(), previous, scoreRound(previous), started - 1).history[0];
    // These fields should be arrays. Even plausible-looking individual
    // records in them must neither be restored nor disappear on the next save.
    const oldDraft = { ...valid, seed: seed + 2 };
    const oldResult = { ...result, started: started - 200 };
    const broken = { ...result, points: -1 };
    let raw = JSON.stringify({ ...emptyStore(), draft: valid, history: [broken, result],
      unverifiedDrafts: oldDraft, unverifiedHistory: oldResult });
    vi.stubGlobal('localStorage', {
      getItem: () => raw,
      setItem: (_: string, next: string) => { raw = next; },
    });
    for (const automatic of [false, true]) {
      const session = progressSession(id);
      const state = session.read();
      expect(state.draft).toEqual(valid);
      expect(state.history).toEqual([result]);
      expect(session.write({ ...state, automatic }).state.unavailable).toBe(false);
      expect(JSON.parse(raw)).toMatchObject({
        automatic, unverifiedDrafts: [oldDraft], unverifiedHistory: [oldResult, broken],
      });
    }
  });

  it('never counts one saved round twice or resumes a completed round from a stale draft', () => {
    for (const id of trainerIds) {
      const draft = roundFor(id);
      const saved = finishRound(emptyStore(), draft, scoreRound(draft), started + 1).history[0];
      const other = { ...draft, seed: seed + 1 };
      const sameTime = finishRound(emptyStore(), other, scoreRound(other), started + 1).history[0];
      const history = [saved, sameTime, { ...saved, completed: started + 10 }];
      const load = (round: Round) => parseStore(JSON.stringify({ history, draft: round }), id);
      expect(load(draft).history).toEqual([saved, sameTime]);
      expect(load(draft).draft).toBeUndefined();
      const retry = { ...draft, started: started + 1 };
      expect(load(retry).draft).toEqual(retry);
    }
  });

  it('refuses stale pause and exit writes before a cross-tab storage event arrives', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, raw: string) => values.set(key, raw),
    });
    for (const id of trainerIds) {
      const live = progressSession(id);
      const other = progressSession(id);
      const draft = roundFor(id);
      const state = { ...live.read(), draft };
      expect(live.write(state).conflict).toBe(false);
      const stale = other.read();
      const completed = finishRound(state, draft, scoreRound(draft), started + 20);
      expect(live.write(completed).conflict).toBe(false);
      const snapshot = values.get(storeKey(id));
      const pause = other.write({ ...stale, draft: { ...draft, elapsedMs: 4200 } });
      expect(pause.conflict).toBe(true);
      expect(pause.state.draft).toBeUndefined();
      expect(pause.state.history).toEqual(completed.history);
      expect(values.get(storeKey(id))).toBe(snapshot);
      expect(other.refresh()).toBeUndefined();
      const retry = { ...pause.state, draft: { ...draft, started: started + 100 } };
      expect(other.write(retry).conflict).toBe(false);
      expect(live.write(completed)).toMatchObject({ conflict: true, state: { draft: retry.draft } });
      values.delete(storeKey(id));
      expect(other.write(retry)).toEqual({ conflict: true, state: emptyStore() });
      expect(values.has(storeKey(id))).toBe(false);
      expect(live.refresh()).toEqual(emptyStore());
      expect(live.refresh()).toBeUndefined();
    }
  });

  it.each(['{bad', '', 'null', '[]', '{}', '{"history":7}'])('preserves unreadable progress until recovery (%s)', raw => {
    let value = raw;
    const setItem = vi.fn((_: string, next: string) => { value = next; });
    vi.stubGlobal('localStorage', { getItem: () => value, setItem });
    for (const id of trainerIds) {
      value = raw;
      setItem.mockClear();
      const tab = progressSession(id);
      const state = tab.read();
      expect(state.unavailable).toBe(true);
      const draft = roundFor(id);
      expect(tab.write({ ...state, draft })).toMatchObject({ conflict: false, state: { unavailable: true, draft } });
      expect(saveProgress(id, { ...state, draft }).unavailable).toBe(true);
      expect(setItem).not.toHaveBeenCalled();
      expect(value).toBe(raw);
      value = JSON.stringify({ ...emptyStore(), level: 3 });
      expect(tab.refresh()?.level).toBe(3);
      expect(tab.write({ ...emptyStore(), level: 4 }).state.unavailable).toBe(false);
      expect(loadProgress(id).level).toBe(4);
    }
  });

  it('keeps failed saves across route changes without overriding newer data or explicit exits', () => {
    const values = new Map<string, string>();
    let blocked = true;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, raw: string) => { if (blocked) throw Error('Quota'); values.set(key, raw); },
    });
    for (const id of trainerIds) {
      const first = progressSession(id, true);
      const draft = { ...roundFor(id), elapsedMs: 4321 };
      blocked = true;
      first.write({ ...first.read(), draft });
      expect(loadProgress(id).draft).toEqual(draft);
      const reopened = progressSession(id, true);
      const recovered = reopened.read();
      expect(recovered).toMatchObject({ draft, unavailable: true });
      blocked = false;
      expect(reopened.write(recovered).state.unavailable).toBe(false);
      expect(progressSession(id).read().draft).toEqual(draft);
      blocked = true;
      reopened.write({ ...recovered, draft: { ...draft, elapsedMs: 9000 } });
      values.set(storeKey(id), JSON.stringify({ ...emptyStore(), level: 5 }));
      expect(loadProgress(id)).toMatchObject({ level: 5, draft: undefined });
      values.set(storeKey(id), '{broken');
      const damaged = progressSession(id, true);
      damaged.write({ ...damaged.read(), draft });
      expect(loadProgress(id).draft).toEqual(draft);
      damaged.abandon();
      expect(loadProgress(id).draft).toBeUndefined();
      expect(values.get(storeKey(id))).toBe('{broken');
    }
  });

  it('recovers the same running draft after a temporary quota failure', () => {
    const id = 'arithmetic';
    let storage: string | null = null;
    let full = true;
    vi.stubGlobal('localStorage', {
      getItem: () => storage,
      setItem: (_: string, raw: string) => { if (full) throw Error('Quota'); storage = raw; },
    });
    const tab = progressSession(id);
    const draft = roundFor(id);
    const failed = tab.write({ ...tab.read(), draft });
    expect(failed).toMatchObject({ conflict: false, state: { unavailable: true, draft } });
    full = false;
    expect(tab.write(failed.state)).toMatchObject({ conflict: false, state: { unavailable: false, draft } });
    expect(loadProgress(id).draft).toEqual(draft);
  });

  it('keeps invalid point totals out of the graph without losing valid neighbouring results', () => {
    const draft = { ...roundFor('arithmetic'), elapsedMs: 100_000 };
    draft.data = Object.fromEntries(equations(draft.seed, draft.level).map(({ answer }, i) => ['answer' + i, String(answer)]));
    const correct = finishRound(emptyStore(), draft, scoreRound(draft), started + 1).history[0];
    expect(correct).toMatchObject({ correct: 10, total: 10, points: 200 });
    const invalid = [{ ...correct, started: 2, points: 250 },
      { ...correct, started: 3, correct: 0 }, { ...correct, started: 4, total: Number.MAX_SAFE_INTEGER + 1 }];
    expect(parseStore(JSON.stringify({ history: [invalid[0], correct, ...invalid.slice(1)] }), 'arithmetic').history).toEqual([correct]);
  });

  it('explains a missed target even when the displayed score and average speed round to the same values', async () => {
    const { ResultsPanel } = await import('../../src/trainers/' + 'ResultsPanel.tsx');
    for (const pace of [1, 1.5, 2] as const) {
      const draft = roundFor('arithmetic', 1, pace);
      draft.data = Object.fromEntries(equations(draft.seed, 1).map(({ answer }, i) => ['answer' + i, String(answer)]));
      const review = (extra: number) => {
        const round = { ...draft, elapsedMs: draft.limitMs + extra };
        const { history } = finishRound(settings(1, pace), round, scoreRound(round), started + round.elapsedMs);
        return renderToStaticMarkup(createElement(ResultsPanel, { history, result: history[0], retry: vi.fn(), open: vi.fn() }));
      };
      const onTime = review(0);
      const late = review(123);
      for (const result of [onTime, late]) expect(result).toContain('250 points');
      expect(onTime).toContain('Novice');
      expect(onTime).toContain('Within target');
      expect(late).toContain('Beginner');
      expect(late).toContain('Less than 1 second over target');
      expect(review(65_000)).toContain('01:05 over target');
    }
  });

  it('renders the last ten scores in order, all earlier review links and lifetime statistics', async () => {
    const { Performance } = await import('../../src/trainers/' + 'ResultsPanel.tsx');
    const draft = { ...roundFor('arithmetic'), elapsedMs: 1500 };
    let store = emptyStore();
    for (let i = 0; i < 22; i++) {
      store = finishRound(store, { ...draft, started: started + i },
        { correct: i % 10, total: 10, explanation: 'Test' }, started + 5000 + i);
    }
    const markup = renderToStaticMarkup(createElement(Performance, { id: draft.id, store, title: 'Arithmetic Trainer', open: vi.fn() }));
    expect(markup).toContain('Last 10 attempts');
    expect(markup).toContain('Last 20 attempts');
    expect(markup).toContain('Points in chronological order, 50, 75, 100, 125, 150, 175, 200, 225, 0, 25');
    expect(markup).toContain('<title>225 points</title>');
    expect(markup.match(/<circle /g)).toHaveLength(10);
    expect(markup.match(/aria-label="Review attempt /g)).toHaveLength(10);
    expect(markup.match(/<button/g)).toHaveLength(22 + 10);
    expect(markup).toContain('aria-label="Review attempt 13,');
    expect(markup).toContain('aria-label="Review attempt 22,');
    expect(markup).toContain('<b>220</b>Total Questions');
    expect(markup).toContain('<b>00:33</b>Total Practice Time');
    expect(store.history[0].started).toBe(started + 21);
  });

  it('renders blank charts without dummy scores and uses the settled unit for every trainer', async () => {
    const { Performance } = await import('../../src/trainers/' + 'ResultsPanel.tsx');
    for (const id of trainerIds) {
      const title = catalogue[id][0] + ' Trainer';
      const markup = renderToStaticMarkup(createElement(Performance, { id, store: emptyStore(), title, open: vi.fn() }));
      expect(markup).toContain(title);
      expect(markup).toContain('No completed attempts');
      expect(markup).not.toMatch(/<circle |<polyline |<button/);
      expect(markup).toContain(['numeric-keypad', 'keyword-scanning'].includes(id) ? 'No. Attempts' : 'Total Questions');
    }
  });

  it('keeps the in-memory round intact on quota errors and recovers when storage works again', () => {
    const id = 'inference';
    const state = { ...settings(4), draft: roundFor(id, 4) };
    const blocked = () => { throw new Error('Storage unavailable'); };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(loadProgress(id)).toEqual({ ...emptyStore(), unavailable: true });
    const failed = saveProgress(id, state);
    expect(failed).toEqual({ ...state, unavailable: true });
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => '{bad', setItem });
    expect(loadProgress(id).history).toEqual([]);
    expect(saveProgress(id, failed)).toEqual({ ...state, unavailable: true });
    expect(setItem).not.toHaveBeenCalled();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem });
    expect(saveProgress(id, failed)).toEqual({ ...state, unavailable: false });
    expect(setItem).toHaveBeenCalledOnce();
  });

  it('restores only coherent clock checkpoints and rejects a forged pause on other trainers', () => {
    const restore = (draft: Round) => parseStore(JSON.stringify({ history: [], draft }), draft.id).draft;
    const graph = { ...roundFor('graph-table'), elapsedMs: 4000 };
    const locked = { step: '2', locked: '1', stepStart: '1200.5', stepEnd: '4000' };
    expect(restore({ ...graph, data: locked })).toMatchObject({ data: locked });
    expect(restore({ ...graph, data: { stepStart: '4000', stepEnd: '', locked: '' } })).toBeDefined();
    for (const invalid of [{ stepStart: '-1' }, { stepStart: 'Infinity' }, { stepStart: '4001' },
      { stepEnd: '0' }, { stepEnd: '4500' }, { stepEnd: 'bad' }, { step: '1' }]) {
      expect(restore({ ...graph, data: { ...locked, ...invalid } })).toBeUndefined();
    }
    expect(restore({ ...roundFor('syllogisms'), data: { locked: '1' } })).toBeUndefined();
  });

  it('records a single result per attempt, keeps the newest first, and does not mutate prior data', () => {
    const draft = { ...roundFor('arithmetic'), elapsedMs: 50_000 };
    const original = { ...emptyStore(), draft };
    const score = { correct: 8, total: 10, explanation: 'Eight correct.' };
    const first = finishRound(original, draft, score, started + 50_000);
    const duplicate = finishRound(first, draft, score, started + 50_999);
    expect(duplicate).toBe(first);
    expect(first.level).toBe(2);
    expect(first.history[0].points).toBe(200);
    expect(original.history).toEqual([]);
    expect(original.draft).toBe(draft);
    const retry = { ...draft, started: started + 55_000, level: 2, elapsedMs: 100_000 };
    const second = finishRound(first, retry, score, retry.started + retry.elapsedMs);
    expect(second.history.map(result => result.started)).toEqual([retry.started, started]);
    expect(second.history[0].points).toBeLessThan(first.history[0].points);
    expect(first.history).toHaveLength(1);
    expect(second.level).toBe(2);
  });

  it('only advances on a qualifying, in-time automatic result and never goes beyond level ten', () => {
    const draft = roundFor('arithmetic', 9);
    function complete(correct: number, elapsedMs: number, level = 9, automatic = true) {
      return finishRound({ ...settings(level), automatic }, { ...draft, level, elapsedMs },
        { correct, total: 10, explanation: 'Test' }, started + elapsedMs);
    }
    expect(complete(0, 1).history[0].points).toBe(0);
    expect(complete(10, draft.limitMs).history[0].points).toBe(250);
    expect(complete(8, draft.limitMs).level).toBe(10);
    expect(complete(7, draft.limitMs).level).toBe(9);
    expect(complete(9, draft.limitMs + 1).level).toBe(9);
    expect(complete(10, 1, 10).level).toBe(10);
    expect(complete(10, 1, 3, false).level).toBe(3);
  });
});
