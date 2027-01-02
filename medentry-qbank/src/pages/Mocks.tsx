import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, ChartNoAxesColumnIncreasing, ChevronDown, Info, Search } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useProfile } from '../profile';
import { LocalLaunch, localPath } from '../fullMock/LocalExam';
import { connected, enabled, usePack } from '../fullMock/pack';
import { PrivateRow as LocalRow, usePrivatePoints as useLocalPoints } from '../fullMock/Mock.jsx';
import { api } from '../api';
import { ClearAttemptDialog } from '../components/ClearAttemptDialog';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import { VuePracticeTests } from '../components/VuePracticeTests';
import { useAppState } from '../context';
import { ReviewAttempt } from '../components/HistoryRetry';
import { parseHistoryDate } from '../historyDate';
import { mockSections, subtestReferences } from '../mockCatalog';
import { hasValidScore } from '../scoreIntegrity';
import { AttemptCompleted, AttemptMissing } from '../../server/history';
import type { Definition, HistoryItem, Section } from '../types';

const mockFilters = ['all', 'continue', 'attempted', 'unattempted'] as const;
type MockFilter = typeof mockFilters[number];
const fullReferences = ['#E15', '#E83', '#E67', '#E36', '#E80', '#E31', '#E72', '#E85', '#E42', '#E45', '#E20', '#E95', '#E63', '#E05', '#E99', '#E47', '#E19', '#E53', '#E01', '#E07', '#E50', '#E86', '#E87', '#E91', '#E90'];

function submissionTime(attempt: HistoryItem) {
  return parseHistoryDate(attempt.submittedAt)?.getTime() ?? Number.NEGATIVE_INFINITY;
}

function matchesRehearsal(attempt: HistoryItem, definition: Definition) {
  return definition.available === true && definition.rehearsal === true
    && attempt.definitionId === definition.id && attempt.activityType === definition.type
    && (definition.type === 'full' || attempt.section === definition.section);
}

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

// Long controls become horizontally scrollable on phones. Move just the
// affected row, without scrolling the page or displacing an open VUE form.
function useSelectionRail<T extends HTMLElement>(selection: string, ready = true) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const rail = ref.current;
    if (!ready || !rail) return;
    const active = rail.querySelector('button[aria-pressed="true"], button[aria-selected="true"]');
    if (!active) return;
    const reveal = () => {
      if (rail.scrollWidth <= rail.clientWidth) return;
      const item = (rail.querySelector('button:focus') ?? active).getBoundingClientRect();
      const bounds = rail.getBoundingClientRect();
      if (item.left < bounds.left) rail.scrollLeft -= Math.ceil(bounds.left - item.left);
      else if (item.right > bounds.right) rail.scrollLeft += Math.ceil(item.right - bounds.right);
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [selection, ready]);
  return ref;
}

export function Mocks({ kind }: { kind: 'subtest' | 'full' }) {
  const { data, loading, error, refresh } = useAppState();
  const navigate = useNavigate();
  const { sectionId } = useParams();
  const { hash, key: locationKey } = useLocation();
  const requestedSection = mockSections.find((_, index) => String(index + 1) === sectionId);
  const section = requestedSection ?? 'VR';
  const sectionRail = useSelectionRail<HTMLElement>(section, Boolean(data) && kind === 'subtest');
  const [filter, setFilter] = useState<MockFilter>('all');
  const filterRail = useSelectionRail<HTMLDivElement>(filter, Boolean(data));
  const filterPanelId = useId();
  const [busy, setBusy] = useState('');
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [detail,setDetail] = useState<Definition>();
  const [reviewId, setReviewId] = useState('');
  const [restartCandidate, setRestartCandidate] = useState('');
  const [actionError, setActionError] = useState('');
  const [removedAttemptIds, setRemovedAttemptIds] = useState<Set<string>>(() => new Set());
  const instructionsTriggerRef = useRef<HTMLButtonElement>(null);
  const actionRef = useRef('');
  const mountedRef = useRef(false);
  const operationRef = useRef(0);
  const kindRef = useRef(kind);
  useLayoutEffect(() => {
    kindRef.current = kind;
    operationRef.current += 1;
    actionRef.current = '';
    setBusy('');
    setActionError('');
    setInstructionsOpen(false);
    setReviewId('');
    setRestartCandidate('');
  }, [kind, section]);
  useLayoutEffect(() => { setFilter('all'); }, [kind]);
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
  const fixtureDefinitions = useMemo(() => data?.definitions.filter((definition) => definition.type === kind && definition.available === true && definition.rehearsal === true && (kind === 'full' || definition.section === section)) ?? [], [data, kind, section]);
  const definitions = useMemo(() => [...catalogDefinitions(kind, section), ...fixtureDefinitions], [fixtureDefinitions, kind, section]);
  const reached = useRef('');
  useLayoutEffect(() => {
    if (!hash) { reached.current = ''; return; }
    // Reveal once per navigation, after the selected filter mounts its row.
    if (locationKey === reached.current || (!/^#vue-[A-D]$/.test(hash) && !fixtureDefinitions.some(d => '#mock-' + d.id === hash))) return;
    const card = document.getElementById(hash.slice(1));
    if (!card) return;
    reached.current = locationKey;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [hash, locationKey, fixtureDefinitions, filter]);
  // A quit rehearsal keeps running while the catalogue is open. Let the
  // adapter decide whether the deadline leads to results or a section break.
  const nextDeadline = data?.attempts.reduce((earliest, attempt) => {
    if (attempt.activityType !== kind || attempt.status !== 'active' || attempt.mode !== 'timed'
      || !attempt.deadline || attempt.bankVersion !== data.bankVersion || removedAttemptIds.has(attempt.id)
      || !fixtureDefinitions.some(definition => matchesRehearsal(attempt, definition))) return earliest;
    return Math.min(earliest, attempt.deadline);
  }, Infinity) ?? Infinity;
  useEffect(() => {
    if (busy || !Number.isFinite(nextDeadline)) return;
    const timer = window.setTimeout(() => { void refresh().catch(() => undefined); },
      Math.max(0, nextDeadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [busy, nextDeadline, refresh]);
  const enterStartedMock = (id: string, isCurrent: () => boolean) => {
    // The deadline already runs. Exam loads the attempt directly, so a slow
    // catalogue refresh must not delay access to the first question.
    if (isCurrent()) navigate(`/attempt/${id}`);
    void refresh().catch(() => undefined);
  };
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
      enterStartedMock(attempt.id, isCurrent);
    }
    catch (cause) { if (isCurrent()) setActionError(cause instanceof Error ? cause.message : 'The mock could not be started.'); }
    finally {
      if (operationRef.current === operation) {
        actionRef.current = '';
        if (mountedRef.current) setBusy('');
      }
    }
  };
  const activeFor = (definition: Definition) => definition.rehearsal ? data?.attempts.find((attempt) =>
    matchesRehearsal(attempt, definition) && attempt.status !== 'submitted' && !removedAttemptIds.has(attempt.id)) : undefined;
  const submissionsFor = (definition: Definition) => definition.available && definition.rehearsal === true && data ? data.attempts
    .filter((attempt) => matchesRehearsal(attempt, definition) && attempt.status === 'submitted')
    .sort((left, right) => submissionTime(right) - submissionTime(left)) : [];
  const completedFor = (definition: Definition) => submissionsFor(definition)[0];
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
      enterStartedMock(attempt.id, isCurrent);
    }
    catch (cause) {
      // A new route still needs the result of the clear even when the
      // replacement failed after this catalogue closed.
      if (removed || cause instanceof AttemptCompleted || cause instanceof AttemptMissing) {
        if (isCurrent() && !removed) setRemovedAttemptIds(current => new Set(current).add(attemptId));
        try { await refresh(); } catch { /* Keep the obsolete unfinished row hidden locally. */ }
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
  const selectFilter = (value: MockFilter) => {
    setFilter(value);
    setActionError('');
  };
  const moveFilter = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const last = mockFilters.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
      case 'ArrowRight': next = index === last ? 0 : index + 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    event.preventDefault();
    selectFilter(mockFilters[next]);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  const show = (definition: Definition) => {
    const active = activeFor(definition);
    const completed = completedFor(definition);
    return filter === 'all' || (filter === 'continue' && active && !isStale(active)) || (filter === 'attempted' && completed) || (filter === 'unattempted' && !active && !completed);
  };
  const localState = usePack();
  const hasLocal = kind === 'full' && connected(localState);
  const visibleDefinitions = definitions.filter(show).filter(d => !hasLocal || d.id !== 'catalog-full-1');
  const officialDefinitionIds = new Set(data?.definitions.filter((definition) => !definition.rehearsal).map((definition) => definition.id) ?? []);
  const completedSubtestCount = (value: Section) => Math.min(subtestReferences[value].length, new Set(data?.attempts
    .filter((attempt) => attempt.activityType === 'subtest' && attempt.section === value && attempt.status === 'submitted' && attempt.definitionId && officialDefinitionIds.has(attempt.definitionId))
    .map((attempt) => attempt.definitionId) ?? []).size);
  const changeSection = (value: Section) => {
    const target = String(mockSections.indexOf(value) + 1);
    if (sectionId !== target) navigate('/ucat/qbank/subtest-mocks/' + target, { replace: true });
  };
  const launchNextMock = () => {
    const definition = fixtureDefinitions[0];
    if (!definition) return;
    const active = activeFor(definition);
    // "Launch next" must never silently discard progress from an earlier bank.
    if (active && isStale(active)) setRestartCandidate(active.id);
    else if (active) navigate(`/attempt/${active.id}`);
    else void start(definition);
  };

  const title = kind === 'subtest' ? 'Subtest Mocks' : 'Full Mocks';
  if (sectionId && !requestedSection) return <Navigate replace to="/ucat/qbank/subtest-mocks" />;
  if (!data) return <Shell><div className={`page-card mocks-page ${kind}`}><h1>{title}</h1><BootstrapBoundary loading={loading} error={error} onRetry={() => { void refresh().catch(() => undefined); }} /></div></Shell>;

  const nextMock = fixtureDefinitions[0];
  // Only a saved rehearsal can be reviewed here. Never retarget an open
  // decision to another submission if the catalogue refreshes at expiry.
  const review = reviewId ? data.attempts.find(item =>
    item.id === reviewId && item.status === 'submitted' &&
    fixtureDefinitions.some(definition => matchesRehearsal(item, definition))) : undefined;
  const pendingDefinition = restartCandidate
    ? fixtureDefinitions.find(item => activeFor(item)?.id === restartCandidate) : undefined;
  const pendingAttempt = pendingDefinition && activeFor(pendingDefinition);
  const performance = <PerformancePanel
    section={kind === 'subtest' ? section : undefined}
    attempts={data.attempts.filter(attempt => attempt.status === 'submitted'
      && fixtureDefinitions.some(definition => matchesRehearsal(attempt, definition)))}
    nextMock={nextMock}
    firstMock={kind === 'subtest' && Boolean(nextMock) && !activeFor(nextMock) && !completedFor(nextMock)}
    busy={Boolean(busy)}
    launch={launchNextMock}
  />;

  return <Shell><div className={`page-card mocks-page ${kind}`}>
    <h1>{title}</h1>
    {error && <p className="error-text" role="alert">
      Mock attempts could not be refreshed.{' '}
      <button className="text-button" onClick={() => { void refresh().catch(() => undefined); }}>TRY AGAIN</button>
    </p>}
    {data?.pendingExpiry && <p role="alert" className="error-text">
      This browser could not save a mock that ran out of time. Free up storage, then{' '}
      <button className="text-button" onClick={() => { void refresh().catch(() => undefined); }}>try saving again</button>.
    </p>}
    {actionError && <p className="error-text" role="alert">{actionError}</p>}
    {kind === 'subtest' ? <div className="mocks-layout">
      <aside ref={sectionRail} className="mock-section-rail" aria-label="Subtest mock sections">{mockSections.map((value) => <button key={value} className={section === value ? 'selected' : ''} aria-pressed={section === value} onClick={() => changeSection(value)}><SectionIcon section={value} size={14} /><span>{sectionNames[value]}<small>{completedSubtestCount(value)}/{subtestReferences[value].length}</small></span></button>)}</aside>
      <div className="mock-main"><h2>{sectionNames[section]}</h2>{performance}</div>
    </div> : <>
      <Link className="how-link" to="/ucat/learn/using-the-practice-section/1"><Info size={14} aria-hidden="true" />How to use mocks</Link>
      {performance}
    </>}
    <div className={kind === 'subtest' ? 'mock-list offset' : 'mock-list'}>
      <div ref={filterRail} className="filter-tabs" role="tablist" aria-label="Mock filter">
        {mockFilters.map((value, index) => <button key={value} type="button" role="tab"
          id={`${filterPanelId}-${value}`} aria-controls={filterPanelId}
          aria-selected={filter === value} tabIndex={filter === value ? 0 : -1}
          className={filter === value ? 'selected' : ''}
          onClick={() => selectFilter(value)} onKeyDown={(event) => moveFilter(event, index)}>
          {value[0].toUpperCase() + value.slice(1)}
        </button>)}
      </div>
      <div role="tabpanel" id={filterPanelId} aria-labelledby={`${filterPanelId}-${filter}`} tabIndex={0}>
        {hasLocal && <LocalRow filter={filter} empty={!visibleDefinitions.length}/>}
        {visibleDefinitions.map((definition) => {
          const active = activeFor(definition);
          const submissions = submissionsFor(definition);
          const completed = submissions[0];
          const restartRequired = Boolean(active && isStale(active));
          const needsSetup = enabled && !hasLocal && definition.id === 'catalog-full-1';
          return <div className={`mock-row ${!definition.available ? 'disabled' : ''} ${definition.rehearsal ? 'rehearsal' : 'official'}`}
            id={definition.rehearsal ? 'mock-' + definition.id : undefined} tabIndex={definition.rehearsal ? -1 : undefined}
            key={definition.id}><div>
            <strong>{definition.label}</strong>
            <span className="mock-reference">Mock Ref. {definition.reference}
              {(definition.available || needsSetup) && <button type="button" className="mock-info" aria-label={'About '+definition.label} aria-haspopup="dialog"
                onClick={event=>{
                  instructionsTriggerRef.current=event.currentTarget;
                  setDetail(definition);
                  setInstructionsOpen(true);
                }}><Info size={14} aria-hidden="true"/></button>}
              {definition.rehearsal && <em className="rehearsal-badge">ISOLATED REHEARSAL</em>}</span>
            {submissions.length > 1 &&
              <PastAttempts attempts={submissions.slice(1)} busy={Boolean(busy)} onReview={setReviewId} />}
            {kind === 'full' && definition.available && definition.rehearsal === true &&
              <button type="button" className="rehearsal-guide" aria-haspopup="dialog" onClick={event => {
                instructionsTriggerRef.current = event.currentTarget;
                setDetail(undefined);
                setInstructionsOpen(true);
              }}>Rehearsal guide</button>}
          </div><div className="mock-actions">
            {needsSetup ? <Link className="button outline p1-setup" to={localPath} aria-label="Set up this device for Full Mock 1">SET UP</Link> : <>
            {completed && <><span className="score-label">{hasValidScore(completed.score, completed) ? `Raw score: ${completed.score.earned}/${completed.score.possible}` : 'Raw score unavailable'}</span>
              <button className="text-button green" disabled={Boolean(busy)} aria-haspopup="dialog"
                onClick={() => setReviewId(completed.id)}>REVIEW</button></>}
            {active ? restartRequired ? <><span className="stale-attempt-note" role="status">Question bank updated · restart required</span><button className="button outline" disabled={Boolean(busy)} onClick={() => setRestartCandidate(active.id)}>RESTART</button></> : <button className="button outline" disabled={Boolean(busy)} onClick={() => navigate(`/attempt/${active.id}`)}>CONTINUE</button> : definition.available ? <button className="button outline" disabled={Boolean(busy)} onClick={() => start(definition)}>{completed ? kind === 'full' ? 'RETAKE' : 'RETRY' : 'ATTEMPT'}</button> : <button type="button" className="button outline catalog-details" aria-haspopup="dialog"
              aria-label={'About '+definition.label} onClick={event=>{
                instructionsTriggerRef.current=event.currentTarget;
                setDetail(definition);
                setInstructionsOpen(true);
              }}><Info size={14} aria-hidden="true"/>DETAILS</button>}
            </>}
          </div></div>;
        })}
        {!hasLocal && !visibleDefinitions.length && <div className="mock-filter-empty" role="status">
          <span className="mock-search-icon" aria-hidden="true"><Search size={24} strokeWidth={1.5} /></span>
          <strong>No {kind === 'subtest' ? 'subtest' : 'exam'} mocks found</strong>
          <span className="mock-filter-hint">There are no items here yet. Try another tab or come back later.</span>
        </div>}
      </div>
    </div>
    {kind === 'full' && <VuePracticeTests />}
    {instructionsOpen && <RehearsalGuide close={closeInstructions} detail={detail}/>}
    {review && <ReviewAttempt key={review.id} attempt={review} close={() => setReviewId('')}
      latest={fixtureDefinitions.some(definition => completedFor(definition)?.id === review.id)} />}
    {pendingDefinition && pendingAttempt && isStale(pendingAttempt) &&
      <ClearAttemptDialog title="Restart with the updated question bank?"
        confirmLabel="CLEAR & RESTART" error="" busy={Boolean(busy)}
        onCancel={() => setRestartCandidate('')}
        onConfirm={() => {
          setRestartCandidate('');
          void restart(pendingDefinition, pendingAttempt.id);
        }}>
        This clears the unfinished {pendingDefinition.label} and starts a new attempt. Completed results are not affected.
      </ClearAttemptDialog>}
  </div></Shell>;
}

function PastAttempts({ attempts, busy, onReview }: {
  attempts: HistoryItem[];
  busy: boolean;
  onReview: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!expanded) return;
    // Wait for click rather than blur so collapsing the list cannot move
    // REVIEW or CONTINUE out from under a pointer that is still pressed.
    const outside = (event: MouseEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setExpanded(false);
    };
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, [expanded]);
  const dismiss = () => {
    setExpanded(false);
    // The native review dialog should return to a control that still exists.
    trigger.current?.focus();
  };
  return <div ref={container} className="mock-past-attempts"
    onKeyDown={event => {
      if (expanded && event.key === 'Escape') {
        event.preventDefault();
        dismiss();
      }
    }}>
    <button ref={trigger} type="button" disabled={busy} aria-expanded={expanded} aria-controls={listId}
      onClick={() => setExpanded(open => !open)}>
      Past attempts ({attempts.length}) <ChevronDown size={14} aria-hidden="true" />
    </button>
    <div id={listId} hidden={!expanded} role="group" aria-label="Previous submissions">
      {expanded && attempts.map((attempt, index) => {
        const time = submissionTime(attempt);
        return <button type="button" key={attempt.id} disabled={busy} aria-haspopup="dialog"
          onClick={() => { dismiss(); onReview(attempt.id); }}>
          Attempt {attempts.length - index} · {Number.isFinite(time)
            ? new Date(time).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })
            : 'Submission date unavailable'}
        </button>;
      })}
    </div>
  </div>;
}

function RehearsalGuide({ close,detail }: { close: () => void; detail?:Definition }) {
  const ref = useRef<HTMLDialogElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const root = document.documentElement;
    const previousRoot = root.style.overflow;
    const previousBody = document.body.style.overflow;
    // Use the browser's top layer so the sticky mobile header is inert too.
    dialog.showModal();
    root.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    dismiss.current?.focus();
    return () => {
      dialog.close();
      root.style.overflow = previousRoot;
      document.body.style.overflow = previousBody;
    };
  }, []);

  return <dialog ref={ref} className="modal mock-instructions" aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); close(); }}
    onPointerDown={event => { if (event.target === event.currentTarget) event.preventDefault(); }}
    onKeyDown={event => {
      if (event.key === 'Tab' && (!detail || detail.available)) { event.preventDefault(); dismiss.current?.focus(); }
    }}>
    <span className="rehearsal-badge">{detail ? 'Mock Ref. '+detail.reference : 'PHASE 1 REHEARSAL GUIDE'}</span>
    <h2 id={heading}>{detail?.label ?? 'How to use mocks'}</h2>
    {enabled && detail?.id === 'catalog-full-1' ? <>
      <p>Connect the reviewed set on this device. ATTEMPT then opens the first question and starts the timer.</p>
      <div className="modal-actions"><Link to={localPath}>Set up Full Mock 1</Link></div>
    </> : detail && !detail.available ? <>
      <p>There is no verified question set for this entry in the local catalogue. Opening these details does not use an attempt.</p>
      <p>For independent practice, choose a local rehearsal or use QBank Practice. Completed sets are available in History.</p>
      <div className="modal-actions"><Link to="/ucat/learn/using-the-practice-section/1">Study guide</Link>
        <Link to={detail.type==='full'?'/ucat/qbank/history/full-exam':'/ucat/qbank/history/subtest'}>View history</Link></div>
    </> : <>
      <p>Choose an available rehearsal and complete each section under timed conditions. You can resume an unfinished rehearsal from this page or History.</p>
      <p>Official catalogue entries remain unavailable without verified question sets. Local rehearsals use original practice questions.</p>
    </>}
    <div className="modal-actions"><button ref={dismiss} type="button" className="button primary" onClick={close}>GOT IT</button></div>
  </dialog>;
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
  const {hideRanks} = useProfile();
  const local = connected(usePack());
  const [selection, setMetric] = useState<(typeof metrics)[number]>(!section && local ? 'Raw Score' : 'Scaled Score');
  const metric = hideRanks ? 'Raw Score' : selection;
  const [scope, setScope] = useState<(typeof scopes)[number]>('Overall');
  const metricRail = useSelectionRail<HTMLDivElement>(metric);
  const scopeRail = useSelectionRail<HTMLDivElement>(scope, !section);
  const activeScope = section ?? scope;
  const label = activeScope === 'Overall' ? activeScope : sectionNames[activeScope];
  const chartLabel = `${label} ${metric} performance chart`;
  // An image's descendants are presentational in the accessibility tree.
  const emptyMessage = metric === 'Raw Score'
    ? `No completed ${label} rehearsal scores available.`
    : `${label} ${metric} data is unavailable in this isolated Phase 1 build.`;
  const privatePoints = useLocalPoints(!section && local && metric === 'Raw Score', activeScope);
  const points = metric !== 'Raw Score' ? [] : attempts.flatMap(attempt => {
    const submitted = submissionTime(attempt);
    if (!Number.isFinite(submitted) || !hasValidScore(attempt.score, attempt)) return [];
    const score = activeScope === 'Overall' ? attempt.score : attempt.score.bySection[activeScope];
    return score ? [{ id: attempt.id, submitted, earned: score.earned, possible: score.possible }] : [];
  }).concat(privatePoints).sort((a, b) => a.submitted - b.submitted);

  return <div className={`performance-panel ${section ? 'subtest' : 'full'}`}>
    <div className="performance-heading">
      <strong>Performance Over Time</strong>
      <div ref={metricRail} className="segmented" role="group" aria-label="Performance metric">
        {metrics.filter(value => !hideRanks || value === 'Raw Score').map(value => <button key={value} aria-pressed={metric === value} className={metric === value ? 'selected' : ''} onClick={() => setMetric(value)}>{value}</button>)}
      </div>
    </div>
    {!section && <div ref={scopeRail} className="performance-subtabs" role="group" aria-label="Performance section">
      {scopes.map(value => <button key={value} aria-pressed={scope === value} className={scope === value ? 'selected' : ''} onClick={() => setScope(value)}>{value === 'Overall' ? value : sectionNames[value]}</button>)}
    </div>}
    {firstMock && nextMock ? <div className="first-mock-panel">
      <span className="first-mock-icon" aria-hidden="true">
        <ChartNoAxesColumnIncreasing size={48} strokeWidth={1.6} />
      </span>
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
      </div> : <div className="chart-unavailable" role="img" aria-label={`${chartLabel}. ${emptyMessage}`}>
        <span>{emptyMessage}</span>
      </div>}
      <div className="launch-panel">
        <span className="launch-icon"><ArrowRight /></span>
        <strong>Ready for more?</strong>
        {!section && <LocalLaunch/>}
        {nextMock && (section || !local) ? <>
          <button className="button primary" disabled={busy} onClick={launch}>LAUNCH NEXT MOCK ({nextMock.reference.replace(/^#/, '')})</button>
          <span className="rehearsal-kicker">ISOLATED PHASE 1 REHEARSAL</span>
        </> : local && !section ? null : <span>No rehearsal is available for this selection.</span>}
      </div>
    </div>}
  </div>;
}
