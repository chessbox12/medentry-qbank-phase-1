import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Award, Check, Crown, Flame, Gem, Ghost, Info, Leaf, Play, Smile, SmilePlus, Star, Trophy } from 'lucide-react';
import { clockText, practiceRank, type Result, type TrainerStore } from './progress';
import type { TrainerId } from './model';
import { displayLevel, stages } from './levels';
import { responseTimeMs } from './catalogue';
import '../styles/trainer-levels.css';

const badges = [Ghost, SmilePlus, Award, Flame, Leaf, Crown, Gem];

function targetFeedback(result: Result) {
  const extra = result.elapsedMs - result.limitMs;
  if (extra <= 0) return 'Within target';
  if (extra < 1000) return 'Less than 1 second over target';
  return clockText(extra) + ' over target';
}

function LevelCard({ value, settings }: { value: number | string; settings: () => void }) {
  const [show, setShow] = useState(false);
  return <button className="tr-level-card" aria-label="Level and timing"
    aria-describedby={show ? 'tr-level-guide' : undefined}
    onPointerEnter={e => { if (e.pointerType !== 'touch') setShow(true); }}
    onPointerLeave={e => { if (!e.currentTarget.matches(':focus-visible')) setShow(false); }}
    onFocus={e => setShow(e.currentTarget.matches(':focus-visible'))} onBlur={() => setShow(false)}
    onKeyDown={e => { if (e.key === 'Escape') setShow(false); }}
    onClick={() => { setShow(false); settings(); }}>
    <b>{value} <Info size={16} /></b>Level
    {show && <span role="tooltip" id="tr-level-guide" onClick={event => event.stopPropagation()}>
      <strong>Level Progression</strong>
      {stages.map((stage, index) => {
        const Badge = badges[index];
        return <span key={stage.name}><Badge aria-hidden size={24} />
          <span>{stage.name}<small>Level {index + 1}</small></span>
        </span>;
      })}
    </span>}
  </button>;
}

type StatsProps = { id: TrainerId; store: TrainerStore };

export function TrainerStats({ id, store, settings }: StatsProps & { settings?: () => void }) {
  const { history, level, automatic } = store;
  const attempts = id === 'keyword-scanning' || id === 'numeric-keypad';
  const shownLevel = history.length || !automatic || level !== 1 ? displayLevel(level) : 'N/A';
  return <div className="tr-stats">
    {settings
      ? <LevelCard value={shownLevel} settings={settings} />
      : <div><b>{shownLevel}</b>Level</div>}
    <div><b>{attempts ? history.length : history.reduce((sum, h) => sum + h.total, 0)}</b>{attempts ? 'No. Attempts' : 'Total Questions'}</div>
    <div><b>{clockText(history.reduce((sum, h) => sum + h.elapsedMs, 0))}</b>Total Practice Time</div>
  </div>;
}

const completedDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Evolution({ history, windowSize, open }: { history: Result[]; windowSize?: number; open: (result: Result) => void }) {
  const points = history.slice(0, windowSize ?? 20).reverse();
  const tooltip = useId();
  // Resizing the graph can move a point out from under a stationary pointer.
  // That pointer leave must not dismiss a keyboard user's focused point.
  const [focused, setFocused] = useState<Result>();
  const [hovered, setHovered] = useState<Result>();
  const active = hovered ?? focused;
  const hideDetails = () => { setHovered(undefined); setFocused(undefined); };
  const index = active ? points.indexOf(active) : -1;
  const [cursor, setCursor] = useState<Result>();
  const selected = cursor && points.includes(cursor) ? cursor : points[points.length - 1];
  const graph = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(634);
  useLayoutEffect(() => {
    if (!windowSize || !graph.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(graph.current);
    return () => observer.disconnect();
  }, [windowSize]);
  const full = !!windowSize;
  const w = full ? width : 480;
  const left = full ? (w < 280 ? 57 : 83) : 64;
  const right = full ? w - (w < 280 ? 12 : 30) : 465;
  const top = full ? 37 : 34;
  const bottom = full ? 361 : 264;
  const x = (index: number) => points.length === 1 ? (left + right) / 2
    : left + 6 + index * (right - left - 12) / (points.length - 1);
  const y = (value: number) => bottom - value * (bottom - top) / 250;
  const height = full ? 393 : 290;
  const leftPercent = (i: number) => 100 * x(i) / w;
  const topPercent = (p: Result) => 100 * y(p.points) / height;
  const hitWidth = points.length < 2 ? 32 : Math.min(32, (right - left - 12) / (points.length - 1));
  const objective = 160;
  return <div className="tr-evolution">
    {!full && <h3>Score Evolution Graph</h3>}
    <div className="tr-plot">
    <svg ref={graph} viewBox={`0 0 ${w} ${height}`} role="img"
      aria-label={points.length ? 'Points in chronological order, ' + points.map(p => p.points).join(', ') : 'No completed attempts'}>
      <path d={`M${left} ${top}V${bottom}H${right}`} fill="none" stroke="#ddd" />
      {[0, 50, 100, 150, 200, 250].map(n => <text key={n} textAnchor="end" x={left - 9} y={y(n) + 5}>{n}</text>)}
      <text x={-(top + bottom) / 2} y={w < 280 ? 13 : 26} transform="rotate(-90)" textAnchor="middle" fontWeight="bold">Points</text>
      <path d={`M${left} ${y(objective)}H${right}`} strokeDasharray="6 4" stroke="#555" />
      <text x={left + 10} y={y(objective) - 14}>Objective</text>
      {points.length > 1 && <polyline points={points.map((p, i) => x(i) + ',' + y(p.points)).join(' ')} stroke="#ed766b" strokeWidth="2" fill="none" />}
      {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.points)} r={p === active ? 7 : full && w < 360 && points.length > 10 ? 3 : 5} fill="#ed766b">
        <title>{p.points + ' points'}</title>
      </circle>)}
    </svg>
    {points.length > 0 && <div role="group" aria-label="Review scores" className="tr-plot-controls"
      onPointerLeave={() => setHovered(undefined)}>
      {points.map((p, i) => <button key={p.started + '-' + p.seed} type="button"
        aria-label={'Review attempt ' + (history.length - points.length + i + 1) + ', ' + completedDate.format(p.completed) + ', ' + p.points + ' points'}
        aria-describedby={p === active ? tooltip : undefined}
        style={{ left: leftPercent(i) + '%', top: topPercent(p) + '%', width: 100 * hitWidth / w + '%' }}
        tabIndex={p === selected ? 0 : -1}
        onPointerEnter={() => setHovered(p)}
        onPointerLeave={() => setHovered(previous => previous === p ? undefined : previous)}
        onFocus={() => { setCursor(p); setFocused(p); setHovered(undefined); }}
        onBlur={() => setFocused(undefined)}
        onKeyDown={e => {
          if (e.key === 'Escape' && active) {
            e.preventDefault(); e.stopPropagation(); hideDetails();
            return;
          }
          const next = { ArrowLeft: Math.max(i - 1, 0), ArrowRight: Math.min(i + 1, points.length - 1),
            Home: 0, End: points.length - 1 }[e.key];
          if (typeof next !== 'number') return;
          e.preventDefault();
          e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
        }}
        onClick={() => { hideDetails(); open(p); }} />)}
    </div>}
    {active && index >= 0 && <div className="tr-plot-detail" role="tooltip" id={tooltip} style={{
      left: 'clamp(0px, ' + leftPercent(index) + '% - 138px, max(0px, 100% - 276px))',
      ...(topPercent(active) > 50 ? { bottom: (100 - topPercent(active)) + '%' } : { top: topPercent(active) + '%' }),
    }}>
      <time dateTime={new Date(active.completed).toISOString()}>{completedDate.format(active.completed)}</time>
      <span>{active.id === 'keyword-scanning' ? 'Net matches' : active.id === 'numeric-keypad' ? 'Correct keys' : 'Correct responses'}: {active.correct}/{active.total}</span>
      <strong>{active.points} points</strong>
      <span>{clockText(active.elapsedMs)} · Level {displayLevel(active.level)}</span>
      {active.elapsedMs > active.limitMs && <span>{targetFeedback(active)}</span>}
    </div>}
    </div>
  </div>;
}

export function Performance({ id, store, title, open }: StatsProps & { title: string; open: (result: Result) => void }) {
  const [windowSize, setWindowSize] = useState(10);
  return <>
    <p className="tr-performance-name">{title}</p>
    <TrainerStats id={id} store={store} />
    <select aria-label="Attempts on graph" value={windowSize} onChange={e => setWindowSize(Number(e.currentTarget.value))}>
      <option value="10">Last 10 attempts</option>
      <option value="20">Last 20 attempts</option>
    </select>
    <Evolution key={windowSize} history={store.history} windowSize={windowSize} open={open} />
    {store.history.length ? <section className="tr-history" aria-label="Saved attempts">
      <h3>Review attempts</h3>
      {store.history.map(r => <button key={r.started + '-' + r.seed} onClick={() => open(r)}>
        <span>{new Date(r.completed).toLocaleString()} · Level {displayLevel(r.level)}</span>
        <span>{r.correct}/{r.total} · {r.points} points</span>
      </button>)}
    </section> : <p className="tr-muted">Complete a round to see your score history.</p>}
  </>;
}

export function Leaderboard({ title, store }: { title: string; store: TrainerStore }) {
  const [help, setHelp] = useState(false);
  const recent = store.history.slice(0, 10);
  const mean = recent.length ? recent.reduce((sum, result) => sum + result.points, 0) / recent.length : null;
  return <div className="tr-board-scores">
    <p>{title}</p>
    <div className="tr-points-info">
      <button type="button" aria-label="About leaderboard points" aria-expanded={help}
        aria-describedby={help ? 'tr-mean-help' : undefined}
        onPointerEnter={event => { if (event.pointerType === 'mouse') setHelp(true); }}
        onPointerLeave={event => { if (!event.currentTarget.matches(':focus-visible')) setHelp(false); }}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setHelp(true); }}
        onBlur={() => setHelp(false)}
        onClick={() => setHelp(true)}
        onKeyDown={event => {
          if (event.key === 'Escape' && help) { event.preventDefault(); event.stopPropagation(); setHelp(false); }
        }}>Points <Info size={14} /></button>
      {help && <span id="tr-mean-help" role="tooltip">Your points are the average of your last 10 completed attempts. If you have fewer than 10, all of them count.</span>}
    </div>
    <div className="tr-personal-score">
      <span aria-label="Rank unavailable">—</span>
      <span className="tr-round-badge"><Trophy size={16} aria-hidden /></span>
      <span>You · {practiceRank(store.history)}</span>
      <output aria-label="Average practice points">{mean === null ? 'N/A' : String(Number(mean.toFixed(1)))}</output>
    </div>
    <p className="tr-muted">{recent.length
      ? 'Based on ' + recent.length + (recent.length === 1 ? ' completed attempt' : ' completed attempts') + ' in this browser.'
      : 'Complete a round to see your average here.'} Your practice rank is local to this browser. ANZ rankings are unavailable here.</p>
  </div>;
}

export function Rank({ history }: { history: Result[] }) {
  const goals = [
    [history.length >= 5, 'Complete 5 attempts'],
    [history.filter(r => r.points > 150).length >= 2, 'Score above 150 points 2 times'],
    [history.filter(r => r.correct === r.total).length >= 2, 'Complete 2 attempts without mistakes'],
  ] as const;
  return <div className="tr-rank">
    <h3>Practice rank</h3>
    <div><Trophy size={26} /><strong>{practiceRank(history)}</strong></div>
    {goals.map(([ok, label]) => <p key={label}>{ok ? '✓' : '○'} {label}</p>)}
  </div>;
}

export function ResultsPanel({ history, result, retry, open }: { history: Result[]; result: Result; retry: () => void; open: (result: Result) => void }) {
  const { correct, total, points, explanation } = result;
  const scanning = result.id === 'keyword-scanning';
  const keypad = result.id === 'numeric-keypad';
  return <div className="tr-results tr-split">
    <div className="tr-left"><Evolution history={history} open={open} /><Rank history={history} /></div>
    <div className="tr-right">
      <Smile size={22} className="tr-good" />
      <h3>{correct / total >= 0.8 ? 'Well Done' : 'Keep Practising'}</h3>
      <div><Check /><span>{scanning ? 'Net matches' : 'Accuracy'}<br />{correct} / {total} {scanning ? 'after penalties' : keypad ? 'correct keys' : 'correct answers'}</span></div>
      <div><Check /><span>{result.id === 'speed-reading' ? 'Comprehension speed' : 'Speed'}<br />{(responseTimeMs(result) / total / 1000).toFixed(1)} sec/{keypad ? 'key' : scanning ? 'match' : 'question'}
        <br />{targetFeedback(result)}</span></div>
      <div><Star /><span>Total Score<br /><strong className="tr-good">{points} points</strong></span></div>
      <button className="tr-outline" onClick={retry}>TRY AGAIN <Play size={14} /></button>
      <details><summary>How scoring works</summary>
        <p>{explanation}</p>
        <p>Practice score = accuracy × (150 + up to 100 speed points). Finish within {clockText(result.limitMs)} to earn the full speed bonus. Beyond that target the bonus falls in proportion to the extra time taken.</p>
        <p>Score at least 80% within the time target to earn the next rank above the level you played. This browser keeps your highest earned rank even if you change the difficulty.</p>
      </details>
    </div>
  </div>;
}
