import type { PublicQuestion } from '../types';

const inks = ['#295b91', '#c26128', '#237569', '#7252a2'];

// These diagrams supplement the same labelled numbers in the accessible
// table. Do not infer a diagram from the category of an imported question.
export function PracticeChart({ question }: { question: PublicQuestion }) {
  if (!question.id.startsWith('topic-v1-') || !question.table) return null;
  const pie = question.category === 'Stimulus - Graph (Pie)';
  if (!pie && question.category !== 'Stimulus - Graph (Bar or Line)') return null;
  const { caption, rows } = question.table;
  const values = rows.map(row => Number(row[1]));
  if (rows.length !== 4 || values.some(n => !Number.isFinite(n) || n <= 0)) return null;
  const total = values.reduce((sum, n) => sum + n, 0);
  const limit = Math.max(...values);
  const point = (amount: number) => {
    const angle = 2 * Math.PI * amount / total;
    return [86 + 72 * Math.sin(angle), 86 - 72 * Math.cos(angle)].join(' ');
  };
  return <svg role="img" className="practice-chart" viewBox="0 0 340 172"
    aria-label={caption + (pie ? ' — pie chart' : ' — bar graph')}>
    {rows.map(([name, label], i) => {
      const start = values.slice(0, i).reduce((sum, n) => sum + n, 0);
      const width = values[i] / limit * 190;
      return pie ? <g key={name}>
        <path fill={inks[i]} stroke="white" strokeWidth="1.5"
          d={`M86 86 L${point(start)} A72 72 0 ${values[i] > total / 2 ? 1 : 0} 1 ${point(start + values[i])} Z`} />
        <rect x="187" y={25 + i * 36} width="12" height="12" rx="2" fill={inks[i]} />
        <text x="206" y={36 + i * 36} fill="currentColor">{name}</text>
        <text x="333" y={36 + i * 36} fill="currentColor" textAnchor="end">{label}%</text>
      </g> : <g key={name} transform={`translate(0 ${6 + i * 42})`}>
        <text x="75" y="20" fill="currentColor" textAnchor="end">{name}</text>
        <rect x="85" y="0" width={width} height="29" fill={inks[i]} rx="2" />
        <text x={93 + width} y="20" fill="currentColor">{label}</text>
      </g>;
    })}
  </svg>;
}
