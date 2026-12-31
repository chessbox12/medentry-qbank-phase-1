import { useEffect, useEffectEvent, useMemo, useRef } from 'react';
import { keyboardKey, keys, type Key } from './calculator';
import type { Answers, ExerciseProps } from './model';
import {
  correctNumber, equations, graphCorrect, graphRound, keypadProgress, keypadSequence, matchesCells, selectedCells,
} from './quantitative';
import '../styles/trainer-quantitative.css';

function currentQuestion(data: Answers, length: number) {
  const index = Number(data.index);
  return Number.isInteger(index) && index >= 0 && index < length ? index : 0;
}

function Arithmetic({ seed, level, data, preview, review, update, finish, timer }: ExerciseProps) {
  const questions = useMemo(() => equations(seed, level), [seed, level]);
  const index = currentQuestion(data, questions.length);
  const { formula, answer } = questions[index];
  const field = 'answer' + index;
  const value = data[field] ?? '';
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!preview && !review) input.current?.focus();
  }, [index, preview, review, seed]);

  if (review) return <ol className="tr-sums-review">
    {questions.map((item, i) => {
      const attempt = data['answer' + i];
      const correct = correctNumber(item.answer, attempt);
      return <li key={i}>
        <span>{item.formula} = <strong>{item.answer}</strong></span>
        <strong className={correct ? 'tr-qr-good' : 'tr-qr-bad'}>{correct ? 'Correct' : attempt ? 'You entered ' + attempt : 'Skipped'}</strong>
      </li>;
    })}
  </ol>;

  function advance(entry: string) {
    const next = { ...data, [field]: entry };
    if (index === questions.length - 1) finish(next);
    else update({ ...next, index: String(index + 1) });
  }

  const wrong = value !== '' && !String(answer).startsWith(value.replace(/^0+(?=\d)/, ''));
  return <div className="tr-arithmetic">
    <strong aria-live="polite">Question {index + 1}/{questions.length}</strong>
    <label className="tr-equation">
      <span>{formula} =</span>
      <input ref={input} type="text" inputMode="numeric" autoComplete="off" placeholder="?"
        aria-label={`Answer for ${formula}`} aria-invalid={wrong} disabled={preview} maxLength={4} value={value}
        onChange={event => {
          const text = event.target.value;
          if (!/^\d*$/.test(text)) return;
          if (correctNumber(answer, text)) advance(text);
          else update({ ...data, [field]: text });
        }}
        onKeyDown={event => {
          if (event.key === 'Enter' && wrong) input.current?.select();
        }} />
    </label>
    <span role="status" className="visually-hidden">{wrong ? 'Try again' : ''}</span>
    <button className="tr-skip" disabled={preview} onClick={() => advance('')}>SKIP</button>
    {timer}
  </div>;
}

function NumericKeypad({ seed, level, data, preview, review, update, finish, timer }: ExerciseProps) {
  const sequence = useMemo(() => keypadSequence(seed, level), [seed, level]);
  const { calculator, accuracy, position, errors, misses } = useMemo(() => keypadProgress(sequence, data), [sequence, data]);
  const panel = useRef<HTMLDivElement>(null);
  const done = position === sequence.length;
  const disabled = preview || review;
  function enter(key: Key) {
    if (done || disabled) return;
    update({ ...data, keys: data.keys ? data.keys + ',' + key : key });
  }
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (disabled || event.defaultPrevented || event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, dialog, [role="dialog"], [contenteditable="true"]')) return;
    if (target instanceof Element && target.closest('a, button') && event.key === 'Enter') return;
    const key = event.key === '=' ? '=' : event.key === ',' && event.code === 'NumpadDecimal' ? '.' : keyboardKey(event.key);
    if (!key) return;
    event.preventDefault();
    // Typing switches back from button navigation to sequence entry. Otherwise
    // Enter would click the last focused calculator key instead of entering '='.
    if (!done && target !== panel.current) panel.current?.focus({ preventScroll: true });
    if (done && event.key === 'Enter') finish(data);
    else enter(key);
  });
  useEffect(() => {
    if (disabled) return;
    panel.current?.focus({ preventScroll: true });
    const listener = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [disabled, seed]);

  return <div className="tr-keypad">
    <div className="tr-keypad-task" ref={panel} tabIndex={-1} role="group" aria-label="Numeric keypad">
      <strong>Enter the Following</strong>
      <div className="tr-keypad-target" aria-label={sequence}>
        {Array.from(sequence, (key, i) => <span key={i} aria-hidden="true"
          className={i === position && !review ? (misses.has(i) ? 'current retry' : 'current') : misses.has(i) ? 'miss' : i < position ? 'entered' : ''}>{key}</span>)}
      </div>
      <span>Accuracy : <strong>{accuracy}%</strong></span>
      <span role="status" className="visually-hidden">
        {done ? 'Sequence complete' : `Next key ${sequence[position]}. ${errors} mistakes.`}
      </span>
      {review && <p>{position} of {sequence.length} keys entered. {errors} incorrect key presses.</p>}
    </div>
    {!review && <div className="tr-keypad-actions">
      <div className="tr-ti108" role="group" aria-label="Calculator">
        <div className="calculator-screen">
          {calculator.memory !== 0 && <span className="calculator-memory">M</span>}
          <output className="calculator-display">{calculator.display}</output>
        </div>
        <div className="calculator-model"><span>TEXAS INSTRUMENTS</span>TI-108</div>
        <div className="calculator-grid">
          {keys.map(key => <button key={key} type="button" aria-label={key} disabled={disabled || done}
            className={key === '=' ? 'equals' : /^[\d.]$/.test(key) ? 'number' : undefined}
            onClick={event => {
              if (event.detail) panel.current?.focus({ preventScroll: true });
              enter(key);
            }}>
            {key === 'CLEAR' ? 'ON/C' : key === '×' ? 'x' : key}
          </button>)}
        </div>
      </div>
      <button className="tr-primary" disabled={preview || !done} onClick={() => finish(data)}>SUBMIT</button>
      {timer}
    </div>}
  </div>;
}

type Round = ReturnType<typeof graphRound>;

function DataDisplay({ round, cells, locked, toggle }: {
  round: Round;
  cells: number[];
  locked: boolean;
  toggle: (cell: number) => void;
}) {
  const { chart, caption, category, columns, rows, values } = round;
  const maximum = Math.max(...values);
  function cellButton(row: number, col: number) {
    const cell = row * columns.length + col;
    const value = values[cell];
    return <button key={cell} type="button"
      aria-label={`${rows[row]}, ${columns[col]}, ${value}`} aria-pressed={cells.includes(cell)}
      disabled={locked} onClick={() => toggle(cell)}
      style={chart ? { height: (value / maximum * 100) + '%' } : undefined}>
      <span>{value}</span>
    </button>;
  }
  return <figure className="tr-graph-data">
    <figcaption>{caption}</figcaption>
    {chart ? <>
      <div className="tr-graph-legend">{columns.map(col => <span key={col}>{col}</span>)}</div>
      <div className="tr-graph-bars">
        {rows.map((row, r) => <div key={row}>
          <div>{columns.map((_, c) => cellButton(r, c))}</div>
          <span>{row}</span>
        </div>)}
      </div>
    </> : <table>
      <thead><tr><th scope="col">{category}</th>{columns.map(col => <th scope="col" key={col}>{col}</th>)}</tr></thead>
      <tbody>
        {rows.map((row, r) => <tr key={row}>
          <th scope="row">{row}</th>
          {columns.map((col, c) => <td key={col}>{cellButton(r, c)}</td>)}
        </tr>)}
      </tbody>
    </table>}
  </figure>;
}

function GraphTable({ seed, level, data, preview, review, update, finish, timer, calculator, elapsedMs }: ExerciseProps) {
  const round = useMemo(() => graphRound(seed, level), [seed, level]);
  const index = currentQuestion(data, round.questions.length);
  const question = round.questions[index];
  const cells = selectedCells(data, index, round.values.length);
  const calculate = data.step === '2' && matchesCells(question, cells);
  const answerKey = 'answer' + index;
  const locked = calculate && data.locked === '1' && data['checked' + index] === '1'
    && question.options.includes(data[answerKey]);

  function advance(skip: boolean) {
    const next = {
      ...data, step: '1', error: '', [answerKey]: skip ? '' : data[answerKey],
      stepStart: String(elapsedMs), stepEnd: '', locked: '',
    };
    if (index + 1 === round.questions.length) finish(next);
    else update({ ...next, index: String(index + 1) });
  }
  function toggle(cell: number) {
    const selection = cells.includes(cell) ? cells.filter(v => v !== cell) : [...cells, cell];
    update({ ...data, ['cells' + index]: selection.join(','), error: '' });
  }
  function check() {
    if (!matchesCells(question, cells)) {
      update({ ...data, error: 'Check the highlighted data and try again.' });
    } else if (!calculate) {
      update({ ...data, step: '2', error: '', stepStart: String(elapsedMs) });
    } else if (!locked) {
      if (data[answerKey]) update({ ...data, locked: '1', ['checked' + index]: '1', stepEnd: String(elapsedMs) });
      else update({ ...data, error: 'Choose an answer before continuing.' });
    } else {
      advance(false);
    }
  }

  return <div className="tr-split">
    <div className="tr-left">
      <DataDisplay round={round} cells={review ? [] : cells} locked={preview || review || calculate} toggle={toggle} />
    </div>
    <div className="tr-right">
      {review ? round.questions.map((q, i) => {
        const correct = graphCorrect(q, data, i);
        return <div key={i} className="tr-graph-question">
          <span className="tr-graph-label">Question {i + 1}/{round.questions.length}</span>
          <p>{q.prompt}</p>
          <strong className={correct ? 'tr-qr-good' : 'tr-qr-bad'}>{correct ? 'Correct' : data['answer' + i] ? 'You entered ' + data['answer' + i] : 'Skipped'}</strong>
          <p>{q.working}</p>
        </div>;
      }) : <>
        {calculator}
        <form className="tr-graph-question" onSubmit={event => { event.preventDefault(); check(); }}>
          <span className="tr-graph-label">Question {index + 1}/{round.questions.length}</span>
          <p aria-live="polite">{question.prompt}</p>
          <span className="tr-graph-label">Step {calculate ? 2 : 1}/2</span>
          {calculate ? <fieldset disabled={locked || preview}>
            <legend>Answer the question above</legend>
            {question.options.map(option => <label key={option}
              className={locked && option === question.answer ? 'tr-qr-good' : locked && option === data[answerKey] ? 'tr-qr-bad' : ''}>
              <input type="radio" name="graph-choice" value={option} checked={option === data[answerKey]}
                onChange={() => update({ ...data, [answerKey]: option, error: '' })} />
              {option}
            </label>)}
          </fieldset> : <strong>Select the relevant data on the {round.chart ? 'graph(s)' : 'table'}</strong>}
          {locked && <span role="status" className={graphCorrect(question, data, index) ? 'tr-qr-good' : 'tr-qr-bad'}>
            The correct answer is: {question.answer}
          </span>}
          {data.error && <span className="tr-qr-bad" role="alert">{data.error}</span>}
          <div className="tr-graph-actions">
            <button type="submit" className="tr-outline" disabled={preview}>{calculate ? 'NEXT' : 'CHECK'}</button>
            {!locked && <button type="button" className="tr-skip" disabled={preview} onClick={() => advance(true)}>Skip</button>}
          </div>
        </form>
        {timer}
      </>}
    </div>
  </div>;
}

export function QuantitativeExercise(props: ExerciseProps) {
  if (props.id === 'arithmetic') return <Arithmetic {...props} />;
  if (props.id === 'numeric-keypad') return <NumericKeypad {...props} />;
  return <GraphTable {...props} />;
}
