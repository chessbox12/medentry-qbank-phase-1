import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { syllogism, venn } from './decision';
import type { ExerciseProps } from './model';

function Diagram({ level, cells, highlight }: { level: number; cells: ReturnType<typeof venn>['cells']; highlight?: number[] }) {
  const simple = level <= 3;
  const circles = level >= 7;
  const labels = circles ? ['left circle', 'right circle', 'bottom circle'] : ['rectangle', 'circle', 'triangle'];
  return <div className="tr-venn">
    <svg viewBox="0 0 400 320" role="img" aria-label={cells.map(c =>
      ['A', 'B', 'C'].filter((_, i) => c.mask & (1 << i)).join(' and ') + ' only, ' + c.value).join('. ')}>
      <g fill="none" stroke="currentColor" strokeWidth="2">
        {circles ? <>
          <circle cx="154" cy="121" r="93" /><circle cx="246" cy="121" r="93" /><circle cx="200" cy="207" r="93" />
        </> : simple ? <>
          <rect x="48" y="75" width="90" height="165" /><circle cx="258" cy="105" r="76" />
          <polygon points="283,90 365,235 201,235" />
        </> : <>
          <rect x="38" y="57" width="148" height="134" /><circle cx="213" cy="119" r="82" />
          <polygon points="250,91 335,238 165,238" />
        </>}
      </g>
      {cells.map(c => <g key={c.mask}>
        {highlight?.includes(c.mask) && <circle cx={c.x} cy={c.y} r="16" fill="#dcedc8" />}
        <text textAnchor="middle" x={c.x} y={c.y + 6} fill="currentColor" fontSize="18">{c.value}</text>
      </g>)}
    </svg>
    {labels.map((name, i) => <p key={name}>The {name} represents Region {'ABC'[i]}</p>)}
  </div>;
}

function LogicDiagram({ model }: { model: ReturnType<typeof syllogism> }) {
  const [show, setShow] = useState(false);
  return <div className="tr-logic-diagram">
    <button className="tr-outline" aria-expanded={show} onClick={() => setShow(!show)}>View Diagrams</button>
    {show && <>
      <p>Each row shows a possible membership. A tick means the item belongs to that group. Some rows may be empty.</p>
      <table><thead><tr>{model.labels.map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{model.allowed.map(mask => <tr key={mask}>{model.labels.map((label, i) =>
          <td key={label}>{mask & (1 << i) ? '✓' : '–'}</td>)}</tr>)}</tbody>
      </table>
    </>}
  </div>;
}

export function DecisionExercise({ id, level, seed, syllogismVersion, data, update, finish, calculator, timer, review, preview }: ExerciseProps) {
  const model = useMemo(() => id === 'syllogisms' ? syllogism(seed, level, syllogismVersion) : venn(seed, level),
    [id, level, seed, syllogismVersion]);
  const { questions } = model;
  const index = questions[Number(data.index)] ? Number(data.index) : 0;
  const question = questions[index];
  const selected = data['answer' + index];
  const last = index === questions.length - 1;
  const next = (skip = false) => {
    if (last) return finish(data);
    update({ ...data, ['answer' + index]: skip ? '' : selected, index: String(index + 1) });
  };
  return <div className="tr-split">
    <div className="tr-left tr-dm">
      {'premises' in model ? <>
        <span className="tr-muted">Premises:</span>
        <h2>{model.premises}</h2>
        {review && <LogicDiagram model={model} />}
      </> : <Diagram level={level} cells={model.cells} />}
    </div>
    {!preview && (review ? <div className="tr-right">
      <h3>Questions</h3>
      {questions.map((q, i) => {
        const given = data['answer' + i];
        return <section key={i} className="tr-solution">
          <strong>{q.text}</strong>
          <p className={given === q.answer ? 'tr-good' : 'tr-bad'}>{given === q.answer ? 'Correct' : given ? 'Incorrect' : 'Skipped'} · {given || 'No answer'}</p>
          <p>Answer <b>{q.answer}</b></p>
          {'masks' in q && 'cells' in model && <Diagram level={level} cells={model.cells} highlight={q.masks} />}
          <p>{q.detail}</p>
        </section>;
      })}
    </div> : <div className="tr-right">
      {id === 'venn-diagram' && calculator}
      <span className="tr-muted" aria-live="polite">{id === 'syllogisms' ? 'Statement' : 'Question'} {index + 1}/{questions.length}</span>
      <h3 id="tr-claim">{question.text}</h3>
      <div role="radiogroup" aria-labelledby="tr-claim" key={index} className="tr-choices">
        {('options' in question ? question.options : ['Yes', 'No']).map(option =>
          <label key={option}><input type="radio" name="claim" value={option} checked={selected === option}
            onChange={() => update({ ...data, ['answer' + index]: option })} />{option}</label>)}
      </div>
      <div className="tr-actions">
        <button disabled={!selected} className="tr-outline" onClick={() => next()}>{last ? 'FINISH' : 'NEXT'}{!last && <ArrowRight size={14} />}</button>
        {!last && <button className="tr-skip" onClick={() => next(true)}>Skip</button>}
      </div>
      {timer}
    </div>)}
  </div>;
}
