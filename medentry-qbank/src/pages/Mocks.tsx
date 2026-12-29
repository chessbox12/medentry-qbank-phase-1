import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChartNoAxesColumnIncreasing, Info } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import { VuePracticeTests } from '../components/VuePracticeTests';
import { useAppState } from '../context';
import { hasValidScore } from '../scoreIntegrity';
import type { Definition, HistoryItem, Section } from '../types';

const subtestReferences: Record<Section, string[]> = {
  VR: ['V16', 'V15', 'V94', 'V03', 'V78', 'V09', 'V44', 'V72', 'V06', 'V10'],
  DM: ['D81', 'D42', 'D85', 'D12', 'D55', 'D08'],
  QR: ['Q77', 'Q59', 'Q27', 'Q76', 'Q21', 'Q09', 'Q46', 'Q18', 'Q69'],
  SJT: ['S05', 'S43', 'S77', 'S09', 'S29', 'S01'],
};
const fullReferences = ['#E15', '#E83', '#E67', '#E36', '#E80', '#E31', '#E72', '#E85', '#E42', '#E45', '#E20', '#E95', '#E63', '#E05', '#E99', '#E47', '#E19', '#E53', '#E01', '#E07', '#E50', '#E86', '#E87', '#E91', '#E90'];

function catalogDefinitions(kind: 'subtest' | 'full', section: Section): Definition[] {
  if (kind === 'subtest') {
    return subtestReferences[section].map((reference, index) => ({
      id: `catalog-${section}-${index + 1}`,
      type: 'subtest' as const,
      section,
      label: `${section === 'SJT' ? 'SJ' : section} Subtest Mock ${index + 1}`,
      reference: '#' + reference,
      description: 'Official mock shell; question definition arrives with the Phase 2 bank import.',
      durationSeconds: 0,
      available: false,
      rehearsal: false,
    }));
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
  const completedSubtestCount = (value: Section) => Math.min(subtestReferences[value].length, new Set(data?.attempts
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
  const launchNextMock = () => {
    const definition = fixtureDefinitions[0];
    if (!definition) return;
    const active = activeFor(definition);
    if (active && active.bankVersion !== data?.bankVersion) void restart(definition, active.id);
    else if (active) navigate(`/attempt/${active.id}`);
    else void start(definition);
  };

  const title = kind === 'subtest' ? 'Subtest Mocks' : 'Full Mocks';
  if (!data) return <Shell><div className={`page-card mocks-page ${kind}`}><h1>{title}</h1><BootstrapBoundary loading={loading} error={error} onRetry={() => { void refresh().catch(() => undefined); }} /></div></Shell>;

  const nextMock = fixtureDefinitions[0];
  const performance = <PerformancePanel
    section={kind === 'subtest' ? section : undefined}
    attempts={data.attempts.filter(attempt => attempt.activityType === kind
      && attempt.status === 'submitted'
      && (kind === 'full' || section === attempt.section)
      && fixtureDefinitions.some(definition => definition.id === attempt.definitionId))}
    nextMock={nextMock}
    firstMock={kind === 'subtest' && Boolean(nextMock) && !activeFor(nextMock) && !completedFor(nextMock)}
    busy={Boolean(busy)}
    launch={launchNextMock}
  />;

  return <Shell><div className={`page-card mocks-page ${kind}`}>
    <h1>{title}</h1>
    {actionError && <p className="error-text" role="alert">{actionError}</p>}
    {kind === 'subtest' ? <div className="mocks-layout">
      <aside className="mock-section-rail" aria-label="Subtest mock sections">{(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <button key={value} className={section === value ? 'selected' : ''} aria-pressed={section === value} onClick={() => changeSection(value)}><SectionIcon section={value} size={14} /><span>{sectionNames[value]}<small>{completedSubtestCount(value)}/{subtestReferences[value].length}</small></span></button>)}</aside>
      <div className="mock-main"><h2>{sectionNames[section]}</h2>{performance}</div>
    </div> : <>
      <button ref={instructionsTriggerRef} className="how-link" onClick={() => setInstructionsOpen(true)}><Info size={14} />How to use mocks</button>
      {performance}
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
      {!visibleDefinitions.length && <div className="mock-filter-empty" role="status"><strong>No {kind === 'subtest' ? 'subtest' : 'exam'} mocks found</strong><span>There are no items here yet. Try another tab or come back later.</span></div>}
    </div>
    {kind === 'full' && <VuePracticeTests />}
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

const metrics = ['Scaled Score', 'Percentile', 'Raw Score'] as const;
const scopes = ['Overall', 'VR', 'DM', 'QR', 'SJT'] as const;

function PerformancePanel({ section, attempts, nextMock, firstMock, busy, launch }: {
  section?: Section;
  attempts: HistoryItem[];
  nextMock?: Definition;
  firstMock: boolean;
  busy: boolean;
  launch: () => void;
}) {
  const [metric, setMetric] = useState<(typeof metrics)[number]>('Scaled Score');
  const [scope, setScope] = useState<(typeof scopes)[number]>('Overall');
  const activeScope = section ?? scope;
  const label = activeScope === 'Overall' ? activeScope : sectionNames[activeScope];
  const chartLabel = `${label} ${metric} performance chart`;
  const points = metric !== 'Raw Score' ? [] : attempts.flatMap(attempt => {
    const submitted = Date.parse(attempt.submittedAt ?? '');
    if (!Number.isFinite(submitted) || !hasValidScore(attempt.score, attempt)) return [];
    const score = activeScope === 'Overall' ? attempt.score : attempt.score.bySection[activeScope];
    return score ? [{ id: attempt.id, submitted, earned: score.earned, possible: score.possible }] : [];
  }).sort((a, b) => a.submitted - b.submitted);

  return <div className={`performance-panel ${section ? 'subtest' : 'full'}`}>
    <div className="performance-heading">
      <strong>Performance Over Time</strong>
      <div className="segmented" role="group" aria-label="Performance metric">
        {metrics.map(value => <button key={value} aria-pressed={metric === value} className={metric === value ? 'selected' : ''} onClick={() => setMetric(value)}>{value}</button>)}
      </div>
    </div>
    {!section && <div className="performance-subtabs" role="group" aria-label="Performance section">
      {scopes.map(value => <button key={value} aria-pressed={scope === value} className={scope === value ? 'selected' : ''} onClick={() => setScope(value)}>{value === 'Overall' ? value : sectionNames[value]}</button>)}
    </div>}
    {firstMock && nextMock ? <div className="first-mock-panel">
      <ChartNoAxesColumnIncreasing size={44} strokeWidth={1.6} aria-hidden="true" />
      <h3>No Mocks Completed Yet</h3>
      <p>Complete your first mock exam to start tracking your performance over time</p>
      <button className="button primary" disabled={busy} onClick={launch}>Launch Your First Mock ({nextMock.reference.slice(1)})</button>
      <span className="rehearsal-kicker">ISOLATED PHASE 1 REHEARSAL</span>
    </div> : <div className="mock-performance-grid">
      {points.length ? <div className="mock-score-chart" role="group" aria-label={chartLabel}>
        <strong>Raw Score</strong>
        <div className="mock-bars">
          {points.map(({ id, submitted, earned, possible }) => {
            const date = new Date(submitted).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
            const score = `${Number(earned.toFixed(2))}/${possible}`;
            return <div className="mock-bar" key={id} role="img" aria-label={`${date} · ${score}`}>
              <span>{score}</span><i style={{ height: `${100 * earned / possible}%` }} /><span>{date}</span>
            </div>;
          })}
        </div>
      </div> : <div className="chart-unavailable" role="img" aria-label={chartLabel}>
        <span>{metric === 'Raw Score' ? `No completed ${label} rehearsal scores available.` : `${label} ${metric} data is unavailable in this isolated Phase 1 build.`}</span>
      </div>}
      <div className="launch-panel">
        <span className="launch-icon"><ArrowRight /></span>
        <strong>Ready for more?</strong>
        {nextMock ? <>
          <button className="button primary" disabled={busy} onClick={launch}>LAUNCH NEXT MOCK ({nextMock.reference.replace(/^#/, '')})</button>
          <span className="rehearsal-kicker">ISOLATED PHASE 1 REHEARSAL</span>
        </> : <span>No rehearsal is available for this selection.</span>}
      </div>
    </div>}
  </div>;
}
