import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Info } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import { useAppState } from '../context';
import { hasValidScore } from '../scoreIntegrity';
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
  const { data, loading, error, refresh } = useAppState();
  const navigate = useNavigate();
  const [section, setSection] = useState<Section>('VR');
  const [filter, setFilter] = useState<'all' | 'continue' | 'attempted' | 'unattempted'>('all');
  const [busy, setBusy] = useState('');
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const [removedAttemptIds, setRemovedAttemptIds] = useState<Set<string>>(() => new Set());
  const instructionsTriggerRef = useRef<HTMLButtonElement>(null);
  const instructionsCloseRef = useRef<HTMLButtonElement>(null);
  const actionRef = useRef('');
  const mountedRef = useRef(false);
  const operationRef = useRef(0);
  const kindRef = useRef(kind);
  useLayoutEffect(() => {
    kindRef.current = kind;
    operationRef.current += 1;
    actionRef.current = '';
    setSection('VR');
    setFilter('all');
    setBusy('');
    setActionError('');
    setInstructionsOpen(false);
  }, [kind]);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      operationRef.current += 1;
      actionRef.current = '';
    };
  }, []);
  const closeInstructions = () => {
    setInstructionsOpen(false);
    requestAnimationFrame(() => {
      if (instructionsTriggerRef.current?.isConnected) instructionsTriggerRef.current.focus();
    });
  };
  useEffect(() => {
    if (!instructionsOpen) return;
    const frame = requestAnimationFrame(() => instructionsCloseRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [instructionsOpen]);
  const fixtureDefinitions = useMemo(() => data?.definitions.filter((definition) => definition.type === kind && definition.available && definition.rehearsal === true && (kind === 'full' || definition.section === section)) ?? [], [data, kind, section]);
  const definitions = useMemo(() => [...catalogDefinitions(kind, section), ...fixtureDefinitions], [fixtureDefinitions, kind, section]);
  const start = async (definition: Definition) => {
    if (!definition.available || definition.rehearsal !== true || actionRef.current) return;
    const operation = ++operationRef.current;
    const startedKind = kind;
    const isCurrent = () => mountedRef.current && operationRef.current === operation && kindRef.current === startedKind;
    actionRef.current = definition.id;
    setBusy(definition.id);
    setActionError('');
    try {
      const attempt = await api.start({ activityType: kind, definitionId: definition.id });
      if (!isCurrent()) { void refresh().catch(() => undefined); return; }
      try { await refresh(); } catch { /* The destination loads the created attempt directly. */ }
      if (isCurrent()) navigate(`/attempt/${attempt.id}`);
    }
    catch (cause) { if (isCurrent()) setActionError(cause instanceof Error ? cause.message : 'The mock could not be started.'); }
    finally {
      if (operationRef.current === operation) {
        actionRef.current = '';
        if (mountedRef.current) setBusy('');
      }
    }
  };
  const activeFor = (definition: Definition) => definition.available && definition.rehearsal === true ? data?.attempts.find((attempt) => attempt.activityType === kind && attempt.definitionId === definition.id && attempt.status !== 'submitted' && !removedAttemptIds.has(attempt.id)) : undefined;
  const completedFor = (definition: Definition) => definition.available && definition.rehearsal === true ? data?.attempts
    .filter((attempt) => attempt.activityType === kind && attempt.definitionId === definition.id && attempt.status === 'submitted')
    .sort((left, right) => (right.submittedAt ?? '').localeCompare(left.submittedAt ?? ''))[0] : undefined;
  const isStale = (attempt: NonNullable<ReturnType<typeof activeFor>>) => Boolean(data && attempt.bankVersion !== data.bankVersion);
  const restart = async (definition: Definition, attemptId: string) => {
    if (!definition.available || definition.rehearsal !== true || actionRef.current) return;
    const operation = ++operationRef.current;
    const startedKind = kind;
    const isCurrent = () => mountedRef.current && operationRef.current === operation && kindRef.current === startedKind;
    actionRef.current = definition.id;
    setBusy(definition.id);
    setActionError('');
    let removed = false;
    try {
      await api.remove(attemptId);
      removed = true;
      if (!isCurrent()) { void refresh().catch(() => undefined); return; }
      setRemovedAttemptIds((current) => new Set(current).add(attemptId));
      const attempt = await api.start({ activityType: kind, definitionId: definition.id });
      if (!isCurrent()) { void refresh().catch(() => undefined); return; }
      try { await refresh(); } catch { /* The destination loads the replacement directly. */ }
      if (isCurrent()) navigate(`/attempt/${attempt.id}`);
    }
    catch (cause) {
      if (removed && isCurrent()) {
        try { await refresh(); } catch { /* Keep the successfully removed row hidden locally. */ }
      }
      if (isCurrent()) setActionError(cause instanceof Error ? cause.message : 'The mock could not be restarted.');
    }
    finally {
      if (operationRef.current === operation) {
        actionRef.current = '';
        if (mountedRef.current) setBusy('');
      }
    }
  };
  const show = (definition: Definition) => {
    const active = activeFor(definition);
    const completed = completedFor(definition);
    return filter === 'all' || (filter === 'continue' && active && !isStale(active)) || (filter === 'attempted' && completed) || (filter === 'unattempted' && !active && !completed);
  };
  const visibleDefinitions = definitions.filter(show);
  const officialDefinitionIds = new Set(data?.definitions.filter((definition) => !definition.rehearsal).map((definition) => definition.id) ?? []);
  const completedSubtestCount = (value: Section) => Math.min(subtestTotals[value], new Set(data?.attempts
    .filter((attempt) => attempt.activityType === 'subtest' && attempt.section === value && attempt.status === 'submitted' && attempt.definitionId && officialDefinitionIds.has(attempt.definitionId))
    .map((attempt) => attempt.definitionId) ?? []).size);
  const changeSection = (value: Section) => {
    if (value !== section) {
      operationRef.current += 1;
      actionRef.current = '';
      setBusy('');
    }
    setSection(value);
    setActionError('');
  };
  const launchNextFullMock = () => {
    const definition = fixtureDefinitions[0];
    if (!definition) return;
    const active = activeFor(definition);
    if (active && active.bankVersion !== data?.bankVersion) void restart(definition, active.id);
    else if (active) navigate(`/attempt/${active.id}`);
    else void start(definition);
  };

  const title = kind === 'subtest' ? 'Subtest Mocks' : 'Full Mocks';
  if (!data) return <Shell><div className={`page-card mocks-page ${kind}`}><h1>{title}</h1><BootstrapBoundary loading={loading} error={error} onRetry={() => { void refresh().catch(() => undefined); }} /></div></Shell>;

  return <Shell><div className={`page-card mocks-page ${kind}`}>
    <h1>{title}</h1>
    {actionError && <p className="error-text" role="alert">{actionError}</p>}
    {kind === 'subtest' ? <div className="mocks-layout">
      <aside className="mock-section-rail" aria-label="Subtest mock sections">{(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <button key={value} className={section === value ? 'selected' : ''} aria-pressed={section === value} onClick={() => changeSection(value)}><SectionIcon section={value} size={17} /><span>{sectionNames[value]}<small>{completedSubtestCount(value)}/{subtestTotals[value]}</small></span></button>)}</aside>
      <div className="mock-main"><h2>{sectionNames[section]}</h2><PerformancePanel sectionLabel={sectionNames[section]} /></div>
    </div> : <>
      <button ref={instructionsTriggerRef} className="how-link" onClick={() => setInstructionsOpen(true)}><Info size={14} />How to use mocks</button><PerformancePanel full />
      <div className="launch-panel"><span className="launch-icon"><ArrowRight /></span><span className="rehearsal-kicker">ISOLATED PHASE 1 REHEARSAL</span><strong>Ready for more?</strong><button className="button primary" disabled={!fixtureDefinitions.length || Boolean(busy)} onClick={launchNextFullMock}>LAUNCH NEXT MOCK (P1FD)</button></div>
    </>}
    <div className={kind === 'subtest' ? 'mock-list offset' : 'mock-list'}>
      <div className="filter-tabs" role="group" aria-label="Mock filter">{(['all', 'continue', 'attempted', 'unattempted'] as const).map((value) => <button key={value} aria-pressed={filter === value} className={filter === value ? 'selected' : ''} onClick={() => { setFilter(value); setActionError(''); }}>{value[0].toUpperCase() + value.slice(1)}</button>)}</div>
      {visibleDefinitions.map((definition) => {
        const active = activeFor(definition);
        const completed = completedFor(definition);
        const restartRequired = Boolean(active && isStale(active));
        return <div className={`mock-row ${!definition.available ? 'disabled' : ''} ${definition.rehearsal ? 'rehearsal' : 'official'}`} key={definition.id}><div><strong>{definition.label}</strong><span className="mock-reference">Mock Ref. {definition.reference} <Info size={13} />{definition.rehearsal && <em className="rehearsal-badge">ISOLATED REHEARSAL</em>}</span></div><div className="mock-actions">
          {completed && <><span className="score-label">{hasValidScore(completed.score, completed) ? `Raw score: ${completed.score.earned}/${completed.score.possible}` : 'Raw score unavailable'}</span><button onClick={() => navigate(`/results/${completed.id}`)} className="text-button green">REVIEW</button></>}
          {active ? restartRequired ? <><span className="stale-attempt-note" role="status">Question bank updated · restart required</span><button className="button outline" disabled={Boolean(busy)} onClick={() => restart(definition, active.id)}>RESTART</button></> : <button className="button outline" disabled={Boolean(busy)} onClick={() => navigate(`/attempt/${active.id}`)}>CONTINUE</button> : definition.available ? <button className="button outline" disabled={Boolean(busy)} onClick={() => start(definition)}>{completed ? 'RETRY' : 'ATTEMPT'}</button> : <button className="button outline catalog-attempt" disabled aria-label={`${definition.label} unavailable until Phase 2`}>UNAVAILABLE</button>}
        </div></div>;
      })}
      {!visibleDefinitions.length && <div className="mock-filter-empty" role="status"><strong>No {filter} mocks</strong><span>Choose another filter to see available catalogue and rehearsal entries.</span></div>}
    </div>
    {kind === 'full' && <section className="vue-practice" aria-labelledby="vue-practice-title">
      <h2 id="vue-practice-title">Official VUE Practice Tests</h2>
      {['A', 'B', 'C', 'D'].map((label) => <div className="vue-row" key={label}><span>Practice Test {label}</span><span className="vue-status">PHASE 2 · UNAVAILABLE</span><div className="vue-actions"><button className="button primary" disabled title="Available after the verified Phase 2 definition is imported">ATTEMPT</button><button className="button outline" disabled title="No official result has been imported">ENTER RESULTS</button></div></div>)}
    </section>}
    {instructionsOpen && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="How to use mocks" tabIndex={-1} onKeyDown={(event) => {
      if (event.key === 'Escape') { event.preventDefault(); closeInstructions(); }
      if (event.key === 'Tab') { event.preventDefault(); instructionsCloseRef.current?.focus(); }
    }}><div className="modal mock-instructions"><span className="rehearsal-badge">PHASE 1 REHEARSAL GUIDE</span><h2>How to use mocks</h2><p>Choose an available rehearsal and complete each section under timed conditions. You can resume an unfinished rehearsal from this page or History.</p><p>Official mock instructions, breaks and transitions remain unverified and are not reproduced here. Official catalogue shells stay unavailable until their verified Phase 2 definitions are imported; this rehearsal uses only isolated temporary questions.</p><div className="modal-actions"><button ref={instructionsCloseRef} className="button primary" onClick={closeInstructions}>GOT IT</button></div></div></div>}
  </div></Shell>;
}

function BootstrapBoundary({ loading, error, onRetry }: { loading: boolean; error: string; onRetry: () => void }) {
  if (error) return <div className="mock-bootstrap-state" role="alert"><strong>QBank data could not be loaded.</strong><span>{error}</span><button className="button primary" aria-disabled={loading} aria-busy={loading} onClick={() => { if (!loading) onRetry(); }}>{loading ? 'TRYING…' : 'TRY AGAIN'}</button></div>;
  return <div className="mock-bootstrap-state" role="status">Loading QBank data…</div>;
}

function PerformancePanel({ full = false, sectionLabel = 'Overall' }: { full?: boolean; sectionLabel?: string }) {
  const metrics = ['Scaled Score', 'Percentile', 'Raw Score'] as const;
  const scopes = ['Overall', 'Verbal Reasoning', 'Decision Making', 'Quantitative Reasoning', 'Situational Judgement'] as const;
  const [metric, setMetric] = useState<(typeof metrics)[number]>('Scaled Score');
  const [scope, setScope] = useState<(typeof scopes)[number]>('Overall');
  const chartLabel = full ? `${scope} ${metric} performance chart` : `${sectionLabel} performance chart`;
  const unavailableCopy = full
    ? `${scope} ${metric} data is unavailable in this isolated Phase 1 build.`
    : `${sectionLabel} performance data is unavailable in this isolated Phase 1 build.`;
  return <div className={`performance-panel ${full ? 'full' : ''}`}><div className="performance-heading"><strong>Performance Over Time</strong>{full ? <div className="segmented" role="group" aria-label="Performance metric">{metrics.map((value) => <button key={value} aria-pressed={metric === value} className={metric === value ? 'selected' : ''} onClick={() => setMetric(value)}>{value}</button>)}</div> : <div className="chart-skeleton-tabs" aria-hidden="true"><i /><i /><i /></div>}</div>{full && <div className="performance-subtabs" role="group" aria-label="Performance section">{scopes.map((value) => <button key={value} aria-pressed={scope === value} className={scope === value ? 'selected' : ''} onClick={() => setScope(value)}>{value}</button>)}</div>}<div className="chart-placeholder chart-unavailable" role="img" aria-label={chartLabel}><span>{unavailableCopy}</span></div></div>;
}
