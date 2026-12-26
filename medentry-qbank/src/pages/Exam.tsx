import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator as CalculatorIcon, ChevronLeft, ChevronRight, CircleHelp, Clock3, Flag, Grid3X3, LogOut, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Brand } from '../components/Brand';
import { CalculatorPanel } from '../components/CalculatorPanel';
import { sectionNames } from '../components/Shell';
import { useAppState } from '../context';
import type { Attempt, PublicQuestion, ResponseValue, Section } from '../types';

const sectionOrder: Section[] = ['VR', 'DM', 'QR', 'SJT'];

export function Exam() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { refresh } = useAppState();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState('');
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [maiOpen, setMaiOpen] = useState(false);
  const [transitionBusy, setTransitionBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef(0);
  const autoRef = useRef(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveFailed = useRef(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const value = await api.attempt(id);
      if (value.status === 'submitted') { navigate(`/results/${value.id}`, { replace: true }); return; }
      setAttempt(value); setElapsed(value.elapsedSeconds); elapsedRef.current = value.elapsedSeconds;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Attempt could not be loaded'); }
  }, [id, navigate]);
  useEffect(() => { void load(); }, [load]);

  const currentSection = attempt ? (attempt.activityType === 'full' ? sectionOrder[attempt.currentSection] : attempt.section) : null;
  const ids = useMemo(() => currentSection && attempt ? attempt.questionIds[currentSection] : [], [attempt, currentSection]);
  const currentId = ids[attempt?.currentIndex ?? 0];
  const question = attempt?.questions.find((item) => item.id === currentId);
  const attemptId = attempt?.id;
  const attemptMode = attempt?.mode;
  const attemptStatus = attempt?.status;

  const completeSection = useCallback(async () => {
    if (!attempt) return;
    try {
      await saveQueue.current;
      if (saveFailed.current) throw new Error('An answer could not be saved. Reload the attempt and try again before submitting.');
      await api.save(attempt.id, {
        currentIndex: attempt.currentIndex,
        elapsedSeconds: attempt.mode === 'untimed' ? elapsedRef.current : undefined,
      });
      const value = attempt.activityType === 'full' ? await api.endSection(attempt.id) : await api.submit(attempt.id);
      await refresh();
      if (value.status === 'submitted') navigate(`/results/${value.id}`); else { setAttempt(value); setNavigatorOpen(false); setConfirmOpen(false); autoRef.current = false; }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not finish attempt'); }
  }, [attempt, navigate, refresh]);

  useEffect(() => {
    if (!attemptId || attemptStatus !== 'active' || attemptMode !== 'untimed') return;
    const timer = window.setInterval(() => setElapsed((value) => {
      const next = value + 1;
      elapsedRef.current = next;
      return next;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [attemptId, attemptMode, attemptStatus]);

  useEffect(() => {
    if (!attempt || attempt.status !== 'active' || attempt.mode !== 'timed') return;
    const update = () => {
      const value = Math.max(0, Math.ceil(((attempt.deadline ?? Date.now()) - Date.now()) / 1000));
      setRemaining(value);
      if (value === 0 && !autoRef.current) { autoRef.current = true; void completeSection(); }
    };
    update(); const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [attempt, completeSection]);

  useEffect(() => {
    if (!attemptId || attemptMode !== 'untimed' || attemptStatus !== 'active') return;
    const timer = window.setInterval(() => { void api.save(attemptId, { elapsedSeconds: elapsedRef.current }); }, 10000);
    return () => window.clearInterval(timer);
  }, [attemptId, attemptMode, attemptStatus]);

  const saveResponse = (value: ResponseValue) => {
    if (!attempt || !question) return;
    const attemptId = attempt.id;
    const questionId = question.id;
    setAttempt((current) => current ? { ...current, responses: { ...current.responses, [questionId]: value } } : current);
    saveQueue.current = saveQueue.current
      .then(async () => {
        try {
          const saved = await api.save(attemptId, { response: { questionId, value } });
          setAttempt((current) => current ? { ...current, responses: saved.responses, updatedAt: saved.updatedAt } : current);
        } catch (cause) {
          saveFailed.current = true;
          setError(cause instanceof Error ? cause.message : 'Answer was not saved');
        }
      });
  };
  const move = async (index: number) => {
    if (!attempt) return;
    const next = Math.max(0, Math.min(ids.length - 1, index));
    setAttempt({ ...attempt, currentIndex: next });
    try { setAttempt(await api.save(attempt.id, { currentIndex: next, elapsedSeconds: elapsed })); } catch { /* optimistic navigation remains recoverable */ }
  };
  const toggleFlag = async () => {
    if (!attempt || !question) return;
    const flags = attempt.flags.includes(question.id) ? attempt.flags.filter((item) => item !== question.id) : [...attempt.flags, question.id];
    setAttempt({ ...attempt, flags });
    try { setAttempt(await api.save(attempt.id, { toggleFlag: question.id })); } catch { /* retained until next action */ }
  };
  const beginNext = async () => {
    if (!attempt || transitionBusy) return;
    setTransitionBusy(true);
    try {
      const value = await api.beginSection(attempt.id);
      setAttempt(value);
      setElapsed(value.elapsedSeconds);
      elapsedRef.current = value.elapsedSeconds;
      autoRef.current = false;
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the next section');
    } finally {
      setTransitionBusy(false);
    }
  };

  useEffect(() => {
    if (!navigatorOpen && !confirmOpen && !maiOpen) return;
    const closeOverlay = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (maiOpen) setMaiOpen(false);
      else if (confirmOpen) setConfirmOpen(false);
      else setNavigatorOpen(false);
    };
    window.addEventListener('keydown', closeOverlay);
    return () => window.removeEventListener('keydown', closeOverlay);
  }, [confirmOpen, maiOpen, navigatorOpen]);

  useDialogFocus(navigatorOpen, '.navigator-overlay[role="dialog"]');
  useDialogFocus(confirmOpen, '.modal-backdrop[aria-labelledby="finish-attempt-title"]');
  useDialogFocus(maiOpen, '.modal-backdrop[aria-labelledby="mai-dialog-title"]');

  if (error && !attempt) return <div className="center-message"><h1>Attempt unavailable</h1><p>{error}</p><button className="button primary" onClick={() => navigate('/ucat/qbank/practice/subtest')}>RETURN TO QBANK</button></div>;
  if (!attempt) return <div className="center-message">Loading attempt…</div>;
  if (attempt.status === 'transition') {
    const next = sectionOrder[Math.min(attempt.currentSection + 1, 3)];
    return <div className="transition-screen"><Brand /><div className="transition-card"><span>SECTION COMPLETE</span><h1>{sectionNames[sectionOrder[attempt.currentSection]]}</h1><p>Your answers are locked. Refreshing or using Back will not reopen this section.</p><div className="transition-next">Next section<h2>{sectionNames[next]}</h2><p>{attempt.questionIds[next].length} rehearsal questions · 3 minutes</p></div>{error && <p className="error-text">{error}</p>}<button className="button primary" disabled={transitionBusy} onClick={beginNext}>{transitionBusy ? 'STARTING…' : 'START NEXT SECTION'}</button></div></div>;
  }
  if (!currentSection || !question) return <div className="center-message">The active section has no available questions.</div>;
  const incomplete = ids.filter((questionId) => !isComplete(attempt.questions.find((item) => item.id === questionId), attempt.responses[questionId])).length;
  const isLastFullSection = attempt.activityType === 'full' && attempt.currentSection === sectionOrder.length - 1;

  return <div className="exam-screen">
    <header className="exam-header"><div className="exam-title">MedEntry QBank ({attempt.label}) - {ids.length} Questions - Evaluation User</div><div className="exam-status"><span className="exam-timer"><Clock3 size={17} />{attempt.mode === 'timed' ? `Time remaining ${formatTime(remaining)}` : `Time elapsed ${formatTime(elapsed)}`}</span><span><Grid3X3 size={17} />{attempt.currentIndex + 1} of {ids.length}</span></div></header>
    <div className="exam-toolbar"><button onClick={() => setCalculatorOpen(true)} aria-label="Open calculator"><CalculatorIcon size={19} />Calculator</button><button className={attempt.flags.includes(question.id) ? 'active' : ''} onClick={toggleFlag} aria-label="Flag for review"><Flag size={19} />Flag for review</button></div>
    {error && <div className="save-error">{error}</div>}
    <main className="exam-body"><QuestionView question={question} response={attempt.responses[question.id]} onChange={saveResponse} /></main>
    <button className="exam-mai" aria-label="Chat with Mai" onClick={() => setMaiOpen(true)}><CircleHelp size={24} /></button>
    <footer className="exam-footer"><button className="exit-button" onClick={() => setNavigatorOpen(true)}><LogOut size={18} />Quit Question Bank</button><div><button disabled={attempt.currentIndex === 0} onClick={() => move(attempt.currentIndex - 1)}><ChevronLeft size={18} />Prev</button><button className="navigator-button" onClick={() => setNavigatorOpen(true)}><Grid3X3 size={18} />Navigator</button><button disabled={attempt.currentIndex === ids.length - 1} onClick={() => move(attempt.currentIndex + 1)}>Next <ChevronRight size={18} /></button></div></footer>
    {navigatorOpen && <Navigator attempt={attempt} ids={ids} current={attempt.currentIndex} onJump={(index) => { void move(index); setNavigatorOpen(false); }} onClose={() => setNavigatorOpen(false)} onEnd={() => setConfirmOpen(true)} />}
    {confirmOpen && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="finish-attempt-title"><div className="modal"><h2 id="finish-attempt-title">{isLastFullSection ? 'Submit full mock?' : attempt.activityType === 'full' ? 'End this section?' : 'End review?'}</h2><p>You have {incomplete} incomplete {incomplete === 1 ? 'question' : 'questions'}. {isLastFullSection ? 'All sections will remain locked and the final result will be created once.' : attempt.activityType === 'full' ? 'This section will be locked and cannot be reopened.' : 'Submitting reveals answers and makes this result immutable.'}</p><div className="modal-actions"><button className="button outline" onClick={() => setConfirmOpen(false)}>CANCEL</button><button className="button primary" onClick={completeSection}>{isLastFullSection ? 'SUBMIT' : attempt.activityType === 'full' ? 'END SECTION' : 'SUBMIT'}</button></div></div></div>}
    {calculatorOpen && <CalculatorPanel onClose={() => setCalculatorOpen(false)} />}
    {maiOpen && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="mai-dialog-title"><div className="modal"><h2 id="mai-dialog-title">Chat with Mai</h2><p>Mai is not connected to this isolated Phase 1 evaluation build. Your attempt is unchanged.</p><div className="modal-actions"><button className="button primary" onClick={() => setMaiOpen(false)}>CLOSE</button></div></div></div>}
  </div>;
}

function useDialogFocus(open: boolean, selector: string) {
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => {
      const overlay = document.querySelector<HTMLElement>(selector);
      overlay?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')?.focus();
    });
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const overlay = document.querySelector<HTMLElement>(selector);
      if (!overlay) return;
      const focusable = Array.from(overlay.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', trapFocus);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', trapFocus);
      returnFocus.current?.focus();
    };
  }, [open, selector]);
}

function QuestionView({ question, response, onChange }: { question: PublicQuestion; response?: ResponseValue; onChange: (value: ResponseValue) => void }) {
  const split = Boolean(question.stimulus);
  const [leftWidth, setLeftWidth] = useState(60);
  const startResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const moveDivider = (pointer: PointerEvent) => setLeftWidth(Math.max(35, Math.min(75, (pointer.clientX / window.innerWidth) * 100)));
    const stopResize = () => { window.removeEventListener('pointermove', moveDivider); window.removeEventListener('pointerup', stopResize); };
    window.addEventListener('pointermove', moveDivider);
    window.addEventListener('pointerup', stopResize);
  };
  return <div className={`question-layout ${split ? 'split' : ''}`} style={split ? { gridTemplateColumns: `${leftWidth}% 8px minmax(0, 1fr)` } : undefined}>
    {split && <section className="stimulus-pane">{question.stimulus?.split('\n').map((paragraph, index) => <p key={index}>{paragraph}</p>)}</section>}
    {split && <button className="question-divider" aria-label="Resize question panels" onPointerDown={startResize}>Ⅱ</button>}
    <section className="answer-pane">{question.table && <QuestionTable table={question.table} />}<h2>{question.prompt}</h2>
      {question.renderer === 'yesno' && question.statements ? <div className="statement-list">{question.statements.map((statement, index) => {
        const values = typeof response === 'object' ? response : {};
        return <div className="statement-row" key={statement.id}><div><span>{index + 1}</span><strong>{statement.text}</strong></div><div className="yesno-options">{['Yes', 'No'].map((value) => <label key={value}><input type="radio" name={statement.id} checked={values[statement.id] === value} onChange={() => onChange({ ...values, [statement.id]: value })} /><i />{value}</label>)}</div></div>;
      })}</div> : <div className="option-list">{question.options?.map((option) => <label className={`option-row ${response === option.id ? 'selected' : ''}`} key={option.id}><input type="radio" name={question.id} checked={response === option.id} onChange={() => onChange(option.id)} /><span className="option-letter">{option.id}.</span><span>{option.text}</span></label>)}</div>}
    </section>
  </div>;
}

function QuestionTable({ table }: { table: NonNullable<PublicQuestion['table']> }) {
  return <div className="question-table-wrap"><table className="question-table"><caption>{table.caption}</caption><thead><tr>{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{table.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table></div>;
}

function Navigator({ attempt, ids, current, onJump, onClose, onEnd }: { attempt: Attempt; ids: string[]; current: number; onJump: (index: number) => void; onClose: () => void; onEnd: () => void }) {
  const [filter, setFilter] = useState<'all' | 'incomplete' | 'flagged'>('all');
  const visible = ids.map((id, index) => ({ id, index })).filter(({ id }) => filter === 'all' || (filter === 'flagged' ? attempt.flags.includes(id) : !isComplete(attempt.questions.find((q) => q.id === id), attempt.responses[id])));
  return <div className="navigator-overlay" role="dialog" aria-modal="true" aria-labelledby="question-navigator-title"><div className="navigator-panel"><header><div><h2 id="question-navigator-title">Question Navigator</h2><p>Jump directly to any question before submitting.</p></div><button className="icon-button" aria-label="Close question navigator" onClick={onClose}><X /></button></header><div className="navigator-legend"><span><i className="answered" />Answered</span><span><i className="incomplete" />Incomplete</span><span><i className="flagged" />Flagged</span></div><div className="navigator-tabs"><button className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>Review All</button><button className={filter === 'incomplete' ? 'selected' : ''} onClick={() => setFilter('incomplete')}>Review Incomplete</button><button className={filter === 'flagged' ? 'selected' : ''} onClick={() => setFilter('flagged')}>Review Flagged</button></div><div className="navigator-grid">{visible.map(({ id, index }) => <button key={id} className={`${index === current ? 'current' : ''} ${isComplete(attempt.questions.find((q) => q.id === id), attempt.responses[id]) ? 'answered' : 'incomplete'} ${attempt.flags.includes(id) ? 'flagged' : ''}`} onClick={() => onJump(index)}>{index + 1}{attempt.flags.includes(id) && <Flag size={10} />}</button>)}</div><footer><button className="button outline" onClick={onClose}>CANCEL</button><button className="button primary" onClick={onEnd}>END REVIEW</button></footer></div></div>;
}

function isComplete(question: PublicQuestion | undefined, response: ResponseValue | undefined) {
  if (!question || response === undefined || response === '') return false;
  if (question.renderer === 'yesno') return typeof response === 'object' && question.statements?.every((statement) => response[statement.id]);
  return true;
}

function formatTime(total: number) {
  const minutes = Math.floor(total / 60); const seconds = Math.max(0, total % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
