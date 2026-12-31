import { Fragment, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { ExerciseProps } from './model';
import { evidenceSelection, exactEvidence, inferenceItems, keywordRound, keywordSelection, readingFrame, readingRound, readingScrollDelta, selectEvidence, selection, toggleSelection } from './verbal';
import '../styles/trainer-verbal.css';

function mark(selected: boolean, answer: boolean, review: boolean) {
  if (!review) return selected ? 'is-selected' : '';
  if (answer) return selected ? 'is-correct' : 'is-missed';
  return selected ? 'is-incorrect' : '';
}

function Inference({ seed, level, inferenceVersion, data, preview, review, update, finish, timer }: ExerciseProps) {
  const questions = useMemo(() => inferenceItems(seed, level, inferenceVersion), [seed, level, inferenceVersion]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const position = Number(data.position);
  const index = review ? reviewIndex : (questions[position] ? position : 0);
  const question = questions[index];
  const { sentences, breaks } = question;
  const required = question.answers.length;
  const noun = required === 1 ? 'sentence' : 'sentences';
  const key = `question-${index}`;
  const selected = evidenceSelection(data, key, sentences.length, required, inferenceVersion);
  const complete = selected.length === required;
  const correct = exactEvidence(selected, question.answers);
  const last = index === questions.length - 1;
  const passage = useRef<HTMLDivElement>(null);
  const previousIndex = useRef(index);

  useLayoutEffect(() => {
    const pane = passage.current;
    if (!pane || index === previousIndex.current) return;
    previousIndex.current = index;
    pane.scrollTop = 0;
    pane.focus({ preventScroll: true });
    pane.scrollIntoView({ block: review ? 'start' : 'nearest' });
  }, [index, review]);

  function goTo(next: number) {
    if (review) setReviewIndex(next);
    else update({ ...data, position: String(next) });
  }

  return <div className="tr-split tr-inference">
    <div className="tr-left" ref={passage} tabIndex={-1} role="group" aria-label="Passage">
      <p className="tr-verbal-muted">Select {required} {noun}.</p>
      {[0, ...breaks].map((start, paragraph) => <p key={start} className="tr-inference-text">
        {sentences.slice(start, breaks[paragraph]).map((sentence, offset) => {
          const i = start + offset;
          const active = selected.includes(i);
          const answer = question.answers.includes(i);
          const disabled = review || preview || (required > 1 && complete && !active);
          return <Fragment key={i}>
            {offset > 0 && ' '}
            <span role="button" aria-pressed={active} tabIndex={disabled ? -1 : 0}
              aria-disabled={disabled}
              aria-label={review && (active || answer) ? `${sentence} ${answer ? 'Evidence' : 'Incorrect'}${active ? ', selected' : ', missed'}` : undefined}
              className={`tr-verbal-piece ${mark(active, answer, review)}`}
              onClick={() => {
                if (disabled) return;
                update({ ...data, [key]: selectEvidence(selected, i, required).join(',') });
              }}
              onKeyDown={activate}>{sentence}</span>
          </Fragment>;
        })}
      </p>)}
    </div>
    <div className="tr-right">
      <div aria-live="polite">
        <p className="tr-verbal-muted">Question {index + 1}/{questions.length}</p>
        <p className="tr-verbal-guide">{selected.length} of {required} {noun} selected</p>
        <p className="tr-verbal-prompt">{question.prompt}</p>
      </div>
      {review && <div className="tr-verbal-explanation">
        <strong>{correct ? 'Correct' : !selected.length ? 'Unanswered' : complete ? 'Incorrect' : 'Incomplete'}</strong>
        <p>{question.reason}</p>
        <p>Evidence in {noun} {question.answers.map(answer => answer + 1).sort((a, b) => a - b).join(' and ')}.</p>
      </div>}
      <div className="tr-verbal-actions">
        {review && index > 0 && <button className="tr-outline" onClick={() => goTo(index - 1)}><ArrowLeft size={16} /> Previous</button>}
        {(!last || !review) && <button className="tr-outline" disabled={preview || (!review && !inferenceVersion && !complete)}
          onClick={() => last ? finish(data) : goTo(index + 1)}>
          {last ? 'FINISH' : <>NEXT <ArrowRight size={16} /></>}
        </button>}
      </div>
      {timer}
    </div>
  </div>;
}

function activate(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  if (!event.repeat) event.currentTarget.click();
}

// Roving focus keeps the passage accessible without adding hundreds of stops
// before the submit button. Either half of a phrase selects the whole phrase.
function KeywordScanning({ seed, level, reportId, data, preview, review, update, finish, timer }: ExerciseProps) {
  const { targets, breaks, words, starts } = useMemo(() => keywordRound(seed, level, reportId), [seed, level, reportId]);
  const [focus, setFocus] = useState(0);
  const selected = keywordSelection(starts, selection(data, 'found', words.length));
  function handleNavigation(event: KeyboardEvent<HTMLElement>, i: number) {
    const destinations: Record<string, number> = {
      ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: words.length - 1,
    };
    if (!(event.key in destinations)) return activate(event);
    event.preventDefault();
    const target = destinations[event.key];
    event.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-word="${target}"]`)?.focus();
  }

  return <div className="tr-split tr-keyword">
    <div className="tr-left tr-verbal-passage" role="group" aria-label="Passage" aria-describedby="tr-keyboard-guide">
      <span className="visually-hidden" id="tr-keyboard-guide">Use left and right arrows to move between words. Press Space to select or deselect.</span>
      {words.map((word, i) => {
        const start = starts.get(i) ?? i;
        const active = selected.includes(start);
        return <Fragment key={i}>
          {breaks.includes(i) ? <><br /><br /></> : i > 0 ? ' ' : null}
          <span role="button" data-word={i} tabIndex={preview || review || focus !== i ? -1 : 0}
            aria-pressed={active} aria-disabled={preview || review}
            aria-label={review && (active || starts.has(i)) ? `${word} ${starts.has(i) ? 'Keyword' : 'Incorrect'}${active ? ', selected' : ', missed'}` : undefined}
            className={`tr-verbal-piece ${mark(active, starts.has(i), review)}`}
            onClick={() => {
              if (preview || review) return;
              update({ ...data, found: toggleSelection(selected, start, words.length).join(',') });
            }}
            onFocus={() => setFocus(i)} onKeyDown={event => handleNavigation(event, i)}>
            {word}
          </span>
        </Fragment>;
      })}
    </div>
    <div className="tr-right">
      <strong className="tr-keyword-title">Keywords to Identify</strong>
      <p className="tr-verbal-muted">Also select any words in pluralised form</p>
      <div className="tr-keyword-targets" aria-live="polite">
        {targets.map(({ label, positions }) => {
          const count = positions.filter(i => selected.includes(i)).length;
          return <div key={label} className={count === positions.length ? 'is-complete' : undefined}>
            <strong>{label}</strong><span>{count} / {positions.length}</span>
          </div>;
        })}
      </div>
      {review ? <p className="tr-verbal-guide">Missed keywords are circled. Incorrect selections are crossed out.</p>
        : <button className="tr-primary" disabled={preview} onClick={() => finish(data)}>SUBMIT</button>}
      {timer}
    </div>
  </div>;
}

function followReadingGroup(container: HTMLDivElement | null) {
  if (!container?.clientHeight) return;
  const active = container.querySelectorAll('.tr-reading-current');
  if (!active.length) return;
  const top = container.getBoundingClientRect().top;
  const firstTop = active[0].getBoundingClientRect().top - top;
  const lastBottom = active[active.length - 1].getBoundingClientRect().bottom - top;
  const delta = readingScrollDelta(container.clientHeight, firstTop, lastBottom);
  if (delta) container.scrollTop += delta;
}

function PacedPassage({ words, breaks, frame, preview }: {
  words: string[];
  breaks: number[];
  frame: ReturnType<typeof readingFrame>;
  preview: boolean;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const { first, end, progress } = frame;
  // Bring the board into view on start, resume and rotation. Scrolling the
  // document on each frame would fight a learner trying to reach Pause.
  useLayoutEffect(() => {
    const container = pane.current;
    if (preview || !container) return;
    const reveal = () => {
      container.parentElement?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      followReadingGroup(container);
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(container);
    window.addEventListener('resize', reveal);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', reveal);
    };
  }, [preview]);
  useLayoutEffect(() => {
    if (!preview) followReadingGroup(pane.current);
  }, [first, preview]);
  return <div className="tr-paced">
    <div className="tr-verbal-passage" ref={pane} aria-label="Paced passage" role="region">
      {words.map((word, i) => <Fragment key={i}>
        {breaks.includes(i) ? <><br /><br /></> : i > 0 ? ' ' : null}
        <span className={i >= first && i < end ? 'tr-reading-current' : 'tr-reading-blur'}>
          {word}
        </span>
      </Fragment>)}
    </div>
    <div className="tr-reading-progress" role="progressbar" aria-label="Reading progress" aria-valuenow={Math.floor(progress * 100)}>
      <div style={{ transform: `scaleX(${progress})` }} />
    </div>
  </div>;
}

function SpeedReading({ seed, level, reportId, elapsedMs, data, preview, review, update, finish, timer }: ExerciseProps) {
  const { words, breaks, paragraphs, questions } = useMemo(() => readingRound(seed, reportId), [seed, reportId]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const frame = readingFrame(words.length, level, elapsedMs);
  const panel = useRef<HTMLDivElement>(null);
  const reading = !review && frame.progress < 1;
  const position = Number(data.position);
  const index = review ? reviewIndex : (questions[position] ? position : 0);
  useLayoutEffect(() => {
    const quiz = panel.current;
    if (preview || review || reading || !quiz) return;
    quiz.focus({ preventScroll: true });
    // On narrow screens the question follows the full passage. Show the
    // prompt as soon as the comprehension timer starts or resumes.
    const rect = quiz.getBoundingClientRect();
    if (rect.top < 56 || rect.bottom > window.innerHeight) {
      quiz.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [reading, preview, review, index]);
  if (reading) return <PacedPassage words={words} breaks={breaks} frame={frame} preview={preview} />;
  const { prompt, answer, choices, evidence } = questions[index];
  const key = `question-${index}`;
  const last = index === questions.length - 1;

  function advance(skip: boolean) {
    const next = { ...data, [key]: skip ? '' : data[key], position: String(index + 1) };
    if (last) finish(next);
    else update(next);
  }

  return <div className="tr-split tr-reading">
    <div className="tr-left tr-verbal-passage">
      {paragraphs.map((paragraph, i) => <p className={review && i === evidence ? 'is-evidence' : undefined} key={i}>{paragraph}</p>)}
    </div>
    <div className="tr-right" ref={panel} tabIndex={-1}>
      <div aria-live="polite">
        <p className="tr-verbal-muted">Question {index + 1}/{questions.length}</p>
        <p className="tr-verbal-prompt" id="tr-reading-prompt">{prompt}</p>
      </div>
      <div className="tr-reading-choices" role="radiogroup" aria-labelledby="tr-reading-prompt">
        {choices.map(choice => <label key={choice} className={review ? mark(choice === data[key], choice === answer, true) : undefined}>
          <input type="radio" name="reading-choice" disabled={preview || review} value={choice}
            checked={choice === data[key]} onChange={() => update({ ...data, [key]: choice })} />
          {choice}
        </label>)}
      </div>
      {review ? <>
        <p className="tr-verbal-explanation">
          <strong>{data[key] === answer ? 'Correct' : data[key] ? 'Incorrect' : 'Skipped'}</strong>
          <br />Answer from paragraph {evidence + 1} — {answer}.
        </p>
        <div className="tr-verbal-actions">
          {index > 0 && <button className="tr-outline" onClick={() => setReviewIndex(index - 1)}><ArrowLeft size={16} /> PREVIOUS</button>}
          {!last && <button className="tr-outline" onClick={() => setReviewIndex(index + 1)}>NEXT <ArrowRight size={16} /></button>}
        </div>
      </> : <>
        <div className="tr-actions">
          <button className="tr-outline" disabled={preview || !data[key]} onClick={() => advance(false)}>
            {last ? 'FINISH' : <>NEXT <ArrowRight size={16} /></>}
          </button>
          <button className="tr-skip" disabled={preview} onClick={() => advance(true)}>Skip</button>
        </div>
        {timer}
      </>}
    </div>
  </div>;
}

export function VerbalExercise(props: ExerciseProps) {
  if (props.id === 'inference') return <Inference {...props} />;
  if (props.id === 'keyword-scanning') return <KeywordScanning {...props} />;
  return <SpeedReading {...props} />;
}
