import { useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { displayDuration, readDurations, timingIsTemporary, visitTimer } from '../questionTiming';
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

export function QuestionTiming({ id, ids, current, close }: { id: string; ids: string[]; current: number; close: () => void }) {
  const list = useRef<HTMLOListElement>(null);
  // The parent flushes the last interval before mounting this component.
  const values = readDurations(id);
  const times = ids.map(q => values[q]);
  const peak = Math.max(1, ...times.map(t => t ?? 0));
  const total = times.reduce((sum, t) => sum + (t ?? 0), 0);
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, []);
  return <div className="modal-backdrop timing-backdrop" role="dialog" aria-modal="true" aria-labelledby="mai-dialog-title" tabIndex={-1}>
    <section className="question-times">
      <header><h2 id="mai-dialog-title">Question timing</h2>
        <button aria-label="Close" onClick={close}><X size={22}/></button>
      </header>
      <div className="time-summary"><span>Time on questions</span><strong>{displayDuration(total)}</strong></div>
      <ol ref={list}>{ids.map((q, i) => <li key={q} aria-current={i === current ? 'step' : undefined}>
        <span>Question {i + 1}</span>
        <div aria-hidden="true"><i style={{ width: ((times[i] ?? 0) / peak) * 100 + '%' }} /></div>
        <strong>{displayDuration(times[i])}</strong>
      </li>)}</ol>
      <p>Includes time on return visits. Time in menus and hidden tabs is excluded. The exam clock continues.</p>
      {timingIsTemporary(id) && <p role="alert">Storage is full or blocked. New timings are available in this tab only.</p>}
    </section>
  </div>;
}
