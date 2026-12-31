import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';
import type { Section } from '../types';
import { ExamMaiIcon } from './ExamIcons';
import { ReviewReport } from './ReviewReport';
import { displayDuration, pace, readDurations, timingIsTemporary, visitTimer } from '../questionTiming';
import '../styles/question-timing.css';

export function useQuestionTiming(attempt: string | undefined, question: string | undefined, deadline: number | null,
  active: boolean, clock: { current: (() => number) | null }) {
  const checkpoint = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    if (!active || !attempt || !question) return;
    let save: (() => void) | undefined;
    const stop = () => { save?.(); save = undefined; };
    const resume = () => {
      if (document.hidden) stop();
      else save ??= visitTimer(attempt, question, deadline, undefined, clock.current?.() ?? Date.now());
    };
    resume();
    checkpoint.current = () => save?.();
    const interval = window.setInterval(() => save?.(), 1000);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      stop();
      window.clearInterval(interval);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [attempt, question, deadline, active, clock]);
  return checkpoint;
}

type Props = {
  id: string;
  question: string;
  section: Section;
  current: number;
  checkpoint: { current: () => void };
  reportOpen: boolean;
  setReportOpen: (open: boolean) => void;
};

const hints = [
  ['Answer questions', 'Select an option or drag Yes or No from the bank onto a statement. You can change your answers before you finish.'],
  ['Navigate', 'Use Alt+N and Alt+P to move between questions. Alt+V opens the navigator. Flag a question with Alt+F.'],
  ['Use your time', 'Choose Timing Trainer to follow the seconds spent on the current question. The number turns red past the suggested pace.'],
  ['Review', 'Use Next on the last question to check questions you skipped or flagged before submitting.'],
];

function PaceBar({ id, question, section, current, checkpoint, close }: Props & { close: () => void }) {
  const seconds = () => Math.floor((readDurations(id)[question] ?? 0) / 1000);
  const [elapsed, setElapsed] = useState(seconds);
  useLayoutEffect(() => {
    // Flush the fractional visit before the first paint. The shared visit
    // clock continues to own all storage writes while the strip is visible.
    checkpoint.current();
    const refresh = () => setElapsed(Math.floor((readDurations(id)[question] ?? 0) / 1000));
    refresh();
    const interval = window.setInterval(refresh, 250);
    return () => window.clearInterval(interval);
  }, [id, question, checkpoint]);
  const target = pace[section];
  return <div className="pace-widget" role="group" aria-label="Timing Trainer">
    <button className="pace-info" aria-label="Suggested pace" aria-describedby="pace-explanation">
      <Info size={14} aria-hidden />
    </button>
    <span id="pace-explanation" role="tooltip">Suggested max time to spend on this Subtest divided by questions</span>
    <div className="pace-track" aria-live="off" aria-label="Question timing" role="group">
      <i aria-hidden style={{ width: Math.min(100, elapsed * 100 / target) + '%' }} />
      <strong>Q{current + 1}</strong><span className={elapsed > target ? 'over-pace' : undefined}>{elapsed} sec</span>
    </div>
    <button aria-label="Close Timing Trainer" onClick={close}><X size={14} aria-hidden /></button>
    {timingIsTemporary(id) && <span className="pace-warning" role="status">Timing is saved in this tab only.</span>}
  </div>;
}

// The active player only shows the current pace. The visit clock has stopped
// by the time the learner explicitly expands this list on Review Prescore.
export function VisitTimes({ id, ids, current, jump }: {
  id: string; ids: string[]; current: number; jump: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const times = open ? readDurations(id) : null;
  return <div className="visit-timing prescore-section">
    <button type="button" className="prescore-section-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      Time by question <span aria-hidden>{open ? '−' : '+'}</span>
    </button>
    {times && <section aria-label="Time by question" className="visit-summary">
      <div className="visit-list">
        {ids.map((key, i) => <button type="button" key={key}
          aria-current={i === current ? 'step' : undefined} onClick={() => jump(i)}>
          <span>Question {i + 1}</span><strong>{displayDuration(times[key])}</strong>
        </button>)}
      </div>
      <p>Times include return visits. A dash means no time was recorded.</p>
      {timingIsTemporary(id) && <p role="status">Saved in this tab only.</p>}
    </section>}
  </div>;
}

export function QuestionTiming(props: Props) {
  const [open, setOpen] = useState(false);
  const [trainer, setTrainer] = useState(false);
  const [tour, setTour] = useState<number | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const toggled = useRef(false);
  const toggle = () => {
    toggled.current = true;
    setOpen(value => !value);
    setTour(null);
  };
  useLayoutEffect(() => {
    if (!toggled.current) return;
    toggled.current = false;
    (open ? first : launcher).current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open || props.reportOpen) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented ||
          document.querySelector('dialog[open], [aria-modal="true"], .calculator')) return;
      if (tour !== null) { setTour(null); first.current?.focus(); }
      else { toggled.current = true; setOpen(false); }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, tour, props.reportOpen]);
  const switchTrainer = () => {
    setTrainer(!trainer);
    setTour(null);
    requestAnimationFrame(() => rail.current?.querySelector<HTMLButtonElement>(trainer ? '.trainer-toggle' : '.pace-info')?.focus({ preventScroll: true }));
  };
  if (!open) return <button ref={launcher} className="exam-mai" aria-label="Question timing" title="Question tools" aria-expanded="false"
    onClick={toggle}><ExamMaiIcon className="exam-glyph exam-mai-icon" /></button>;
  return <>
    <div className="exam-tools" ref={rail} role="group" aria-label="Question tools">
      <button ref={first} aria-expanded={tour !== null} onClick={() => setTour(tour === null ? 0 : null)}>TOUR</button>
      {trainer ? <PaceBar key={props.question} {...props} close={switchTrainer} />
        : <button className="trainer-toggle" onClick={switchTrainer}>TIMING TRAINER</button>}
      <button onClick={() => props.setReportOpen(true)}>REPORT ERROR</button>
      <button aria-label="Close question tools" onClick={toggle}><X size={16} aria-hidden /></button>
      {tour !== null && <section className="exam-tour" aria-label="Question tour">
        <strong>{tour + 1} / {hints.length} · {hints[tour][0]}</strong>
        <p>{hints[tour][1]}</p>
        <button onClick={() => { setTour(null); first.current?.focus(); }}>Close tour</button>
        <button onClick={() => {
          if (tour === hints.length - 1) { setTour(null); first.current?.focus(); }
          else setTour(tour + 1);
        }}>{tour === hints.length - 1 ? 'Finish' : 'Next tip'}</button>
      </section>}
    </div>
    {props.reportOpen && <ReviewReport onClose={() => props.setReportOpen(false)} />}
  </>;
}
