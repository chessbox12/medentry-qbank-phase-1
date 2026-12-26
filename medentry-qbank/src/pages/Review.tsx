import { useCallback, useEffect, useState } from 'react';
import { Archive, BarChart3, Bell, BookOpen, Bookmark, Calculator, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, Eye, Flag, GraduationCap, Home, Maximize2, MessageCircle, MessagesSquare, SlidersHorizontal, Users, Video } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { CalculatorPanel } from '../components/CalculatorPanel';
import type { Attempt, ResponseValue, ReviewQuestion } from '../types';

type ReviewFilter = 'all' | 'correct' | 'partial' | 'incorrect' | 'unanswered';

export function Review() {
  const { id, questionNumber } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [hideAnswers, setHideAnswers] = useState(false);
  const [ucat, setUcat] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [reportOpen, setReportOpen] = useState(false);
  const [maiOpen, setMaiOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(61);
  const [error, setError] = useState('');
  const index = Math.max(0, Number(questionNumber || '1') - 1);
  const load = useCallback(async () => {
    if (!id) return;
    try { setError(''); setAttempt(await api.attempt(id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Answer review could not be loaded.'); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const review = attempt?.review ?? [];
  const question = review[index];
  const response = question && attempt?.responses[question.id];
  const meta = question && attempt?.reviewMeta?.[question.id];
  const filteredIndexes = review.map((item, itemIndex) => ({ item, itemIndex })).filter(({ item }) => filter === 'all' || reviewState(item, attempt?.responses[item.id]) === filter).map(({ itemIndex }) => itemIndex);
  const filteredPosition = filteredIndexes.indexOf(index);
  const filterCounts = review.reduce((counts, item) => {
    counts[reviewState(item, attempt?.responses[item.id])] += 1;
    return counts;
  }, { correct: 0, partial: 0, incorrect: 0, unanswered: 0 });
  const go = (next: number) => navigate(`/review/${id}/${Math.max(0, Math.min(review.length - 1, next)) + 1}`);
  const applyFilter = (value: ReviewFilter) => {
    setFilter(value);
    setFilterOpen(false);
    if (value === 'all') return;
    const first = review.findIndex((item) => reviewState(item, attempt?.responses[item.id]) === value);
    if (first >= 0 && reviewState(question, response) !== value) go(first);
  };
  const saveMeta = async (values: { note?: string; bookmarked?: boolean; mistakeReason?: string }) => {
    if (!attempt || !question) return;
    try { setError(''); setAttempt(await api.save(attempt.id, { reviewMeta: { questionId: question.id, ...values } })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Review changes could not be saved.'); }
  };
  const drag = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (pointer: PointerEvent) => setLeftWidth(Math.max(32, Math.min(68, (pointer.clientX / window.innerWidth) * 100)));
    const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end);
  };
  if (!attempt || !question) return <div className="center-message">{error || 'Loading answer review…'}</div>;
  return <div className={`review-screen ${ucat ? 'review-ucat' : ''}`}>
    <header className="review-topbar"><div className="review-session-mark" aria-label="MedEntry session"><span><Clock3 size={16} /><i /></span><ChevronRight size={12} /></div><div className="review-top-actions"><CircleHelp size={17} /><Bookmark size={17} /><Bell size={17} className="red-icon" /><div><span>Evaluation User</span><small>Student</small></div><ChevronRight size={13} /></div></header>
    <aside className="review-icon-rail" aria-label="Compact navigation"><button aria-label="Back to results" onClick={() => navigate(`/results/${attempt.id}`)}><Home /></button><button disabled aria-label="Calendar unavailable in review"><CalendarDays /></button><button disabled aria-label="Chat unavailable in review"><MessageCircle /></button><button disabled aria-label="Teaching unavailable in review"><Video /></button><button disabled aria-label="Learn unavailable in review"><BookOpen /></button><button disabled aria-label="QBank review selected"><Archive className="active" /></button><button disabled aria-label="Analytics unavailable in review"><BarChart3 /></button><button disabled aria-label="Skill trainers unavailable in review"><SlidersHorizontal /></button><button disabled aria-label="Interviews unavailable in review"><MessagesSquare /></button><button disabled aria-label="University admissions unavailable in review"><GraduationCap /></button><button disabled aria-label="Community unavailable in review"><Users /></button></aside>
    {error && <div className="save-error" role="alert">{error}</div>}
    <main className="review-main"><div className="review-heading"><div><div className="breadcrumb">History / {attempt.activityType === 'practice' ? 'Practice Review' : 'Mock Review'} / <span>{attempt.label}</span></div><h1>{attempt.label} - {review.length} Questions</h1></div><div className="review-controls"><label className="toggle-control"><input type="checkbox" checked={ucat} onChange={(event) => setUcat(event.target.checked)} /><i />UCAT View</label><button onClick={() => setHideAnswers((value) => !value)}><Eye size={16} />{hideAnswers ? 'Show Answers' : 'Hide Answers'}</button><button className={filter !== 'all' ? 'active' : ''} onClick={() => setFilterOpen((value) => !value)}>Filters ({filter === 'all' ? 0 : 1})<ChevronDown size={13} /></button></div>{filterOpen && <div className="review-filter-popover"><strong>Question result</strong>{(['all', 'correct', 'partial', 'incorrect', 'unanswered'] as ReviewFilter[]).map((value) => { const count = value === 'all' ? review.length : filterCounts[value]; return <button key={value} disabled={count === 0} className={filter === value ? 'selected' : ''} onClick={() => applyFilter(value)}><span>{value[0].toUpperCase() + value.slice(1)}</span><small>{count}</small></button>; })}</div>}</div>
      <div className="review-questionbar"><div><strong>Question {index + 1}</strong><button aria-label="Bookmark question" aria-pressed={Boolean(meta?.bookmarked)} className={meta?.bookmarked ? 'active' : ''} onClick={() => saveMeta({ bookmarked: !meta?.bookmarked })}><Bookmark size={17} /></button><button onClick={() => setCalculatorOpen(true)} aria-label="Open calculator"><Calculator size={17} /></button></div><div><button onClick={() => setNotesOpen((value) => !value)}>My Notes</button><span /> <button className="report-button" onClick={() => setReportOpen(true)}>Report</button><span /><button disabled aria-label="Fullscreen unavailable in Phase 1"><Maximize2 size={16} /></button></div></div>
      <div className="review-content"><section className="review-stimulus" style={{ width: `${leftWidth}%` }}>{question.stimulus ? question.stimulus.split('\n').map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>) : question.table ? <ReviewTable question={question} /> : <div className="review-prompt-only"><Flag size={24} /><p>{question.category}</p></div>}</section><button className="review-divider" onPointerDown={drag} aria-label="Resize review columns">Ⅱ</button><section className="review-answer" style={{ width: `${100 - leftWidth}%` }}><h2>{question.prompt}</h2><AnswerReview question={question} response={response} hideAnswers={hideAnswers} />{!hideAnswers && <ReviewExplanation question={question} response={response} onAskMai={() => setMaiOpen(true)} />}<div className="review-metadata"><h3>Timing</h3><div><span>My Timing<strong>Unavailable</strong></span><span>Fixture Average<strong>Unavailable</strong></span></div><h3>Why do you think you made a mistake?</h3><select value={meta?.mistakeReason ?? ''} onChange={(event) => saveMeta({ mistakeReason: event.target.value })}><option value="">Select</option><option>Misread the question</option><option>Knowledge gap</option><option>Ran out of time</option><option>Calculation error</option></select></div></section></div>
      <footer className="review-pagination"><button disabled={filteredPosition <= 0} onClick={() => go(filteredIndexes[filteredPosition - 1])}><ChevronLeft size={15} /> PREV</button><div>{filteredIndexes.map((value) => <button key={value} className={value === index ? 'selected' : ''} onClick={() => go(value)}>{value + 1}</button>)}</div><button disabled={filteredPosition < 0 || filteredPosition === filteredIndexes.length - 1} onClick={() => go(filteredIndexes[filteredPosition + 1])}>NEXT <ChevronRight size={15} /></button></footer>
    </main>
    {notesOpen && <NotesPanel initial={meta?.note ?? ''} onClose={() => setNotesOpen(false)} onSave={(note) => { void saveMeta({ note }); setNotesOpen(false); }} />}
    {calculatorOpen && <CalculatorPanel onClose={() => setCalculatorOpen(false)} />}
    {reportOpen && <InfoModal title="Report a question" onClose={() => setReportOpen(false)}>External reporting is unavailable in this isolated Phase 1 rehearsal. No report has been sent.</InfoModal>}
    {maiOpen && <InfoModal title="Chat with Mai" onClose={() => setMaiOpen(false)}>Mai is not connected to the isolated Phase 1 evaluation build. The verified explanation remains available below the answer.</InfoModal>}
  </div>;
}

function AnswerReview({ question, response, hideAnswers }: { question: ReviewQuestion; response?: ResponseValue; hideAnswers: boolean }) {
  if (question.renderer === 'yesno' && question.statements) {
    const values = typeof response === 'object' ? response : {};
    const correct = typeof question.correct === 'object' ? question.correct : {};
    return <div className="review-statements">{question.statements.map((statement) => <div className="review-statement" key={statement.id}><strong>{statement.text}</strong><div>{['Yes', 'No'].map((value) => <span className={values[statement.id] === value ? 'chosen' : ''} key={value}><i />{value}{!hideAnswers && correct[statement.id] === value && <b>Correct Answer</b>}</span>)}</div>{!hideAnswers && <>{values[statement.id] ? <p className={values[statement.id] === correct[statement.id] ? 'correct-feedback' : 'incorrect-feedback'}>{values[statement.id] === correct[statement.id] ? 'You answered correctly' : `You selected ${values[statement.id]}`}</p> : <p className="incorrect-feedback">You did not answer this statement</p>}<h4>Explanation:</h4><p>{question.statementExplanations?.[statement.id]}</p></>}</div>)}</div>;
  }
  const correct = typeof question.correct === 'string' ? question.correct : '';
  return <div className="review-options">{question.options?.map((option) => <div className={`review-option ${response === option.id ? 'chosen' : ''}`} key={option.id}><i /><span className="review-option-copy"><span>{option.id}. {option.text}</span>{!hideAnswers && correct === option.id && <b>Correct Answer</b>}</span>{!hideAnswers && question.polls && <em><small style={{ width: `${question.polls[option.id] ?? 0}%` }} />{question.polls[option.id] ?? 0}%</em>}</div>)}</div>;
}

function ReviewExplanation({ question, response, onAskMai }: { question: ReviewQuestion; response?: ResponseValue; onAskMai: () => void }) {
  const correct = typeof question.correct === 'string' ? question.correct : null;
  const state = response === undefined ? 'You did not answer the question' : correct && response === correct ? 'You answered correctly' : 'Your answer was incorrect';
  return <div className="explanation-block"><p className={state.includes('correctly') ? 'correct-feedback' : 'incorrect-feedback'}>{state}</p><div className="mai-card"><div><span className="mai-avatar" aria-hidden="true">M</span><strong>Need help with this question or solution?</strong></div><button onClick={onAskMai}>ASK MAI</button></div><h3>Explain Answer</h3><p>{question.explanation}</p>{correct && <p>The correct answer is: <strong>{correct}</strong></p>}</div>;
}

function reviewState(question: ReviewQuestion | undefined, response: ResponseValue | undefined): Exclude<ReviewFilter, 'all'> {
  if (!question || response === undefined || response === '' || (typeof response === 'object' && Object.keys(response).length === 0)) return 'unanswered';
  if (typeof question.correct === 'string') return response === question.correct ? 'correct' : 'incorrect';
  if (typeof response !== 'object') return 'incorrect';
  const correct = question.correct;
  const hits = Object.keys(correct).filter((key) => response[key] === correct[key]).length;
  return hits === Object.keys(correct).length ? 'correct' : hits ? 'partial' : 'incorrect';
}

function InfoModal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><h2>{title}</h2><p>{children}</p><div className="modal-actions"><button className="button primary" onClick={onClose}>CLOSE</button></div></div></div>;
}

function ReviewTable({ question }: { question: ReviewQuestion }) {
  const table = question.table!;
  return <table className="question-table"><caption>{table.caption}</caption><thead><tr>{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{table.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table>;
}

function NotesPanel({ initial, onClose, onSave }: { initial: string; onClose: () => void; onSave: (note: string) => void }) {
  const [note, setNote] = useState(initial);
  return <div className="notes-panel"><header><strong>My Notes</strong><button onClick={onClose} aria-label="Close notes">×</button></header><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note for this question" /><button className="button primary" onClick={() => onSave(note)}>ADD NOTE</button></div>;
}
