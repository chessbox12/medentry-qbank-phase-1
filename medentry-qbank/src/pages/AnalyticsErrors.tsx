import { useLayoutEffect, useRef, useState } from 'react';
import { BarChart3, Info, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { inPeriod, type AnalyticsRow } from '../analytics';
import { Shell, sectionNames } from '../components/Shell';
import { addReason, customReasons, defaultReasons, unspecified } from '../errorReasons';
import { useAnalytics } from '../useAnalytics';
import type { Section } from '../types';
import '../styles/analytics-errors.css';

const sections: Section[] = ['VR', 'DM', 'QR', 'SJT'];
const periods = { 'All Time': 0, 'Last 7 Days': 7, 'Last 30 Days': 30, 'Last 90 Days': 90, 'Last 12 Months': 365 };
const advice = new Map([
  ["Didn't read fast enough", 'Read the question first. Choose a distinctive word, find it in the passage and read the surrounding sentences before deciding.'],
  ["Didn't understand vocabulary", 'Replace the unfamiliar word with a short phrase that fits the sentence. Check that the next sentence still makes sense.'],
  ['Fell for a wrong answer trap', 'Find the exact words that support your choice. Check whether the option changes a quantity, a comparison or the direction of a cause.'],
  ['Made a logical reasoning error', 'Try to construct a case in which every premise holds but the conclusion fails. If you can, the conclusion need not follow.'],
  ['Misread the question stem', 'Restate what you need to find before looking at the options. Check words such as “except”, “least” and “must”.'],
  ['Ran out of time', 'Practise a short timed set. Flag questions that stall you, move on and return after attempting the others.'],
  ['Used prior knowledge', 'Identify the sentence that justifies each choice. Set aside information you remember from outside the passage.'],
  ['Calculation error', 'Estimate the result first. Write the units beside each quantity and check the order of operations before entering the values.'],
  ['Knowledge gap', 'Write down the rule you needed, apply it to a new example and then retry the question without your notes.'],
  ['Made an incorrect calculation', 'Translate the information into one expression. Compare it to the wording before doing any arithmetic.'],
  ['Misinterpreted data', 'Check the title, scale, units and dates first. Identify the exact row and column needed for each value.'],
  ['Misunderstood key words (eg. some, most)', 'Circle each quantity word. Try a small example where “some” is true but “most” is false, then retest the conclusion.'],
  ['Error when using calculator', 'Clear the display before the next question. Check the decimal point and each intermediate result against a rough estimate.'],
  ['Incorrect calculation performed', 'Write the required quantity and units. For a percentage change, identify the original value before choosing the denominator.'],
  ['Mental math error', 'Break the calculation into two smaller steps and reverse the final operation to check it.'],
  ['Did not understand principles of medical ethics', 'Identify the competing responsibilities in the scenario. Compare your choice with the explanation and note which principle changed the ranking.'],
  ['Misunderstood the passage', 'List who is involved, what each person knows and what has already happened. Read the proposed action again in that context.'],
  ['Over-thinking the question', 'Separate stated facts from possible outcomes. Evaluate the proposed action using only the facts given.'],
  ['Read with an incorrect mindset', 'Identify whose role you are assessing. Consider the response expected of that person in the situation.'],
]);

function groupBy(rows: AnalyticsRow[], key: (row: AnalyticsRow) => string) {
  const groups = new Map<string, AnalyticsRow[]>();
  for (const row of rows) {
    const name = key(row);
    const current = groups.get(name);
    if (current) current.push(row);
    else groups.set(name, [row]);
  }
  return groups;
}

function day(row: AnalyticsRow) {
  const date = new Date(row.date.length === 10 ? row.date + 'T00:00:00' : row.date);
  return date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function percent(count: number, total: number) {
  return total ? Math.round(1000 * count / total) / 10 + '%' : '—';
}

type Panel = { title: string; rows: AnalyticsRow[]; tip?: string; adding?: boolean };

function QuestionLinks({ rows }: { rows: AnalyticsRow[] }) {
  return <ul className="error-log-questions" aria-label="Questions to review">{rows.map(row =>
    <li key={row.attemptId + '/' + row.number}>
      <Link to={`/review/${encodeURIComponent(row.attemptId)}/${row.number}`} aria-label={`Review question ${row.number}`}>
        <strong>{row.label} · Question {row.number}</strong>
        <span>{day(row)} · {row.category} · {row.outcome === 'partial' ? 'Partially correct' : row.outcome}
          {row.bookmarked && ' · Favourite'}</span>
      </Link>
    </li>)}</ul>;
}

function ErrorDialog({ panel, close, create }: { panel: Panel; close: () => void; create: (name: string) => string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} className="modal error-detail-dialog" aria-labelledby="error-detail-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header><h2 id="error-detail-title">{panel.title}</h2>
      <button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><X size={20} /></button>
    </header>
    {panel.adding ? <form onSubmit={event => {
      event.preventDefault();
      const name = String(new FormData(event.currentTarget).get('reason') ?? '').trim().replace(/\s+/g, ' ');
      const message = create(name);
      if (message) setError(message);
      else close();
    }}>
      <label>Reason<input name="reason" required maxLength={100} autoFocus /></label>
      {error && <p role="alert">{error}</p>}
      <div className="modal-actions"><button type="button" className="button outline" onClick={close}>Cancel</button>
        <button type="submit" className="button primary">Add</button></div>
    </form> : <>
      {panel.tip && <p>{panel.tip}</p>}
      {panel.rows.length > 0 && <QuestionLinks rows={panel.rows} />}
      <div className="modal-actions"><button type="button" className="button primary" onClick={close}>Close</button></div>
    </>}
  </dialog>;
}

function ErrorBreakdown({ section, rows }: { section: Section; rows: AnalyticsRow[] }) {
  const [panel, setPanel] = useState<Panel>();
  const [custom, setCustom] = useState(() => {
    try { return customReasons(section); } catch { return null; }
  });
  const [selection, setSelection] = useState('');
  const errors = rows.filter(row => row.outcome !== 'correct');
  const grouped = groupBy(errors, row => row.reason.trim() || unspecified);
  const reasons = [...new Set([...defaultReasons[section], ...(custom ?? []), ...grouped.keys()])].filter(name => name !== unspecified);
  reasons.push(unspecified);
  const reason = reasons.includes(selection) ? selection : reasons[0];
  const byType = groupBy(rows, row => row.category.trim() || 'Uncategorised');
  const byDay = groupBy(rows.slice().sort((a, b) => Date.parse(a.date) - Date.parse(b.date)), day);
  function create(name: string) {
    if (!name) return 'Enter a reason.';
    if (reasons.some(value => value.toLowerCase() === name.toLowerCase())) return 'This reason already exists.';
    try {
      setCustom(addReason(section, name));
      setSelection(name);
      return '';
    } catch { return 'Your browser could not save the reason. Check storage and try again.'; }
  }
  const chart = (groups: Map<string, AnalyticsRow[]>, timed: boolean) =>
    <div className="error-log-bars">{Array.from(groups, ([label, attempts]) => {
      const matches = attempts.filter(row => row.outcome !== 'correct' && (!timed || (row.reason.trim() || unspecified) === reason));
      const rate = percent(matches.length, attempts.length);
      const body = <><span>{label}</span><span className="error-log-track"><i style={{ width: rate }} /></span>
        <span>{matches.length}/{attempts.length} · {rate}</span></>;
      return matches.length ? <button key={label} type="button" onClick={() => setPanel({ title: label, rows: matches })}>{body}</button>
        : <div key={label}>{body}</div>;
    })}</div>;
  return <>
    <div className="error-log-notice" role="status"><Info size={19} aria-hidden="true" /><p>
      {rows.length ? <>{errors.length} of {rows.length} questions were incorrect, partially correct or unanswered. </>
        : <>No submitted {sectionNames[section]} questions in this period. </>}
      Choose a reason during question review to track your mistakes.
    </p></div>
    <section className="error-log-section" aria-labelledby="error-statistics-title">
      <h2 id="error-statistics-title">Statistics</h2>
      <div className="error-statistics-table-wrap" tabIndex={0} role="region" aria-label="Error statistics">
        <table className="error-statistics-table">
          <thead><tr><th scope="col">Reason</th><th scope="col">Questions</th><th scope="col">Frequency</th><th scope="col">Favourites</th><th scope="col">Actions</th></tr></thead>
          <tbody>{reasons.map(value => {
            const matches = grouped.get(value) ?? [];
            const favourites = matches.filter(row => row.bookmarked);
            const tip = advice.get(value);
            const count = (items: AnalyticsRow[], kind: string) => items.length
              ? <button type="button" aria-label={`Review ${items.length} ${kind} · ${value}`}
                onClick={() => setPanel({ title: value, rows: items })}>{items.length}</button> : 0;
            return <tr key={value}><th scope="row">{value}</th>
              <td>{count(matches, 'questions')}</td><td>{percent(matches.length, errors.length)}</td><td>{count(favourites, 'favourites')}</td>
              <td><button type="button" disabled={!tip && !matches.length}
                onClick={() => setPanel({ title: value, rows: matches, tip })}>{tip ? 'ADVICE ON HOW TO FIX?' : 'REVIEW'}</button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <button type="button" className="error-add-reason" onClick={() => setPanel({ title: 'Add Custom Reason', adding: true, rows: [] })}>
        <span aria-hidden="true">＋</span> Add Custom Reason</button>
      {!custom && <p role="alert">Custom reasons could not be loaded from this browser.</p>}
    </section>
    <section className="error-log-section" aria-labelledby="errors-per-question-type-title">
      <h2 id="errors-per-question-type-title">Errors per Question Type</h2>
      {rows.length ? chart(byType, false) : <div className="error-log-empty" role="status"><BarChart3 size={30} aria-hidden="true" /><strong>No Error log data available</strong></div>}
    </section>
    <section className="error-log-section error-over-time" aria-labelledby="errors-over-time-title">
      <div className="error-log-section-heading">
        <h2 id="errors-over-time-title">Errors Over Time</h2>
        <label><select aria-label="Error reason" value={reason} onChange={event => setSelection(event.target.value)}>
          {reasons.map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      {grouped.has(reason) ? chart(byDay, true) : <div className="error-log-chart-unavailable" role="status">
        <Info size={22} aria-hidden="true" /><strong>No data available</strong><p>No errors recorded for “{reason}” in this period.</p></div>}
    </section>
    {!!errors.length && <section className="error-log-section" aria-labelledby="error-questions-title">
      <h2 id="error-questions-title">Questions to review</h2>
      <QuestionLinks rows={errors} />
    </section>}
    {panel && <ErrorDialog panel={panel} create={create} close={() => setPanel(undefined)} />}
  </>;
}

export default function AnalyticsErrorsPage() {
  const { rows, loading, failure, retry } = useAnalytics();
  const [params,setParams]=useSearchParams();
  const section=sections.find(s=>s===params.get('section')) ?? 'VR';
  const range=(Object.keys(periods) as (keyof typeof periods)[]).find(label=>
    String(periods[label])===params.get('days')) ?? 'All Time';
  const setSection=(next:Section)=>setParams({section:next,days:String(periods[range])},{replace:true});
  const setRange=(next:keyof typeof periods)=>setParams({section,days:String(periods[next])},{replace:true});
  const now = new Date();
  const visible = rows.filter(row => row.section === section && inPeriod(row.date, periods[range], now));
  return <Shell>
    <section className="page-card sidebar-destination-page analytics-errors-page" data-reference-status="functional-partial">
      <header className="error-log-heading">
        <h1>Errors</h1>
        <div className="error-log-filters" role="group" aria-label="Error log filters">
          <label><select aria-label="UCAT section" value={sectionNames[section]} onChange={event => setSection(sections[event.target.selectedIndex])}>
            {sections.map(value => <option key={value}>{sectionNames[value]}</option>)}
          </select></label>
          <label><select aria-label="Time period" value={range} onChange={event => setRange(event.target.value as keyof typeof periods)}>
            {Object.keys(periods).map(value => <option key={value}>{value}</option>)}
          </select></label>
        </div>
      </header>
      {loading && <p role="status">Loading error log…</p>}
      {failure && <div className="error-log-notice" role="alert"><p>{failure}</p>
        <button type="button" className="text-button" onClick={retry}>Try again</button></div>}
      {!loading && (!failure || rows.length > 0) && <ErrorBreakdown key={section} section={section} rows={visible} />}
    </section>
  </Shell>;
}
