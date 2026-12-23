import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator as CalculatorIcon, ChevronLeft, ChevronRight, Flag, Grid3X3, LogOut, Maximize2, StickyNote, X } from 'lucide-react';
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
  const [notesOpen, setNotesOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [transitionBusy, setTransitionBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const autoRef = useRef(false);
  const saveQueue = useRef<Promise<Attempt | void>>(Promise.resolve());

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const value = await api.attempt(id);
      if (value.status === 'submitted') { navigate(`/results/${value.id}`, { replace: true }); return; }
      setAttempt(value); setElapsed(value.elapsedSeconds);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Attempt could not be loaded'); }
  }, [id, navigate]);
  useEffect(() => { void load(); }, [load]);

  const currentSection = attempt ? (attempt.activityType === 'full' ? sectionOrder[attempt.currentSection] : attempt.section) : null;
  const ids = useMemo(() => currentSection && attempt ? attempt.questionIds[currentSection] : [], [attempt, currentSection]);
  const currentId = ids[attempt?.currentIndex ?? 0];
  const question = attempt?.questions.find((item) => item.id === currentId);

  const completeSection = useCallback(async () => {
    if (!attempt) return;
    try {
      const value = attempt.activityType === 'full' ? await api.endSection(attempt.id) : await api.submit(attempt.id);
      await refresh();
      if (value.status === 'submitted') navigate(`/results/${value.id}`); else { setAttempt(value); setNavigatorOpen(false); setConfirmOpen(false); autoRef.current = false; }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not finish attempt'); }
  }, [attempt, navigate, refresh]);

  useEffect(() => {
    if (!attempt || attempt.status !== 'active') return;
    if (attempt.mode === 'untimed') {
      const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
      return () => window.clearInterval(timer);
    }
    const update = () => {
      const value = Math.max(0, Math.ceil(((attempt.deadline ?? Date.now()) - Date.now()) / 1000));
      setRemaining(value);
      if (value === 0 && !autoRef.current) { autoRef.current = true; void completeSection(); }
    };
    update(); const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [attempt, completeSection]);

  useEffect(() => {
    if (!attempt || attempt.mode !== 'untimed' || attempt.status !== 'active') return;
    const timer = window.setInterval(() => { void api.save(attempt.id, { elapsedSeconds: elapsed }); }, 10000);
    return () => window.clearInterval(timer);
  }, [attempt, elapsed]);

  const saveResponse = (value: ResponseValue) => {
    if (!attempt || !question) return;
    const attemptId = attempt.id;
    const questionId = question.id;
    setAttempt((current) => current ? { ...current, responses: { ...current.responses, [questionId]: value } } : current);
    saveQueue.current = saveQueue.current
      .then(() => api.save(attemptId, { response: { questionId, value } }))
      .then((saved) => { setAttempt((current) => current ? { ...current, responses: saved.responses, updatedAt: saved.updatedAt } : current); return saved; })
      .catch((cause) => { setError(cause instanceof Error ? cause.message : 'Answer was not saved'); });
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
      autoRef.current = false;
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start the next section');
    } finally {
      setTransitionBusy(false);
    }
  };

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
    <header className="exam-header"><div><strong>Question {attempt.currentIndex + 1}</strong><button className={attempt.flags.includes(question.id) ? 'active' : ''} onClick={toggleFlag} aria-label="Flag question"><Flag size={16} /></button><button onClick={() => setCalculatorOpen(true)} aria-label="Open calculator"><CalculatorIcon size={16} /></button></div><div className="exam-title">{attempt.label}</div><div><span className="exam-timer">{attempt.mode === 'timed' ? formatTime(remaining) : `Elapsed ${formatTime(elapsed)}`}</span><button aria-label="My notes" onClick={() => setNotesOpen(true)}><StickyNote size={16} /> My Notes</button><button className="report-button" onClick={() => setReportOpen(true)}>Report</button><Maximize2 size={16} /></div></header>
    {error && <div className="save-error">{error}</div>}
    <main className="exam-body"><QuestionView question={question} response={attempt.responses[question.id]} onChange={saveResponse} /></main>
    <footer className="exam-footer"><button disabled={attempt.currentIndex === 0} onClick={() => move(attempt.currentIndex - 1)}><ChevronLeft size={16} /> PREV</button><button className="navigator-button" onClick={() => setNavigatorOpen(true)}><Grid3X3 size={17} /> NAVIGATOR</button><div className="footer-position">{attempt.currentIndex + 1} of {ids.length}</div><button className="exit-button" onClick={() => setNavigatorOpen(true)}><LogOut size={15} /> FINISH</button><button disabled={attempt.currentIndex === ids.length - 1} onClick={() => move(attempt.currentIndex + 1)}>NEXT <ChevronRight size={16} /></button></footer>
    {navigatorOpen && <Navigator attempt={attempt} ids={ids} current={attempt.currentIndex} onJump={(index) => { void move(index); setNavigatorOpen(false); }} onClose={() => setNavigatorOpen(false)} onEnd={() => setConfirmOpen(true)} />}
    {confirmOpen && <div className="modal-backdrop"><div className="modal"><h2>{isLastFullSection ? 'Submit full mock?' : attempt.activityType === 'full' ? 'End this section?' : 'End review?'}</h2><p>You have {incomplete} incomplete {incomplete === 1 ? 'question' : 'questions'}. {isLastFullSection ? 'All sections will remain locked and the final result will be created once.' : attempt.activityType === 'full' ? 'This section will be locked and cannot be reopened.' : 'Submitting reveals answers and makes this result immutable.'}</p><div className="modal-actions"><button className="button outline" onClick={() => setConfirmOpen(false)}>CANCEL</button><button className="button primary" onClick={completeSection}>{isLastFullSection ? 'SUBMIT' : attempt.activityType === 'full' ? 'END SECTION' : 'SUBMIT'}</button></div></div></div>}
    {calculatorOpen && <CalculatorPanel onClose={() => setCalculatorOpen(false)} />}
    {notesOpen && <AttemptNotesPanel attemptId={attempt.id} questionId={question.id} onClose={() => setNotesOpen(false)} />}
    {reportOpen && <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><h2>Report a question</h2><p>External reporting is unavailable in this isolated Phase 1 rehearsal. No report has been sent and your attempt is unchanged.</p><div className="modal-actions"><button className="button primary" onClick={() => setReportOpen(false)}>CLOSE</button></div></div></div>}
  </div>;
}

function QuestionView({ question, response, onChange }: { question: PublicQuestion; response?: ResponseValue; onChange: (value: ResponseValue) => void }) {
  const split = Boolean(question.stimulus || question.table);
  return <div className={`question-layout ${split ? 'split' : ''}`}>
    {split && <section className="stimulus-pane">{question.stimulus && question.stimulus.split('\n').map((paragraph, index) => <p key={index}>{paragraph}</p>)}{question.table && <QuestionTable table={question.table} />}</section>}
    <section className="answer-pane"><h2>{question.prompt}</h2>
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
  return <div className="navigator-overlay"><div className="navigator-panel"><header><div><h2>Question Navigator</h2><p>Jump directly to any question before submitting.</p></div><button className="icon-button" onClick={onClose}><X /></button></header><div className="navigator-legend"><span><i className="answered" />Answered</span><span><i className="incomplete" />Incomplete</span><span><i className="flagged" />Flagged</span></div><div className="navigator-tabs"><button className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>Review All</button><button className={filter === 'incomplete' ? 'selected' : ''} onClick={() => setFilter('incomplete')}>Review Incomplete</button><button className={filter === 'flagged' ? 'selected' : ''} onClick={() => setFilter('flagged')}>Review Flagged</button></div><div className="navigator-grid">{visible.map(({ id, index }) => <button key={id} className={`${index === current ? 'current' : ''} ${isComplete(attempt.questions.find((q) => q.id === id), attempt.responses[id]) ? 'answered' : 'incomplete'} ${attempt.flags.includes(id) ? 'flagged' : ''}`} onClick={() => onJump(index)}>{index + 1}{attempt.flags.includes(id) && <Flag size={10} />}</button>)}</div><footer><button className="button outline" onClick={onClose}>CANCEL</button><button className="button primary" onClick={onEnd}>END REVIEW</button></footer></div></div>;
}

function isComplete(question: PublicQuestion | undefined, response: ResponseValue | undefined) {
  if (!question || response === undefined || response === '') return false;
  if (question.renderer === 'yesno') return typeof response === 'object' && question.statements?.every((statement) => response[statement.id]);
  return true;
}

function AttemptNotesPanel({ attemptId, questionId, onClose }: { attemptId: string; questionId: string; onClose: () => void }) {
  const storageKey = `medentry-attempt-note:${attemptId}:${questionId}`;
  const [note, setNote] = useState(() => localStorage.getItem(storageKey) ?? '');
  const save = () => { localStorage.setItem(storageKey, note); onClose(); };
  return <div className="notes-panel"><header><strong>My Notes · Question</strong><button onClick={onClose} aria-label="Close notes">×</button></header><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note for this question" /><button className="button primary" onClick={save}>SAVE NOTE</button></div>;
}

function formatTime(total: number) {
  const minutes = Math.floor(total / 60); const seconds = Math.max(0, total % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
