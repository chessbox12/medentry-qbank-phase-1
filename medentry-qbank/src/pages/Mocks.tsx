import { useMemo, useState } from 'react';
import { ArrowRight, Info } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import { useAppState } from '../context';
import type { Definition, Section } from '../types';

export function Mocks({ kind }: { kind: 'subtest' | 'full' }) {
  const { data, refresh } = useAppState();
  const navigate = useNavigate();
  const [section, setSection] = useState<Section>('VR');
  const [filter, setFilter] = useState<'all' | 'continue' | 'attempted' | 'unattempted'>('all');
  const [busy, setBusy] = useState('');
  const definitions = useMemo(() => data?.definitions.filter((definition) => definition.type === kind && (kind === 'full' || definition.section === section)) ?? [], [data, kind, section]);
  const start = async (definition: Definition) => {
    if (!definition.available) return;
    setBusy(definition.id);
    try { const attempt = await api.start({ activityType: kind, definitionId: definition.id }); await refresh(); navigate(`/attempt/${attempt.id}`); }
    finally { setBusy(''); }
  };
  const prior = (definition: Definition) => data?.attempts.find((attempt) => attempt.definitionId === definition.id);
  const show = (definition: Definition) => {
    const attempt = prior(definition);
    return filter === 'all' || (filter === 'continue' && attempt && attempt.status !== 'submitted') || (filter === 'attempted' && attempt?.status === 'submitted') || (filter === 'unattempted' && !attempt);
  };

  return <Shell><div className={`page-card mocks-page ${kind}`}>
    <h1>{kind === 'subtest' ? 'Subtest Mocks' : 'Full Mocks'}</h1>
    {kind === 'subtest' ? <div className="mocks-layout">
      <aside className="mock-section-rail">{(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <button key={value} className={section === value ? 'selected' : ''} onClick={() => setSection(value)}><SectionIcon section={value} size={17} /><span>{sectionNames[value]}<small>{data?.attempts.filter((a) => a.activityType === 'subtest' && a.section === value && a.status === 'submitted').length ?? 0}/1</small></span></button>)}</aside>
      <div className="mock-main"><h2>{sectionNames[section]}</h2><PerformancePanel /></div>
    </div> : <>
      <button className="how-link"><Info size={14} />How to use mocks</button><PerformancePanel full />
      <div className="launch-panel"><span className="launch-icon"><ArrowRight /></span><strong>Ready for more?</strong><button className="button primary" onClick={() => definitions.find((d) => d.available) && start(definitions.find((d) => d.available)!)}>LAUNCH NEXT MOCK (P1FD)</button></div>
    </>}
    <div className={kind === 'subtest' ? 'mock-list offset' : 'mock-list'}>
      <div className="filter-tabs">{(['all', 'continue', 'attempted', 'unattempted'] as const).map((value) => <button key={value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}</div>
      {definitions.filter(show).map((definition) => {
        const attempt = prior(definition);
        return <div className={`mock-row ${!definition.available ? 'disabled' : ''}`} key={definition.id}><div><strong>{definition.label}</strong><span>Mock Ref. {definition.reference} <Info size={13} /></span><small>{definition.description}</small></div><div className="mock-actions">
          {attempt?.status === 'submitted' && <><span className="score-label">Score: {attempt.score?.earned ?? 0}/{attempt.score?.possible ?? 0}</span><button onClick={() => navigate(`/results/${attempt.id}`)} className="text-button green">REVIEW</button></>}
          {attempt && attempt.status !== 'submitted' ? <button className="button outline" onClick={() => navigate(`/attempt/${attempt.id}`)}>CONTINUE</button> : definition.available ? <button className="button outline" disabled={busy === definition.id} onClick={() => start(definition)}>ATTEMPT</button> : <span className="unavailable-pill">UNAVAILABLE</span>}
        </div></div>;
      })}
    </div>
  </div></Shell>;
}

function PerformancePanel({ full = false }: { full?: boolean }) {
  return <div className={`performance-panel ${full ? 'full' : ''}`}><div className="performance-heading"><strong>Performance Over Time</strong>{full && <div className="segmented"><button className="selected">Scaled Score</button><button>Percentile</button><button>Raw Score</button></div>}</div>{full && <div className="performance-subtabs">Overall · Verbal Reasoning · Decision Making · Quantitative Reasoning · Situational Judgement</div>}<div className="chart-placeholder"><span>Phase 1 results will appear here</span></div></div>;
}
