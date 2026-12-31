import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ChevronDown, MessageCircle } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { sectionNames, Shell } from '../components/Shell';
import { analyticsCsv, inPeriod, type AnalyticsRow } from '../analytics';
import { generateWorkbook } from '../analyticsWorkbook';
import { useAnalytics } from '../useAnalytics';
import '../styles/performance.css';

const periods = { '7 D': 7, '30 D': 30, '90 D': 90, '1 Y': 365 };
const ranges = Object.keys(periods) as (keyof typeof periods)[];
const dateLabel = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const day = (row: AnalyticsRow) => dateLabel.format(new Date(row.date.length === 10 ? row.date + 'T00:00:00' : row.date));
const marks = (rows: AnalyticsRow[]) => rows.reduce((sum, row) => sum + row.earned, 0);
const percent = (rows: AnalyticsRow[]) => rows.length ? Math.round(100 * marks(rows) / rows.length) + '%' : '—';

function groupBy(rows: AnalyticsRow[], key: (row: AnalyticsRow) => string) {
  const groups = new Map<string, AnalyticsRow[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

const analyticsSections = ['Overall', 'VR', 'DM', 'QR', 'SJ'] as const;
const mockSections = ['Full Mocks', 'Verbal Reasoning', 'Decision Making', 'Quantitative Reasoning', 'Situational Judgement'] as const;
const questionTypeSections = ['Verbal Reasoning', 'Decision Making', 'Quantitative Reasoning', 'Situational Judgement'] as const;
const analyticsRangeDescriptions = {
  '7 D': 'the last 7 days',
  '30 D': 'the last 30 days',
  '90 D': 'the last 90 days',
  '1 Y': 'the last year',
} as const;

function analyticsTabId(prefix: 'performance' | 'mock', value: string) {
  return `analytics-${prefix}-tab-${value.toLowerCase().replaceAll(' ', '-')}`;
}

// A restored tab can sit beyond the edge of a phone. Only move its own
// horizontal scroller so restoring the lower chart never pulls the page down.
function useTabRail(selection: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rail = ref.current;
    const selected = rail?.querySelector('[aria-selected="true"]');
    if (!rail || !selected) return;
    const reveal = () => {
      const tab = selected.getBoundingClientRect();
      const bounds = rail.getBoundingClientRect();
      if (tab.left < bounds.left) rail.scrollLeft -= Math.ceil(bounds.left - tab.left);
      else if (tab.right > bounds.right) rail.scrollLeft += Math.ceil(tab.right - bounds.right);
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    observer.observe(selected);
    return () => observer.disconnect();
  }, [selection]);
  return ref;
}

function plainKey(event: ReactKeyboardEvent) {
  return !event.defaultPrevented && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229
    && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

function moveAnalyticsTab<T extends string>(
  event: ReactKeyboardEvent<HTMLButtonElement>,
  tabs: readonly T[],
  current: T,
  select: (value: T) => void,
  prefix: 'performance' | 'mock',
) {
  if (!plainKey(event)) return;
  const currentIndex = tabs.indexOf(current);
  let nextIndex: number | undefined;

  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
  if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  if (event.key === 'Home') nextIndex = 0;
  if (event.key === 'End') nextIndex = tabs.length - 1;
  if (nextIndex === undefined) return;

  event.preventDefault();
  const next = tabs[nextIndex];
  select(next);
  document.getElementById(analyticsTabId(prefix, next))?.focus({ preventScroll: true });
}

export default function AnalyticsPage() {
  // Keep each view on its own history entry so opening a result or the
  // study guide and going Back restores the chart the learner was using.
  const [params, setParams] = useSearchParams();
  const performanceSection = analyticsSections.find(value => value === params.get('section')) ?? 'Overall';
  const timeRange = ranges.find(value => String(periods[value]) === params.get('days')) ?? '1 Y';
  const mockSection = mockSections.find(value => value === params.get('mock')) ?? 'Full Mocks';
  const performanceRail = useTabRail(performanceSection);
  const mockRail = useTabRail(mockSection);
  const metric = params.get('score') === 'marks' ? 'marks' : 'correct';
  function filter(key: string, value: string, original: string) {
    const next = new URLSearchParams(params);
    if (value === original) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const setPerformanceSection = (value: typeof performanceSection) => filter('section', value, 'Overall');
  const setMockSection = (value: typeof mockSection) => filter('mock', value, 'Full Mocks');

  const { rows, loading, failure, retry } = useAnalytics();
  const filtered = rows.filter(row => (performanceSection === 'Overall' || row.section === (performanceSection === 'SJ' ? 'SJT' : performanceSection))
    && inPeriod(row.date, periods[timeRange]));
  const mocks = rows.filter(row => mockSection === 'Full Mocks' ? row.activityType === 'full' :
    row.activityType !== 'practice' && sectionNames[row.section] === mockSection);
  const summary = [filtered.length, new Set(filtered.map(day)).size, percent(filtered)];
  return <Shell>
    <section className="page-card sidebar-destination-page analytics-page" data-reference-status="functional-partial">
      <header className="analytics-heading">
        <h1>Performance</h1>
        <ExportMenu rows={rows} />
      </header>

      <div className="analytics-mai-boundary">
        <span className="sidebar-catalogue-icon" aria-hidden="true"><MessageCircle size={24} /></span>
        <strong>Ask Mai about my performance and recommended next steps</strong>
        <Link className="button primary" to={'/ucat/chatbot?from=performance&section='+performanceSection+'&days='+periods[timeRange]}>ASK MAI</Link>
      </div>

      {loading && <p role="status">Loading saved results…</p>}
      {failure && <p role="alert">{failure} <button onClick={retry}>Retry</button></p>}
      <section className="analytics-section" aria-labelledby="performance-over-time-title">
        <h2 id="performance-over-time-title">Performance Over Time</h2>
        <div ref={performanceRail} className="analytics-tabs" role="tablist" aria-label="Performance section">
          {analyticsSections.map((value) => <button
            type="button"
            role="tab"
            id={analyticsTabId('performance', value)}
            aria-controls="analytics-performance-panel"
            aria-selected={performanceSection === value}
            tabIndex={performanceSection === value ? 0 : -1}
            key={value}
            onClick={() => setPerformanceSection(value)}
            onKeyDown={(event) => moveAnalyticsTab(event, analyticsSections, performanceSection, setPerformanceSection, 'performance')}
          >{value}</button>)}
        </div>
        <div className="analytics-summary-grid">
          {['Questions', 'Active Days', 'Overall Accuracy'].map((label, i) => <div key={label}><span>{label}</span><strong>{loading || (failure && !rows.length) ? '—' : summary[i]}</strong></div>)}
          <div className="analytics-range" role="group" aria-label="Performance time range">{ranges.map(value => <button type="button" aria-pressed={timeRange === value} key={value}
            onClick={() => filter('days', String(periods[value]), '365')}>{value}</button>)}</div>
        </div>
        <Chart rows={filtered} name={performanceSection} kind="performance" loading={loading || !!failure && !rows.length}
          empty={`No ${performanceSection} results for ${analyticsRangeDescriptions[timeRange]}.`} />
      </section>

      <section className="analytics-section" aria-labelledby="mock-performance-title">
        <div className="analytics-section-heading"><h2 id="mock-performance-title">Mock Performance</h2><select aria-label="Mock score" value={metric} onChange={e => filter('score', e.target.value, 'correct')}>
          <option value="correct">% Correct</option><option value="marks">Raw marks</option>
        </select></div>
        <div ref={mockRail} className="analytics-tabs wide" role="tablist" aria-label="Mock performance section">
          {mockSections.map((value) => <button
            type="button"
            role="tab"
            id={analyticsTabId('mock', value)}
            aria-controls="analytics-mock-panel"
            aria-selected={mockSection === value}
            tabIndex={mockSection === value ? 0 : -1}
            key={value}
            onClick={() => setMockSection(value)}
            onKeyDown={(event) => moveAnalyticsTab(event, mockSections, mockSection, setMockSection, 'mock')}
          >{value}</button>)}
        </div>
        <Chart rows={mocks} name={mockSection} kind="mock" loading={loading || !!failure && !rows.length}
          raw={metric === 'marks'} empty={`No completed results for ${mockSection}.`} />
      </section>

      <QuestionTypes rows={rows} title="Performance by Question Type" busy={loading || !!failure && !rows.length} />
      <QuestionTypes rows={rows} title="Timing by Question Type" busy={loading || !!failure && !rows.length} />
    </section>
  </Shell>;
}

function Chart({ rows, kind, name, loading, empty, raw = false }: {
  rows: AnalyticsRow[]; kind: 'performance' | 'mock'; name: string; loading: boolean; empty: string; raw?: boolean;
}) {
  const groups = [...groupBy(rows, row => row.attemptId).values()].reverse();
  const maximum = raw ? groups.reduce((n, group) => Math.max(n, group.length), 1) : 100;
  return <div id={'analytics-' + kind + '-panel'} role="tabpanel" aria-labelledby={analyticsTabId(kind, name)}
    aria-live="polite" tabIndex={0} className="performance-plot">
    {!groups.length ? <p>{!loading && empty}</p> : <>
      <div className="performance-scale" aria-hidden="true">{[1, .75, .5, .25, 0].map(tick =>
        <span key={tick}>{raw ? Number((maximum * tick).toFixed(2)) : (tick * 100) + '%'}</span>)}</div>
      <div className="performance-bars">
        {groups.map(group => {
          const row = group[0];
          const earned = marks(group);
          const value = raw ? Number(earned.toFixed(2)) + '/' + group.length : percent(group);
          const text = row.label + ', ' + day(row) + ', ' + value + ', ' + group.length + ' questions';
          return <Link key={row.attemptId} to={'/results/' + encodeURIComponent(row.attemptId)}
            title={text} aria-label={text} className="performance-bar">
            <span style={{ height: (earned / (raw ? maximum : group.length) * 100) + '%' }}><b>{value}</b></span>
            <small>{day(row)}</small>
          </Link>;
        })}
      </div>
    </>}
  </div>;
}

function QuestionTypes({ rows, title, busy }: { rows: AnalyticsRow[]; title: string; busy: boolean }) {
  const timing = title.startsWith('Timing');
  const [params, setParams] = useSearchParams();
  const key = timing ? 'timing' : 'accuracy';
  const range = params.get(key);
  const recent = range === '90' || range === 'all' ? range : 'half';
  function setRecent(value: string) {
    const next = new URLSearchParams(params);
    if (value === 'half') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const attempts = [...groupBy(rows, row => row.attemptId).values()];
  const included = recent === 'half' ? attempts.slice(0, Math.ceil(attempts.length / 2)) :
    recent === '90' ? attempts.filter(group => inPeriod(group[0].date, 90)) : attempts;
  const groups = groupBy(included.flat(), row => sectionNames[row.section]);
  // Prefer measured visits. Whole-set averages are valid only for legacy
  // single-topic sets with no individual measurements.
  const timed = new Map(included.filter(group => group[0].durationSeconds !== null
    && group.every(row => row.questionSeconds === undefined && row.section === group[0].section && row.category === group[0].category))
    .map(group => [group[0].attemptId, group[0].durationSeconds! / group.length]));
  function metric(items: AnalyticsRow[]) {
    if (!timing) return percent(items);
    const measured = items.map(row=>row.questionSeconds ?? timed.get(row.attemptId)).filter((s):s is number=>s!==undefined);
    const total = measured.reduce((sum, seconds) => sum + seconds, 0);
    return measured.length ? Number((total / measured.length).toFixed(1)) + 's' : '—';
  }
  const id = title.replaceAll(' ', '-').toLowerCase() + '-title';
  return <section className="analytics-section analytics-question-types" aria-labelledby={id}>
    <div className="analytics-section-heading"><h2 id={id}>{title}</h2>
      <select aria-label={title + ' range'} value={recent} onChange={e => setRecent(e.target.value)}>
        <option value="half">Most recent 50% of attempts</option>
        <option value="90">Last 90 Days</option>
        <option value="all">All Time</option>
      </select>
    </div>
    <div className="analytics-legend"><span>{timing ? 'Mean recorded question time · older single-topic sets use the set average' : 'My Performance'}</span></div>
    <div className="performance-types">
      {questionTypeSections.map(section => {
        const items = groups.get(section) ?? [];
        return <details key={section}>
          <summary><strong>{section}</strong><span>{metric(items)}</span><ChevronDown aria-hidden="true" size={16} /></summary>
          {items.length ? [...groupBy(items, row => row.category)].map(([category, entries]) =>
            <div key={category}><span>{category}</span><span>{entries.length} questions</span><b>{metric(entries)}</b></div>
          ) : !busy && <p>No completed questions for this selection.</p>}
        </details>;
      })}
    </div>
  </section>;
}

function ExportMenu({ rows }: { rows: AnalyticsRow[] }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !menu.current?.contains(event.target)) setOpen(false);
    };
    menu.current?.querySelector('button')?.focus();
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function download(format: 'csv' | 'xlsx') {
    close();
    setFailure('');
    try {
      const file = format === 'xlsx'
        ? new Blob([generateWorkbook(rows)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
        : new Blob(['\uFEFF', analyticsCsv(rows)], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(file);
      link.href = url;
      link.download = 'UCAT-results.' + format;
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      link.click();
    } catch {
      setFailure('Could not export your results. Try another format.');
    }
  }
  return <div className="performance-export">
    <button type="button" ref={trigger} disabled={!rows.length} className="analytics-export"
      aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
      EXPORT RESULTS <ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && <div role="menu" aria-label="Export results" ref={menu} onKeyDown={event => {
      if (!plainKey(event)) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const items = [...event.currentTarget.querySelectorAll('button')];
        const index = items.findIndex(item => item === document.activeElement);
        const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : next]?.focus();
      }
    }}>
      <button role="menuitem" onClick={() => { close(); window.print(); }}>PDF Performance Report</button>
      <button role="menuitem" onClick={() => download('xlsx')}>XLSX Raw Results</button>
      <button role="menuitem" onClick={() => download('csv')}>CSV Raw Results</button>
    </div>}
    {failure && <p role="alert">{failure}</p>}
  </div>;
}
