import { useCallback, useEffect, useState } from 'react';
import { Bookmark, Calculator, ChevronLeft, ChevronRight, Eye, Filter, Flag, Home, LibraryBig, Maximize2, StickyNote } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Brand } from '../components/Brand';
import type { Attempt, ResponseValue, ReviewQuestion } from '../types';

export function Review() {
  const { id, questionNumber } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [hideAnswers, setHideAnswers] = useState(false);
  const [ucat, setUcat] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(61);
  const index = Math.max(0, Number(questionNumber || '1') - 1);
  const load = useCallback(async () => { if (id) setAttempt(await api.attempt(id)); }, [id]);
  useEffect(() => { void load(); }, [load]);
  const review = attempt?.review ?? [];
  const question = review[index];
  const response = question && attempt?.responses[question.id];
  const meta = question && attempt?.reviewMeta?.[question.id];
  const go = (next: number) => navigate(`/review/${id}/${Math.max(0, Math.min(review.length - 1, next)) + 1}`);
  const saveMeta = async (values: { note?: string; bookmarked?: boolean; mistakeReason?: string }) => {
    if (!attempt || !question) return;
    setAttempt(await api.save(attempt.id, { reviewMeta: { questionId: question.id, ...values } }));
  };
  const drag = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (pointer: PointerEvent) => setLeftWidth(Math.max(32, Math.min(68, (pointer.clientX / window.innerWidth) * 100)));
    const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end);
  };
  if (!attempt || !question) return <div className="center-message">Loading answer review…</div>;
  return <div className={`review-screen ${ucat ? 'review-ucat' : ''}`}>
    <header className="review-topbar"><Brand compact /><div className="review-top-actions"><span>Evaluation User</span></div></header>
    <aside className="review-icon-rail"><button onClick={() => navigate(`/results/${attempt.id}`)}><ChevronLeft /></button><Home /><LibraryBig className="active" /><Bookmark /><StickyNote /></aside>
    <main className="review-main"><div className="review-heading"><div><div className="breadcrumb">History / {attempt.activityType === 'practice' ? 'Practice Review' : 'Mock Review'} / <span>{attempt.label}</span></div><h1>{attempt.label} - {review.length} Questions</h1></div><div className="review-controls"><label className="toggle-control"><input type="checkbox" checked={ucat} onChange={(event) => setUcat(event.target.checked)} /><i />UCAT View</label><button onClick={() => setHideAnswers((value) => !value)}><Eye size={16} />{hideAnswers ? 'Show Answers' : 'Hide Answers'}</button><button><Filter size={15} />Filters (0)<ChevronRight size={13} /></button></div></div>
      <div className="review-questionbar"><div><strong>Question {index + 1}</strong><button className={meta?.bookmarked ? 'active' : ''} onClick={() => saveMeta({ bookmarked: !meta?.bookmarked })}><Bookmark size={17} /></button><button><Calculator size={17} /></button></div><div><button onClick={() => setNotesOpen((value) => !value)}>My Notes</button><span /> <button className="report-button">Report</button><span /><Maximize2 size={16} /></div></div>
      <div className="review-content"><section className="review-stimulus" style={{ width: `${leftWidth}%` }}>{question.stimulus ? question.stimulus.split('\n').map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>) : question.table ? <ReviewTable question={question} /> : <div className="review-prompt-only"><Flag size={24} /><p>{question.category}</p></div>}</section><button className="review-divider" onPointerDown={drag} aria-label="Resize review columns">Ⅱ</button><section className="review-answer" style={{ width: `${100 - leftWidth}%` }}><h2>{question.prompt}</h2><AnswerReview question={question} response={response} hideAnswers={hideAnswers} />{!hideAnswers && <ReviewExplanation question={question} response={response} />}<div className="review-metadata"><h3>Timing</h3><div><span>My Timing<strong>5 Sec</strong></span><span>Fixture Average<strong>Unavailable</strong></span></div><h3>Why do you think you made a mistake?</h3><select value={meta?.mistakeReason ?? ''} onChange={(event) => saveMeta({ mistakeReason: event.target.value })}><option value="">Select</option><option>Misread the question</option><option>Knowledge gap</option><option>Ran out of time</option><option>Calculation error</option></select></div></section></div>
      <footer className="review-pagination"><button disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft size={15} /> PREV</button><div>{review.map((_, value) => <button key={value} className={value === index ? 'selected' : ''} onClick={() => go(value)}>{value + 1}</button>)}</div><button disabled={index === review.length - 1} onClick={() => go(index + 1)}>NEXT <ChevronRight size={15} /></button></footer>
    </main>
    {notesOpen && <NotesPanel initial={meta?.note ?? ''} onClose={() => setNotesOpen(false)} onSave={(note) => { void saveMeta({ note }); setNotesOpen(false); }} />}
  </div>;
}

function AnswerReview({ question, response, hideAnswers }: { question: ReviewQuestion; response?: ResponseValue; hideAnswers: boolean }) {
  if (question.renderer === 'yesno' && question.statements) {
    const values = typeof response === 'object' ? response : {};
    const correct = typeof question.correct === 'object' ? question.correct : {};
    return <div className="review-statements">{question.statements.map((statement) => <div className="review-statement" key={statement.id}><strong>{statement.text}</strong><div>{['Yes', 'No'].map((value) => <span className={values[statement.id] === value ? 'chosen' : ''} key={value}><i />{value}{!hideAnswers && correct[statement.id] === value && <b>Correct Answer</b>}</span>)}</div>{!hideAnswers && <>{values[statement.id] ? <p className={values[statement.id] === correct[statement.id] ? 'correct-feedback' : 'incorrect-feedback'}>{values[statement.id] === correct[statement.id] ? 'You answered correctly' : `You selected ${values[statement.id]}`}</p> : <p className="incorrect-feedback">You did not answer this statement</p>}<h4>Explanation:</h4><p>{question.statementExplanations?.[statement.id]}</p></>}</div>)}</div>;
  }
  const correct = typeof question.correct === 'string' ? question.correct : '';
  return <div className="review-options">{question.options?.map((option) => <div className={`review-option ${response === option.id ? 'chosen' : ''}`} key={option.id}><i /><span>{option.id}. {option.text}</span>{!hideAnswers && correct === option.id && <b>Correct Answer</b>}{!hideAnswers && question.polls && <em><small style={{ width: `${question.polls[option.id] ?? 0}%` }} />{question.polls[option.id] ?? 0}%</em>}</div>)}</div>;
}

function ReviewExplanation({ question, response }: { question: ReviewQuestion; response?: ResponseValue }) {
  const correct = typeof question.correct === 'string' ? question.correct : null;
  const state = response === undefined ? 'You did not answer the question' : correct && response === correct ? 'You answered correctly' : 'Your answer was incorrect';
  return <div className="explanation-block"><p className={state.includes('correctly') ? 'correct-feedback' : 'incorrect-feedback'}>{state}</p><div className="mai-card"><span>Need help with this question or solution?</span><button>ASK MAI</button></div><h3>Explain Answer</h3><p>{question.explanation}</p>{correct && <p>The correct answer is: <strong>{correct}</strong></p>}</div>;
}

function ReviewTable({ question }: { question: ReviewQuestion }) {
  const table = question.table!;
  return <table className="question-table"><caption>{table.caption}</caption><thead><tr>{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{table.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table>;
}

function NotesPanel({ initial, onClose, onSave }: { initial: string; onClose: () => void; onSave: (note: string) => void }) {
  const [note, setNote] = useState(initial);
  return <div className="notes-panel"><header><strong>My Notes</strong><button onClick={onClose}>×</button></header><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note for this question" /><button className="button primary" onClick={() => onSave(note)}>ADD NOTE</button></div>;
}
