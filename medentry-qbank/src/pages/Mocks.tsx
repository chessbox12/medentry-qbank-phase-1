import { useMemo, useState } from 'react';
import { ArrowRight, Info } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import { useAppState } from '../context';
import type { Definition, Section } from '../types';

const subtestTotals: Record<Section, number> = { VR: 10, DM: 6, QR: 9, SJT: 6 };
const vrReferences = ['#V16', '#V15', '#V94', '#V03', '#V78', '#V09', '#V44', '#V72', '#V06', '#V10'];
const fullReferences = ['#E15', '#E83', '#E67', '#E36', '#E80', '#E31', '#E72', '#E85', '#E42', '#E45', '#E20', '#E95', '#E63', '#E05', '#E99', '#E47', '#E19', '#E53', '#E01', '#E07', '#E50', '#E86', '#E87', '#E91', '#E90'];

function catalogDefinitions(kind: 'subtest' | 'full', section: Section): Definition[] {
  if (kind === 'subtest') {
    const laterMocks = Array.from({ length: subtestTotals[section] - 1 }, (_, index) => ({
      id: `catalog-${section}-${index + 2}`,
      type: 'subtest' as const,
      section,
      label: `${section} Subtest Mock ${index + 2}`,
      reference: section === 'VR' ? vrReferences[index + 1] : '#—',
      description: 'Official mock shell; question definition arrives with the Phase 2 bank import.',
      durationSeconds: 0,
      available: false,
      rehearsal: false,
    }));
    return [...laterMocks, {
      id: `catalog-${section}-1`,
      type: 'subtest' as const,
      section,
      label: `${section} Subtest Mock 1`,
      reference: section === 'VR' ? vrReferences[0] : '#—',
      description: 'Official mock shell; question definition arrives with the Phase 2 bank import.',
      durationSeconds: 0,
      available: false,
      rehearsal: false,
    }];
  }
  return [
    { id: 'catalog-full-diagnostic', type: 'full' as const, label: 'Full Diagnostic Mock', reference: '#FD01', description: 'Official mock shell.', durationSeconds: 0, available: false, rehearsal: false },
    ...Array.from({ length: 24 }, (_, index) => ({
      id: `catalog-full-${index + 2}`,
      type: 'full' as const,
      label: `Full Mock ${index + 2}`,
      reference: fullReferences[index + 1],
      description: 'Official mock shell; question definition arrives with the Phase 2 bank import.',
      durationSeconds: 0,
      available: false,
      rehearsal: false,
    })),
    { id: 'catalog-full-1', type: 'full' as const, label: 'Full Mock 1', reference: fullReferences[0], description: 'Official mock shell; question definition arrives with the Phase 2 bank import.', durationSeconds: 0, available: false, rehearsal: false },
  ];
}

export function Mocks({ kind }: { kind: 'subtest' | 'full' }) {
  const { data, refresh } = useAppState();
  const navigate = useNavigate();
  const [section, setSection] = useState<Section>('VR');
  const [filter, setFilter] = useState<'all' | 'continue' | 'attempted' | 'unattempted'>('all');
  const [busy, setBusy] = useState('');
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const fixtureDefinitions = useMemo(() => data?.definitions.filter((definition) => definition.type === kind && definition.available && (kind === 'full' || definition.section === section)) ?? [], [data, kind, section]);
  const definitions = useMemo(() => [...catalogDefinitions(kind, section), ...fixtureDefinitions], [fixtureDefinitions, kind, section]);
  const start = async (definition: Definition) => {
    if (!definition.available) return;
    setBusy(definition.id);
    setActionError('');
    try { const attempt = await api.start({ activityType: kind, definitionId: definition.id }); await refresh(); navigate(`/attempt/${attempt.id}`); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'The mock could not be started.'); }
    finally { setBusy(''); }
  };
  const prior = (definition: Definition) => data?.attempts.find((attempt) => attempt.definitionId === definition.id);
  const show = (definition: Definition) => {
    const attempt = prior(definition);
    return filter === 'all' || (filter === 'continue' && attempt && attempt.status !== 'submitted') || (filter === 'attempted' && attempt?.status === 'submitted') || (filter === 'unattempted' && !attempt);
  };
  const launchNextFullMock = () => {
    const definition = fixtureDefinitions[0];
    if (!definition) return;
    const active = data?.attempts.find((attempt) => attempt.definitionId === definition.id && attempt.status !== 'submitted');
    if (active) navigate(`/attempt/${active.id}`);
    else void start(definition);
  };

  return <Shell><div className={`page-card mocks-page ${kind}`}>
    <h1>{kind === 'subtest' ? 'Subtest Mocks' : 'Full Mocks'}</h1>
    {actionError && <p className="error-text" role="alert">{actionError}</p>}
    {kind === 'subtest' ? <div className="mocks-layout">
      <aside className="mock-section-rail">{(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <button key={value} className={section === value ? 'selected' : ''} onClick={() => setSection(value)}><SectionIcon section={value} size={17} /><span>{sectionNames[value]}<small>{data?.attempts.filter((a) => a.activityType === 'subtest' && a.section === value && a.status === 'submitted').length ?? 0}/{subtestTotals[value]}</small></span></button>)}</aside>
      <div className="mock-main"><h2>{sectionNames[section]}</h2><PerformancePanel /></div>
    </div> : <>
      <button className="how-link" onClick={() => setInstructionsOpen(true)}><Info size={14} />How to use mocks</button><PerformancePanel full />
      <div className="launch-panel"><span className="launch-icon"><ArrowRight /></span><strong>Ready for more?</strong><button className="button primary" onClick={launchNextFullMock}>LAUNCH NEXT MOCK (P1FD)</button></div>
    </>}
    <div className={kind === 'subtest' ? 'mock-list offset' : 'mock-list'}>
      <div className="filter-tabs">{(['all', 'continue', 'attempted', 'unattempted'] as const).map((value) => <button key={value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}</div>
      {definitions.filter(show).map((definition) => {
        const attempt = prior(definition);
        return <div className={`mock-row ${!definition.available ? 'disabled' : ''}`} key={definition.id}><div><strong>{definition.label}</strong><span>Mock Ref. {definition.reference} <Info size={13} /></span></div><div className="mock-actions">
          {attempt?.status === 'submitted' && <><span className="score-label">Score: {attempt.score?.earned ?? 0}/{attempt.score?.possible ?? 0}</span><button onClick={() => navigate(`/results/${attempt.id}`)} className="text-button green">REVIEW</button></>}
          {attempt && attempt.status !== 'submitted' ? <button className="button outline" onClick={() => navigate(`/attempt/${attempt.id}`)}>CONTINUE</button> : definition.available ? <button className="button outline" disabled={busy === definition.id} onClick={() => start(definition)}>ATTEMPT</button> : <button className="button outline catalog-attempt" disabled aria-label={`${definition.label} unavailable until Phase 2`}>ATTEMPT</button>}
        </div></div>;
      })}
    </div>
    {kind === 'full' && <section className="vue-practice" aria-labelledby="vue-practice-title">
      <h2 id="vue-practice-title">Official VUE Practice Tests</h2>
      {['A', 'B', 'C', 'D'].map((label) => <div className="vue-row" key={label}><span>Practice Test {label}</span><div className="vue-actions"><button className="button primary" disabled title="Available after the verified Phase 2 definition is imported">ATTEMPT</button><button className="button outline" disabled title="No official result has been imported">ENTER RESULTS</button></div></div>)}
    </section>}
    {instructionsOpen && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="How to use mocks"><div className="modal mock-instructions"><h2>How to use mocks</h2><p>Choose an available mock and complete each section under timed conditions. You can resume an unfinished rehearsal from this page or History.</p><p>Official mock shells are visible for layout parity but remain unavailable until their verified Phase 2 definitions are imported. The Phase 1 rehearsal uses only isolated temporary questions.</p><div className="modal-actions"><button className="button primary" onClick={() => setInstructionsOpen(false)}>GOT IT</button></div></div></div>}
  </div></Shell>;
}

function PerformancePanel({ full = false }: { full?: boolean }) {
  const metrics = ['Scaled Score', 'Percentile', 'Raw Score'] as const;
  const scopes = ['Overall', 'Verbal Reasoning', 'Decision Making', 'Quantitative Reasoning', 'Situational Judgement'] as const;
  const [metric, setMetric] = useState<(typeof metrics)[number]>('Scaled Score');
  const [scope, setScope] = useState<(typeof scopes)[number]>('Overall');
  return <div className={`performance-panel ${full ? 'full' : ''}`}><div className="performance-heading"><strong>Performance Over Time</strong>{full ? <div className="segmented">{metrics.map((value) => <button key={value} className={metric === value ? 'selected' : ''} onClick={() => setMetric(value)}>{value}</button>)}</div> : <div className="chart-skeleton-tabs" aria-hidden="true"><i /><i /><i /></div>}</div>{full && <div className="performance-subtabs">{scopes.map((value) => <button key={value} className={scope === value ? 'selected' : ''} onClick={() => setScope(value)}>{value}</button>)}</div>}<div className="chart-placeholder" aria-label={`${scope} ${metric} performance chart`}><span className="chart-empty">{full ? `${scope} ${metric.toLowerCase()} data is unavailable until a verified official mock is completed.` : 'Performance data will appear after a completed rehearsal.'}</span></div></div>;
}
