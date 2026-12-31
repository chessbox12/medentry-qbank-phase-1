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
  ids: string[];
  jump: (index: number) => void;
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
  ['Use your time', 'Choose Timing Trainer for the current question. Press the clock to check all your question times and jump back to a question.'],
  ['Review', 'Use Next on the last question to check questions you skipped or flagged before submitting.'],
];

function PaceInfo({ section, target }: { section: Section; target: number }) {
  const button = useRef<HTMLButtonElement>(null);
  const [hint, setHint] = useState<'hidden' | 'preview' | 'pinned'>('hidden');
  useEffect(() => {
    if (hint === 'hidden') return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !button.current?.contains(event.target)) setHint('hidden');
    };
    // A hover preview can be open while focus is on another control.
    // Consume only this Escape, before the window closes the time list.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented ||
          document.querySelector('dialog[open], [aria-modal="true"], .calculator')) return;
      event.preventDefault();
      setHint('hidden');
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [hint]);
  return <>
    <button ref={button} className="pace-info" type="button" aria-label="Suggested pace"
      aria-describedby="pace-explanation" aria-expanded={hint !== 'hidden'} aria-controls="pace-explanation"
      onClick={() => setHint(value => value === 'pinned' ? 'hidden' : 'pinned')}
      onPointerEnter={event => {
        if (event.pointerType === 'mouse') setHint(value => value === 'hidden' ? 'preview' : value);
      }}
      onPointerLeave={event => {
        if (!event.currentTarget.matches(':focus-visible')) setHint(value => value === 'preview' ? 'hidden' : value);
      }}
      onFocus={event => {
        if (event.currentTarget.matches(':focus-visible')) setHint(value => value === 'hidden' ? 'preview' : value);
      }}
      onBlur={() => setHint('hidden')}>
      <Info size={14} aria-hidden />
    </button>
    <span id="pace-explanation" role="tooltip">Standard {section} pace · {Math.round(target)} seconds per question. Select the clock for individual times.</span>
  </>;
}

function PaceBar({ id, ids, question, section, current, checkpoint, close, expand, expanded, jump }: Props & {
  close: () => void; expand: () => void; expanded: boolean;
}) {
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
    <PaceInfo section={section} target={target} />
    <button className="pace-track" aria-live="off" aria-label="Time by question" aria-expanded={expanded} onClick={expand}>
      {expanded ? <span aria-hidden>←</span> : <>
        <i aria-hidden style={{ width: Math.min(100, elapsed * 100 / target) + '%' }} />
        <strong>Q{current + 1}</strong><span className={elapsed > target ? 'over-pace' : undefined}>{elapsed} sec</span>
      </>}
    </button>
    {expanded && <VisitList id={id} ids={ids} current={current} live jump={index => { jump(index); expand(); }} />}
    <button aria-label="Close Timing Trainer" onClick={close}><X size={14} aria-hidden /></button>
    {timingIsTemporary(id) && <span className="pace-warning" role="status">Timing is saved in this tab only.</span>}
  </div>;
}

// Use the same visit keys for the live trainer and the pre-submission review.
function VisitList({ id, ids, current, jump, live = false }: Pick<Props, 'id' | 'ids' | 'current' | 'jump'> & { live?: boolean }) {
  const [, refresh] = useState(0);
  const selected = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!live) return;
    const container = selected.current?.parentElement;
    if (container && selected.current) container.scrollTop = selected.current.offsetTop;
    const clock = window.setInterval(() => refresh(n => n + 1), 1000);
    return () => window.clearInterval(clock);
  }, [live, current]);
  const times = readDurations(id);
  return <section aria-label="Time by question" className={live ? 'visit-summary visit-live' : 'visit-summary'}>
    <div className="visit-list" onKeyDown={live ? event => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.nativeEvent.isComposing || !(event.target instanceof HTMLButtonElement)) return;
      const rows = Array.from(event.currentTarget.querySelectorAll('button'));
      const index = rows.indexOf(event.target);
      if (index < 0) return;
      // The live strip shows a single row. Enter must select the row the
      // learner just scrolled to, even when the question behind it is long.
      let next: number;
      switch (event.key) {
        case 'ArrowDown': case 'PageDown': next = Math.min(index + 1, rows.length - 1); break;
        case 'ArrowUp': case 'PageUp': next = Math.max(0, index - 1); break;
        case 'Home': next = 0; break;
        case 'End': next = rows.length - 1; break;
        default: return;
      }
      event.preventDefault();
      rows[next].focus({ preventScroll: true });
      event.currentTarget.scrollTop = rows[next].offsetTop;
    } : undefined}>
      {ids.map((key, i) => <button type="button" key={key} ref={i === current ? selected : undefined}
        aria-current={i === current ? 'step' : undefined} onClick={() => jump(i)}>
        <span>{live ? 'Q' : 'Question '}{i + 1}</span>
        <strong>{displayDuration(times[key] ?? (live && current === i ? 0 : undefined))}</strong>
      </button>)}
    </div>
    {!live && <p>Times include return visits. A dash means no time was recorded.</p>}
    {!live && timingIsTemporary(id) && <p role="status">Saved in this tab only.</p>}
  </section>;
}

export function VisitTimes({ id, ids, current, jump }: {
  id: string; ids: string[]; current: number; jump: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return <div className="visit-timing" onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      setOpen(false);
      event.currentTarget.querySelector('button')?.focus();
    }
  }}>
    <button type="button" className="prescore-tools" aria-label="Time by question" title="Time by question"
      aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? <X size={20} aria-hidden /> : <ExamMaiIcon className="exam-mai-icon" />}
    </button>
    {open && <VisitList id={id} ids={ids} current={current} jump={jump} />}
  </div>;
}

export function QuestionTiming(props: Props) {
  const [open, setOpen] = useState(false);
  const [trainer, setTrainer] = useState(false);
  const [expanded, expand] = useState(false);
  const [tour, setTour] = useState<number | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const toggled = useRef(false);
  const trainerToggled = useRef(false);
  const toggle = () => {
    toggled.current = true;
    // Opening the launcher or enabling Timing Trainer must never open a
    // breakdown over the question. Only a deliberate press on the strip
    // may switch its contents, without changing its size or position.
    expand(false);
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
      else if (trainer && expanded) { expand(false); rail.current?.querySelector<HTMLButtonElement>('.pace-track')?.focus(); }
      else { toggled.current = true; setOpen(false); }
    }
    function closeList(event: FocusEvent) {
      if (event.target instanceof Element && event.target.closest('.exam-body')) expand(false);
    }
    document.addEventListener('focusin', closeList);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
      document.removeEventListener('focusin', closeList);
    };
  }, [open, tour, props.reportOpen, trainer, expanded]);
  // Transfer focus as the old button is replaced. A deferred frame can
  // otherwise steal focus from an answer the user has already reached.
  useLayoutEffect(() => {
    if (!trainerToggled.current) return;
    trainerToggled.current = false;
    if (document.querySelector('dialog[open], [aria-modal="true"]:not(dialog), .calculator')) return;
    rail.current?.querySelector<HTMLButtonElement>(trainer ? '.pace-info' : '.trainer-toggle')?.focus({ preventScroll: true });
  }, [trainer]);
  const switchTrainer = () => {
    trainerToggled.current = true;
    setTrainer(!trainer);
    expand(false);
    setTour(null);
  };
  if (!open) return <button ref={launcher} className="exam-mai" aria-label="Question timing" title="Question tools" aria-expanded="false"
    onClick={toggle}><ExamMaiIcon className="exam-glyph exam-mai-icon" /></button>;
  return <>
    <div className="exam-tools" ref={rail} role="group" aria-label="Question tools">
      <button ref={first} aria-expanded={tour !== null} onClick={() => setTour(tour === null ? 0 : null)}>TOUR</button>
      {trainer ? <PaceBar key={props.question} {...props} close={switchTrainer} expanded={expanded}
        expand={() => { setTour(null); expand(!expanded); }} />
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
