import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAppState } from '../context';
import { mockSections } from '../mockCatalog';
import { canPracticeAgain } from '../practiceContinuation';
import { hasValidScore } from '../scoreIntegrity';
import type { Bootstrap, HistoryItem, Section } from '../types';
import { sectionNames } from './Shell';

function retryOptions(attempt: HistoryItem, data: Bootstrap | null) {
  const score = attempt.score;
  const full = attempt.activityType === 'full';
  const sections = mockSections.filter(section => {
    const count = attempt.retrySections?.[section];
    return typeof count === 'number' && Number.isInteger(count) && count > 0 &&
      count <= (attempt.questionIds?.[section]?.length ?? 0) && count <= (data?.fixtureCounts[section] ?? 0)
      && !data?.importedSections?.includes(section);
  });
  const eligible = full
    ? !attempt.retryUnavailable && data?.bankVersion && data.bankVersion === attempt.bankVersion
    : canPracticeAgain(attempt, data);
  const unavailable = !eligible || !hasValidScore(score, attempt)
    ? 'Retry is unavailable for this saved attempt.'
    : score.correct === score.possible ? 'There are no incorrect questions to retry.'
      : full && !sections.length ? 'Retry is unavailable for this saved attempt.' : '';
  return { full, sections, unavailable };
}

// The catalogue tracks the latest paper. History always addresses the exact
// submitted row, even if the learner has since completed another rehearsal.
export function HistoryRetry({ attempt, busy, onRetry }: {
  attempt: HistoryItem;
  busy: boolean;
  onRetry?: () => void;
}) {
  const { data, error } = useAppState();
  const [open, setOpen] = useState(false);
  const description = useId();
  if (attempt.status !== 'submitted' || !data?.definitions.some(d =>
    d.id === attempt.definitionId && d.type === attempt.activityType && d.available === true && d.rehearsal === true
    && (d.type === 'full' || d.section === attempt.section))) return null;
  const { full, unavailable } = retryOptions(attempt, error ? null : data);
  const hint = unavailable || (full ? 'Choose a section to practise missed questions.' : 'Practise missed questions in a new untimed set.');
  return <>
    <button className="history-retry" type="button" title={hint} aria-describedby={description}
      disabled={busy || Boolean(unavailable) || (!full && !onRetry)} aria-haspopup={full ? 'dialog' : undefined}
      onClick={() => full ? setOpen(true) : onRetry?.()}>RETRY</button>
    <span id={description} className="visually-hidden">{hint}</span>
    {open && full && createPortal(
      <ReviewAttempt key={attempt.id} attempt={attempt} latest retryOnly close={() => setOpen(false)} />,
      document.body,
    )}
  </>;
}

export function ReviewAttempt({ attempt, latest, close, retryOnly = false }: {
  attempt: HistoryItem;
  latest: boolean;
  close: () => void;
  retryOnly?: boolean;
}) {
  const { data, error, refresh } = useAppState();
  const navigate = useNavigate();
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const chooser = useRef<HTMLDivElement>(null);
  const [choosing, setChoosing] = useState(retryOnly);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const { full, sections, unavailable } = retryOptions(attempt, error || !latest ? null : data);
  useLayoutEffect(() => {
    const panel = dialog.current!;
    const root = document.documentElement;
    const previous = root.style.overflow;
    panel.showModal();
    root.style.overflow = 'hidden';
    return () => {
      panel.close();
      root.style.overflow = previous;
    };
  }, []);
  useLayoutEffect(() => {
    if (choosing) chooser.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    else reviewButton.current?.focus({ preventScroll: true });
  }, [choosing, unavailable, failure]);
  const retry = async (section?: Section) => {
    if (pending.current || unavailable || (full && (!section || !sections.includes(section)))) return;
    pending.current = true;
    setBusy(true);
    setFailure('');
    try {
      const practice = await api.retry(attempt.id, section);
      if (dialog.current?.open) navigate(`/attempt/${practice.id}`);
      void refresh().catch(() => undefined);
    } catch (cause) {
      pending.current = false;
      if (!dialog.current?.open) return;
      setBusy(false);
      setFailure(cause instanceof Error ? cause.message : 'Could not retry this attempt.');
    }
  };
  return <dialog ref={dialog} className="mock-review-choice" data-full={full} aria-labelledby={heading} aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!pending.current) close(); }}
    onClick={event => {
      if (pending.current || event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
    }}>
    <h2 id={heading}>{choosing ? 'Retry missed questions' : 'Review Attempt'}</h2>
    {choosing ? <>
      <p>Choose a section for untimed practice. Your saved rehearsal score will stay the same.</p>
      {unavailable && <p role="status">{unavailable}</p>}
      {failure && <p role="alert">{failure}</p>}
      <div className="mock-retry-sections" ref={chooser}>
        {!unavailable && sections.map(section => <button type="button" key={section} disabled={busy} onClick={() => void retry(section)}>
          {sectionNames[section]} ({attempt.retrySections?.[section]})
        </button>)}
        <button type="button" disabled={busy} onClick={() => { if (retryOnly) close(); else { setFailure(''); setChoosing(false); } }}>Back</button>
      </div>
    </> : <>
      <p className="mock-review-advice">Try the questions you missed before reading the explanations. {full
        ? 'Choose Retry to practise one section of this saved full rehearsal. '
        : 'Retry opens just the questions you got wrong or left unanswered on your latest attempt. '}See our <a href="https://masterucat.medentry.edu.au/ucat/learn/how-to-gain-the-most-from-your-practice-attempts/1" target="_blank" rel="noopener noreferrer">guide</a> for tips on reviewing your {full ? 'full' : 'subtest'} mocks.</p>
      <p>What would you like to do?</p>
      {unavailable && <p role="status">{unavailable}</p>}
      {failure && <p role="alert">{failure}</p>}
      <div className="mock-review-actions">
        <button type="button" disabled={busy || Boolean(unavailable)} onClick={() => full ? setChoosing(true) : void retry()}>RETRY</button>
        <button type="button" ref={reviewButton} disabled={busy} onClick={() => {
          if (!pending.current) navigate(`/results/${attempt.id}`);
        }}>REVIEW</button>
      </div>
    </>}
  </dialog>;
}
