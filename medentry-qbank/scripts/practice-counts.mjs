// Build the public inventory from the same pool used to start new Practice sessions.
// A private server, saved history, or the collector cannot supply counts here.
import { mkdir, writeFile } from 'node:fs/promises';
import { activePracticeQuestion, practiceIds } from '../src/practiceBank.ts';

if (process.env.GITHUB_PAGES === 'true') {
  if (process.env.VITE_STATIC_DEMO !== 'true') throw Error('Expected the static practice build');
  const revision = process.env.GITHUB_SHA || '';
  if (revision && !/^[0-9a-f]{40}$/.test(revision)) throw Error('Invalid build revision');
  const labels = {
    VR: 'Verbal Reasoning', DM: 'Decision Making',
    QR: 'Quantitative Reasoning', SJT: 'Situational Judgement',
  };
  // Last successful Pages deployment before tracking started. This is a
  // fixed comparison point, never a fallback for a missing current count.
  const baseline = { revision: '0b1152ec990019eda27354ff6a27692b48e9c89f',
    sections: { VR: 52, DM: 82, QR: 184, SJT: 70 } };
  const all = new Set();
  const sections = {};
  const topics = {};
  for (const section of Object.keys(labels)) {
    const counts = new Map();
    const ids = practiceIds(section);
    for (const id of ids) {
      const q = activePracticeQuestion(id);
      if (all.has(id) || q?.section !== section || !q.category?.trim()) throw Error('Invalid practice inventory');
      all.add(id);
      counts.set(q.category, (counts.get(q.category) || 0) + 1);
    }
    sections[section] = ids.length;
    topics[section] = [...counts].sort(([a], [b]) => a.localeCompare(b, 'en'));
  }
  const total = all.size;
  const change = total - Object.values(baseline.sections).reduce((sum, n) => sum + n, 0);
  const built = new Date().toISOString();
  const report = { revision, built, total, sections, change, baseline };
  const sign = n => n > 0 ? '+' + n : String(n);
  const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const rows = Object.entries(labels).map(([section, name]) => `
    <details>
      <summary><span class="identity"><b>${section}</b><span>${name}</span></span>
        <strong>${sections[section]}</strong><span class="change">${sign(sections[section] - baseline.sections[section])}</span>
      </summary>
      <ul>${topics[section].map(([label, count]) =>
        `<li><span>${escape(label)}</span><b>${count}</b></li>`).join('')}</ul>
    </details>`).join('');
  const html = `<!doctype html>
<html lang="en-AU"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Published questions · UCAT Practice</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f7fa;color:#182f49;font:16px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{width:min(850px,94%);margin:clamp(20px,6vh,72px) auto}a{color:#006260;text-underline-offset:4px}
header,footer,li,.stats{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header,footer{font-size:14px}header b{letter-spacing:.12em;font-size:12px}h1{font-size:clamp(25px,4.5vw,40px);line-height:1.15;margin:28px 0 18px;letter-spacing:-.035em}
.stats{background:#123353;color:white;border-radius:16px;padding:22px 30px}.stats p{margin:0;color:#d8e9fc;font-size:14px}
.stats strong{display:block;font-size:44px;line-height:1.2;letter-spacing:-.03em}.stats div+div strong{color:#98f2dc}
section{background:white;border:1px solid #dbe2ec;border-radius:15px;overflow:hidden}
.columns,summary{display:grid;grid-template-columns:minmax(0,1fr) 16% 20%;align-items:center;padding:17px 24px;text-align:right}
.columns{background:#eaf0f6;font-size:13px;font-weight:650;padding-block:12px}.columns span:first-child,.identity{text-align:left}
summary{cursor:pointer;list-style:none;border-top:1px solid #e5eaf0}summary::-webkit-details-marker{display:none}
summary:hover,details[open] summary{background:#f0f9f8}summary:focus-visible{outline:3px solid #248583;outline-offset:-4px}
.identity{display:flex;align-items:center;gap:9px}.identity:before{content:'›';font-size:23px;color:#16736e;line-height:1}
details[open] .identity:before{transform:rotate(90deg)}.identity b{min-width:36px;color:#006763}.change{color:#19615c}
ul{list-style:none;margin:0;padding:0 24px 12px 50px;font-size:14px}li{padding:8px 0;border-top:1px solid #edf0f3}
.note,footer{font-size:14px;color:#4c6177}.note{margin:18px 0}footer{border-top:1px solid #d8e0e9;padding-top:16px}
@media(max-width:575px){.columns,summary{grid-template-columns:minmax(0,1fr) 18% 23%;padding:12px}.identity{display:grid;grid-template-columns:12px 1fr;gap:0 5px}.identity span{grid-column:2;font-size:13px}.stats{padding:16px}.stats strong{font-size:34px}.stats p{font-size:12px}ul{padding:0 14px 10px 28px}li{flex-wrap:nowrap}.columns{font-size:12px}}
</style></head><body><main>
<header><b>UCAT PRACTICE</b><a href="../">Open practice</a></header>
<h1>Published questions</h1>
<div class="stats"><div><strong id="total">${total}</strong><p>Public practice questions</p></div>
<div><strong id="change">${sign(change)}</strong><p>Net change since ${baseline.revision.slice(0,7)}</p></div></div>
<p class="note">Open a section to see its topics. Change compares this release with the first tracked total of 388 questions.</p>
<section aria-label="Question totals by section">
<div class="columns"><span>Section</span><span>Published</span><span>Change</span></div>${rows}
</section>
<p class="note">Counts include each question available for new QBank practice once, even when it has multiple statements. Private imports, mocks, trainers and retry-only items are excluded.</p>
<footer><span>Build ${revision.slice(0,7) || 'preview'} · <time datetime="${built}">${built.slice(0,16).replace('T',' ')} UTC</time></span>
<a href="counts.json" download>Download counts (JSON)</a></footer>
</main></body></html>`;
  const dir = new URL('../dist/question-counts/', import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('index.html', dir), html);
  await writeFile(new URL('counts.json', dir), JSON.stringify(report, null, 2) + '\n');
  console.log('Public QBank inventory', sections, total);
}
