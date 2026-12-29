import { Check, Play, Smile, Star, Trophy } from 'lucide-react';
import { clockText, type Result } from './progress';

export function Evolution({ history }: { history: Result[] }) {
  const points = history.slice(0, 20).reverse();
  if (!points.length) return <p>Complete a round to see your score history.</p>;
  const x = (index: number) => 84 + index * 367 / Math.max(1, points.length - 1);
  const y = (value: number) => 264 - value * 0.92;
  return <div className="tr-evolution">
    <h3>Score Evolution Graph</h3>
    <svg viewBox="0 0 480 290" role="img" aria-label={'Points in chronological order, ' + points.map(p => p.points).join(', ')}>
      <path d="M64 34V264H465" fill="none" stroke="#ddd" />
      {[0, 50, 100, 150, 200, 250].map(n => <text key={n} textAnchor="end" x="56" y={y(n) + 5}>{n}</text>)}
      <text x="-149" y="18" transform="rotate(-90)" textAnchor="middle" fontWeight="bold">Points</text>
      <path d="M64 126H465" strokeDasharray="6 4" stroke="#555" />
      <text x="462" y="114" textAnchor="end">Objective</text>
      <polyline points={points.map((p, i) => x(i) + ',' + y(p.points)).join(' ')} stroke="#ed766b" strokeWidth="2" fill="none" />
      {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.points)} r="5" fill="#ed766b"><title>{p.points} points</title></circle>)}
    </svg>
  </div>;
}

export function Rank({ history }: { history: Result[] }) {
  const goals = [
    [history.length >= 5, 'Complete 5 attempts'],
    [history.filter(r => r.points > 150).length >= 2, 'Score above 150 points 2 times'],
    [history.filter(r => r.correct === r.total).length >= 2, 'Complete 2 attempts without mistakes'],
  ] as const;
  const best = history.reduce((n, r) => Math.max(n, r.level), 0);
  return <div className="tr-rank">
    <h3>Rank</h3>
    <div><Trophy size={26} /><strong>{goals.every(([ok]) => ok) ? best > 7 ? 'Advanced' : 'Intermediate' : 'Beginner'}</strong></div>
    {goals.map(([ok, label]) => <p key={label}>{ok ? '✓' : '○'} {label}</p>)}
  </div>;
}

export function ResultsPanel({ history, result, retry }: { history: Result[]; result: Result; retry: () => void }) {
  const { correct, total, points, elapsedMs, explanation } = result;
  const scanning = result.id === 'keyword-scanning';
  const keypad = result.id === 'numeric-keypad';
  return <div className="tr-results tr-split">
    <div className="tr-left"><Evolution history={history} /><Rank history={history} /></div>
    <div className="tr-right">
      <Smile size={22} className="tr-good" />
      <h3>{correct / total >= 0.8 ? 'Well Done' : 'Keep Practising'}</h3>
      <div><Check /><span>{scanning ? 'Net matches' : 'Accuracy'}<br />{correct} / {total} {scanning ? 'after penalties' : keypad ? 'correct keys' : 'correct answers'}</span></div>
      <div><Check /><span>Speed<br />{(elapsedMs / total / 1000).toFixed(1)} sec/{keypad ? 'key' : scanning ? 'match' : 'question'}</span></div>
      <div><Star /><span>Total Score<br /><strong className="tr-good">{points} points</strong></span></div>
      <button className="tr-outline" onClick={retry}>TRY AGAIN <Play size={14} /></button>
      <details><summary>How scoring works</summary>
        <p>{explanation}</p>
        <p>Practice score = accuracy × (150 + up to 100 speed points). Finish within {clockText(result.limitMs)} to earn the full speed bonus. Beyond that target the bonus falls in proportion to the extra time taken.</p>
      </details>
    </div>
  </div>;
}
