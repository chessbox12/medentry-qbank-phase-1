import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { EmptyState, SectionIcon, Shell, activityNames, sectionNames } from '../components/Shell';
import { useAppState } from '../context';
import type { ActivityType, Attempt, ResponseValue, ReviewQuestion, Section } from '../types';

export function History() {
  const { data, refresh } = useAppState();
  const navigate = useNavigate();
  const [tab, setTab] = useState<ActivityType>('practice');
  const [section, setSection] = useState<Section | ''>('');
  const [status, setStatus] = useState<'all' | 'active' | 'submitted'>('all');
  const [view, setView] = useState<'attempts' | 'questions'>('attempts');
  const [removeId, setRemoveId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [questionAttempts, setQuestionAttempts] = useState<Attempt[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const attempts = useMemo(() => (data?.attempts ?? []).filter((attempt) => {
    const attemptDate = (attempt.submittedAt ?? attempt.updatedAt).slice(0, 10);
    return attempt.activityType === tab && (!section || attempt.section === section) && (status === 'all' || (status === 'active' ? attempt.status !== 'submitted' : attempt.status === 'submitted')) && (!from || attemptDate >= from) && (!to || attemptDate <= to);
  }), [data, tab, section, status, from, to]);
  useEffect(() => {
    if (view !== 'questions') return;
    let cancelled = false;
    const completed = attempts.filter((attempt) => attempt.status === 'submitted');
    setQuestionsLoading(true);
    setActionError('');
    void Promise.all(completed.map((attempt) => api.attempt(attempt.id))).then((values) => {
      if (!cancelled) setQuestionAttempts(values);
    }).catch((cause) => {
      if (!cancelled) { setQuestionAttempts([]); setActionError(cause instanceof Error ? cause.message : 'Question history could not be loaded.'); }
    }).finally(() => { if (!cancelled) setQuestionsLoading(false); });
    return () => { cancelled = true; };
  }, [attempts, view]);
  const questionHistory = useMemo(() => questionAttempts.flatMap((attempt) => (attempt.review ?? []).map((question, index) => ({ attempt, question, index, state: questionState(question, attempt.responses[question.id]) }))), [questionAttempts]);
  const remove = async () => {
    setBusy(true); setActionError('');
    try { await api.remove(removeId); setRemoveId(''); await refresh(); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Attempt could not be cleared.'); }
    finally { setBusy(false); }
  };
  const retry = async (id: string) => {
    setBusy(true); setActionError('');
    try { const attempt = await api.retry(id); await refresh(); navigate(`/attempt/${attempt.id}`); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Incorrect questions could not be retried.'); }
    finally { setBusy(false); }
  };

  return <Shell><div className="page-card history-page"><h1>History</h1>{actionError && <p className="error-text" role="alert">{actionError}</p>}
    <div className="history-tabs">{(['practice', 'subtest', 'full'] as ActivityType[]).map((value) => <button key={value} className={tab === value ? 'selected' : ''} onClick={() => setTab(value)}>{activityNames[value]}</button>)}</div>
    <div className="history-layout"><section className="history-main"><div className="history-title"><h2>QBank History</h2><div className="segmented"><button className={view === 'attempts' ? 'selected' : ''} onClick={() => setView('attempts')}>ATTEMPTS</button><button className={view === 'questions' ? 'selected' : ''} onClick={() => setView('questions')}>QUESTIONS</button></div></div>
      {view === 'questions' ? questionsLoading ? <div className="history-loading">Loading question history…</div> : questionHistory.length ? <div className="question-history-list">{questionHistory.map(({ attempt, question, index, state }) => <article className="question-history-row" key={`${attempt.id}-${question.id}`}><span className={`question-state ${state}`}>{state === 'correct' ? 'Correct' : state === 'partial' ? 'Partial' : state === 'incorrect' ? 'Incorrect' : 'Unanswered'}</span><div><strong>{question.prompt}</strong><span>{sectionNames[question.section]} · {question.category} · {attempt.label}</span></div><button className="text-button green" onClick={() => navigate(`/review/${attempt.id}/${index + 1}`)}>REVIEW</button></article>)}</div> : <EmptyState title="No question history" detail="No completed questions match the selected filters." /> : attempts.length ? <div className="history-list">{attempts.map((attempt) => {
        const count = Object.values(attempt.questionIds).flat().length;
        const displaySection = attempt.section ?? 'VR';
        return <article className="history-row" key={attempt.id}><span className="section-bubble pink"><SectionIcon section={displaySection} size={22} /></span><div className="history-copy"><strong>{attempt.label}</strong><span>{count} Questions{attempt.submittedAt ? ` / ${new Date(attempt.submittedAt).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</span></div><div className="history-actions">{attempt.status !== 'submitted' ? <><button className="text-button" onClick={() => navigate(`/attempt/${attempt.id}`)}>CONTINUE</button><button className="icon-button" aria-label={`Delete ${attempt.label}`} onClick={() => setRemoveId(attempt.id)}><Trash2 size={16} /></button></> : <><span className="history-score">{attempt.score?.earned ?? 0}/{attempt.score?.possible ?? count}</span><button className="text-button green" onClick={() => navigate(`/results/${attempt.id}`)}>REVIEW</button>{attempt.activityType !== 'full' && <button className="text-button" disabled={busy} onClick={() => retry(attempt.id)}>RETRY</button>}</>}</div></article>;
      })}</div> : <EmptyState title="No matching attempts" detail="No attempts match the selected filters." />}
    </section><aside className="history-filter"><h3>Filter</h3><label>Subtest<select value={section} onChange={(event) => setSection(event.target.value as Section | '')}><option value="">Select</option>{(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <option key={value} value={value}>{sectionNames[value]}</option>)}</select></label><hr /><fieldset><legend>Attempt State</legend>{[['all','All'],['active','In Progress'],['submitted','Complete']].map(([value,label]) => <label className="radio-row" key={value}><input type="radio" name="status" checked={status === value} onChange={() => setStatus(value as typeof status)} />{label}</label>)}</fieldset><hr /><div className="history-date-range"><span>Date Range</span><label>From<input aria-label="From date" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label>To<input aria-label="To date" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label></div><button className="text-button" onClick={() => { setSection(''); setStatus('all'); setFrom(''); setTo(''); }}>CLEAR</button></aside></div>
    {removeId && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="clear-attempt-title"><div className="modal"><h2 id="clear-attempt-title">Clear this unfinished attempt?</h2><p>Its local answers, flags and timer state will be removed. Completed results remain immutable.</p><div className="modal-actions"><button className="button outline" onClick={() => setRemoveId('')}>CANCEL</button><button className="button primary" disabled={busy} onClick={remove}>CLEAR</button></div></div></div>}
  </div></Shell>;
}

function questionState(question: ReviewQuestion, response: ResponseValue | undefined) {
  if (response === undefined || response === '' || (typeof response === 'object' && Object.keys(response).length === 0)) return 'unanswered' as const;
  if (typeof question.correct === 'string') return response === question.correct ? 'correct' as const : 'incorrect' as const;
  if (typeof response !== 'object') return 'incorrect' as const;
  const correct = question.correct;
  const keys = Object.keys(correct);
  const hits = keys.filter((key) => response[key] === correct[key]).length;
  return hits === keys.length ? 'correct' as const : hits ? 'partial' as const : 'incorrect' as const;
}
