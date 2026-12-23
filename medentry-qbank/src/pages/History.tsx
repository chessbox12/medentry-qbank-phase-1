import { useMemo, useState } from 'react';
import { CalendarDays, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { EmptyState, SectionIcon, Shell, activityNames, sectionNames } from '../components/Shell';
import { useAppState } from '../context';
import type { ActivityType, Section } from '../types';

export function History() {
  const { data, refresh } = useAppState();
  const navigate = useNavigate();
  const [tab, setTab] = useState<ActivityType>('practice');
  const [section, setSection] = useState<Section | ''>('');
  const [status, setStatus] = useState<'all' | 'active' | 'submitted'>('all');
  const [view, setView] = useState<'attempts' | 'questions'>('attempts');
  const [removeId, setRemoveId] = useState('');
  const attempts = useMemo(() => (data?.attempts ?? []).filter((attempt) => attempt.activityType === tab && (!section || attempt.section === section) && (status === 'all' || (status === 'active' ? attempt.status !== 'submitted' : attempt.status === 'submitted'))), [data, tab, section, status]);
  const remove = async () => { await api.remove(removeId); setRemoveId(''); await refresh(); };
  const retry = async (id: string) => { const attempt = await api.retry(id); await refresh(); navigate(`/attempt/${attempt.id}`); };

  return <Shell><div className="page-card history-page"><h1>History</h1>
    <div className="history-tabs">{(['practice', 'subtest', 'full'] as ActivityType[]).map((value) => <button key={value} className={tab === value ? 'selected' : ''} onClick={() => setTab(value)}>{activityNames[value]}</button>)}</div>
    <div className="history-layout"><section className="history-main"><div className="history-title"><h2>QBank History</h2><div className="segmented"><button className={view === 'attempts' ? 'selected' : ''} onClick={() => setView('attempts')}>ATTEMPTS</button><button className={view === 'questions' ? 'selected' : ''} onClick={() => setView('questions')}>QUESTIONS</button></div></div>
      {view === 'questions' ? <EmptyState title="Question history is ready for Phase 2" detail="Per-question bank filters will populate when the authorised bank is integrated." /> : attempts.length ? <div className="history-list">{attempts.map((attempt) => {
        const count = Object.values(attempt.questionIds).flat().length;
        const displaySection = attempt.section ?? 'VR';
        return <article className="history-row" key={attempt.id}><span className="section-bubble pink"><SectionIcon section={displaySection} size={22} /></span><div className="history-copy"><strong>{attempt.label}</strong><span>{count} Questions{attempt.submittedAt ? ` / ${new Date(attempt.submittedAt).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</span></div><div className="history-actions">{attempt.status !== 'submitted' ? <><button className="text-button" onClick={() => navigate(`/attempt/${attempt.id}`)}>CONTINUE</button><button className="icon-button" aria-label={`Delete ${attempt.label}`} onClick={() => setRemoveId(attempt.id)}><Trash2 size={16} /></button></> : <><span className="history-score">{attempt.score?.earned ?? 0}/{attempt.score?.possible ?? count}</span><button className="text-button green" onClick={() => navigate(`/results/${attempt.id}`)}>REVIEW</button>{attempt.activityType !== 'full' && <button className="text-button" onClick={() => retry(attempt.id)}>RETRY</button>}</>}</div></article>;
      })}</div> : <EmptyState title="No matching attempts" detail="Start a Phase 1 practice or rehearsal mock to see it here." />}
    </section><aside className="history-filter"><h3>Filter</h3><label>Subtest<select value={section} onChange={(event) => setSection(event.target.value as Section | '')}><option value="">Select</option>{(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <option key={value} value={value}>{sectionNames[value]}</option>)}</select></label><hr /><fieldset><legend>Attempt State</legend>{[['all','All'],['active','In Progress'],['submitted','Complete']].map(([value,label]) => <label className="radio-row" key={value}><input type="radio" name="status" checked={status === value} onChange={() => setStatus(value as typeof status)} />{label}</label>)}</fieldset><hr /><label>Date Range<span className="fake-date">From <CalendarDays size={17} /></span><span className="fake-date">To <CalendarDays size={17} /></span></label><button className="text-button" onClick={() => { setSection(''); setStatus('all'); }}>CLEAR</button></aside></div>
    {removeId && <div className="modal-backdrop"><div className="modal"><h2>Clear this unfinished attempt?</h2><p>Its local answers, flags and timer state will be removed. Completed results remain immutable.</p><div className="modal-actions"><button className="button outline" onClick={() => setRemoveId('')}>CANCEL</button><button className="button primary" onClick={remove}>CLEAR</button></div></div></div>}
  </div></Shell>;
}
