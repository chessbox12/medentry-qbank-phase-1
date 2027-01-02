import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CircleHelp, List, Search, Trash2, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { ClearAttemptDialog } from '../components/ClearAttemptDialog';
import { HistoryRetry } from '../components/HistoryRetry';
import { mockSections, mockTotals } from '../mockCatalog';
import { EmptyState, SectionIcon, Shell, activityNames, sectionNames } from '../components/Shell';
import { useAppState } from '../context';
import { canPracticeAgain } from '../practiceContinuation';
import { hasValidScore } from '../scoreIntegrity';
import { AttemptCompleted, AttemptMissing, historyCategoryId, historySearch, sectionForHistory } from '../../server/history';
import type { ActivityType, Bootstrap, HistoryItem, Section } from '../types';
import { historyQuestions, type HistoryQuestion } from '../historyQuestions';
import { historySelection, rememberHistory } from '../historyReturn';
import { connected, usePack } from '../fullMock/pack';
import { PrivateRow as LocalRow } from '../fullMock/Mock.jsx';

function moveHistorySelection(event: KeyboardEvent<HTMLDivElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey
    || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a, button'));
  const index = controls.findIndex(control => control === event.target);
  if (index < 0) return;
  const last = controls.length - 1;
  let next: number;
  switch (event.key) {
    case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
    case 'ArrowRight': next = index === last ? 0 : index + 1; break;
    case 'Home': next = 0; break;
    case 'End': next = last; break;
    default: return;
  }
  event.preventDefault();
  // Reuse the real link or button so the selected activity, URL and rows agree.
  // Home on the first tab must not clear that tab's filters.
  if (next === index) return;
  controls[next].focus();
  controls[next].click();
}

function practiceCategoryLabels(data: Bootstrap | null, section: Section | '') {
  const labels = new Map<string, string>();
  if (!data || !section) return labels;
  const add = (label: string) => {
    if (!label) return;
    const id = historyCategoryId(section, label);
    if (!labels.has(id)) labels.set(id, label);
  };
  // Prefer current names for aliases, but keep retired categories selectable
  // while a submitted Practice snapshot for this subtest still uses them.
  data.categories[section]?.forEach(add);
  for (const attempt of data.attempts) {
    if (attempt.activityType === 'practice' && attempt.section === section && attempt.status === 'submitted') {
      attempt.historyCategories?.forEach(add);
    }
  }
  return labels;
}

function historyStartTime(attempt: HistoryItem) {
  return parseHistoryDate(attempt.createdAt)?.getTime()
    ?? parseHistoryDate(attempt.submittedAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
}

// A saved summary can outlive its definition. Only current, explicitly
// available rehearsals can be resumed or started again from History.
function canUseAttempt(data: Bootstrap | null, attempt: HistoryItem) {
  return attempt.activityType === 'practice' || Boolean(data?.definitions.some(definition =>
    definition.id === attempt.definitionId && definition.type === attempt.activityType
    && definition.rehearsal === true && definition.available === true
    && (definition.type === 'full' || definition.section === attempt.section)));
}

function MockSectionPicker({ data, selected, onSelect }: {
  data: Bootstrap; selected: Section; onSelect: (section: Section) => void;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const phone = window.matchMedia('(max-width: 768px)');
    const resized = () => {
      if (!phone.matches && drawer.current?.open) {
        drawer.current.close();
        rail.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
      }
    };
    phone.addEventListener('change', resized);
    return () => phone.removeEventListener('change', resized);
  }, []);

  const buttons = mockSections.map(value => {
    const ids = new Set(data.definitions.filter(d => d.type === 'subtest' && d.section === value
      && d.available && d.rehearsal).map(d => d.id));
    const completed = new Set(data.attempts.filter(a => a.activityType === 'subtest' && a.section === value
      && a.status === 'submitted' && a.definitionId && ids.has(a.definitionId)).map(a => a.definitionId));
    const progress = ids.size ? `${completed.size}/${ids.size} rehearsals` : `0/${mockTotals[value]}`;
    return <button type="button" key={value} aria-label={sectionNames[value]} aria-description={progress}
      aria-pressed={selected === value} onClick={() => {
        drawer.current?.close();
        onSelect(value);
      }}>
      <SectionIcon section={value} size={14} />
      <span>{sectionNames[value]}<small>{progress}</small></span>
    </button>;
  });

  return <>
    <nav ref={rail} className="history-section-picker" aria-label="Mock sections">{buttons}</nav>
    <button type="button" className="history-section-trigger" aria-label="Choose mock section"
      aria-haspopup="dialog" ref={trigger} onClick={() => {
        drawer.current?.showModal();
        drawer.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
      }}><List size={16} /></button>
    <dialog ref={drawer} aria-label="Mock sections" className="history-section-drawer"
      onClose={() => { if (trigger.current?.offsetWidth) trigger.current.focus({ preventScroll: true }); }}
      onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
      <div className="history-section-picker">{buttons}</div>
      <button type="button" className="history-section-trigger" aria-label="Close mock sections"
        onClick={() => drawer.current?.close()}><List size={16} /></button>
    </dialog>
  </>;
}

function MockHistoryEmpty({ section }: { section?: Section }) {
  // SJT is 5 in History filters and 4 in the mock catalogue.
  const url = section ? '/ucat/qbank/subtest-mocks/' + (mockSections.indexOf(section) + 1) : '/ucat/qbank/full-exam-mocks';
  return <div className="history-mock-empty">
    <span className="mock-search-icon" aria-hidden="true"><Search size={24} /></span>
    <p>You have not attempted any {section ? sectionNames[section] : 'full'} mocks as yet. Click <Link to={url}>here</Link> to attempt one.</p>
  </div>;
}

function ordinal(value: number) {
  const tens = value % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][value % 10] ?? 'th');
  return value + suffix;
}

export function History() {
  const local = connected(usePack());
  const { data, loading, error, refresh } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const path = location.pathname.replace(/\/+$/, '');
  const tab: ActivityType = path.endsWith('/subtest') ? 'subtest' : path.endsWith('/full-exam') ? 'full' : 'practice';
  const { section, categories, category, categoryId, attemptState } = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const section = sectionForHistory(params.get('subtest'));
    const requestedCategory = params.get('category') ?? '';
    const categories = practiceCategoryLabels(data, tab === 'practice' ? section : '');
    const category = categories.get(requestedCategory) ?? '';
    return { section, categories, category, categoryId: category ? requestedCategory : '', attemptState: params.get('attemptState') };
  }, [data, location.search, tab]);
  const status = attemptState === 'inprogress' ? 'active' : attemptState === 'complete' ? 'submitted' : 'all';
  const [origin] = useState(() => historySelection(location));
  const [tools, setTools] = useState(origin?.tools ?? false);
  const updateFilters = (nextSection: Section | '', nextCategory: string, nextStatus: string, keepTools = true) => {
    if (tab !== 'practice') setTools(keepTools);
    navigate({ pathname: location.pathname, search: historySearch(nextSection, nextCategory, nextStatus) }, { replace: true });
    setActionError('');
  };
  const [reviewStatus, setReviewStatus] = useState<'all' | 'reviewed' | 'not-reviewed'>(origin?.reviewStatus ?? 'all');
  const [view, setView] = useState<'attempts' | 'questions'>(origin?.view ?? 'attempts');
  const overview = tab !== 'practice' && !tools && status === 'all' && !(tab === 'full' && section);
  const selectedSection = section || 'VR';
  const [clearTarget, setClearTarget] = useState<{ id: string; restart: boolean }>();
  const pendingClear = clearTarget && data?.attempts.find(attempt => attempt.id === clearTarget.id
    && attempt.status !== 'submitted' && canUseAttempt(data, attempt)
    && (!clearTarget.restart || attempt.bankVersion !== data.bankVersion));
  const removeId = pendingClear?.id ?? '';
  const [from, setFrom] = useState(origin?.from ?? '');
  const [to, setTo] = useState(origin?.to ?? '');
  const [questionRows, setQuestionRows] = useState<HistoryQuestion[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(view === 'questions');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [questionReload, setQuestionReload] = useState(0);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removedAttemptIds, setRemovedAttemptIds] = useState<Set<string>>(() => new Set());
  const mountedRef = useRef(false);
  const actionRef = useRef('');
  const operationRef = useRef(0);
  const removeTriggerRef = useRef<HTMLElement | null>(null);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const filterDialog = useRef<HTMLDialogElement>(null);
  const filterPanel = useRef<HTMLElement>(null);
  const focusAfterResize = useRef(false);
  const filterScroll = useRef<number | null>(null);
  const restoreFilterScroll = () => {
    const top = filterScroll.current;
    filterScroll.current = null;
    if (top !== null && top !== window.scrollY) window.scrollTo({ top, behavior: 'instant' });
  };
  const [compactFilters, setCompactFilters] = useState(() => window.matchMedia('(width < 640px)').matches);
  useLayoutEffect(() => {
    if (!focusAfterResize.current) return;
    focusAfterResize.current = false;
    const target = compactFilters ? filterTrigger.current : filterPanel.current?.querySelector('select');
    target?.focus({ preventScroll: true });
    // Chrome can anchor the page to the old trigger as the sheet
    // becomes an inline panel. Restore after the desktop grid has mounted.
    restoreFilterScroll();
  }, [compactFilters]);
  useEffect(() => {
    const compact = window.matchMedia('(width < 640px)');
    const resized = () => {
      focusAfterResize.current = filterDialog.current?.open || filterPanel.current?.contains(document.activeElement)
        || document.activeElement === filterTrigger.current;
      filterDialog.current?.close();
      setCompactFilters(compact.matches);
    };
    compact.addEventListener('change', resized);
    return () => compact.removeEventListener('change', resized);
  }, []);
  // Include attempts hidden by the Complete filter. A quit mock can expire
  // while that list is empty. Only the adapter decides what happens next.
  const nextDeadline = data?.attempts.reduce((earliest, attempt) => {
    if (tab === 'practice' || attempt.activityType !== tab || attempt.status !== 'active'
      || attempt.mode !== 'timed' || !attempt.deadline || attempt.bankVersion !== data.bankVersion
      || removedAttemptIds.has(attempt.id) || !canUseAttempt(data, attempt)) return earliest;
    return Math.min(earliest, attempt.deadline);
  }, Infinity) ?? Infinity;
  useEffect(() => {
    if (busy || removeId || !Number.isFinite(nextDeadline)) return;
    const timer = window.setTimeout(() => { void refresh().catch(() => undefined); },
      Math.max(0, nextDeadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [busy, nextDeadline, refresh, removeId]);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      operationRef.current += 1;
      actionRef.current = '';
    };
  }, []);
  // A late retry may refresh the saved list, but it must not take the learner
  // away from the tab, filtered list or question view they opened meanwhile.
  useLayoutEffect(() => {
    operationRef.current += 1;
    actionRef.current = '';
    setBusy(false);
    setActionError('');
    setClearTarget(undefined);
  }, [location.key, tools, view, from, to]);
  const previousTab = useRef(tab);
  useLayoutEffect(() => {
    if (previousTab.current === tab) return;
    previousTab.current = tab;
    setTools(false);
    setView('attempts');
    setFrom('');
    setTo('');
    setReviewStatus('all');
  }, [tab]);
  const openRemove = (trigger: HTMLButtonElement, id: string, restart = false) => {
    removeTriggerRef.current = trigger;
    setActionError('');
    setClearTarget({ id, restart });
  };
  const closeRemove = () => {
    if (actionRef.current) return;
    setClearTarget(undefined);
    setActionError('');
    requestAnimationFrame(() => {
      if (removeTriggerRef.current?.isConnected && !removeTriggerRef.current.matches(':disabled')) removeTriggerRef.current.focus();
    });
  };
  const attempts = useMemo(() => (data?.attempts ?? []).filter((attempt) => {
    if (attempt.status !== 'submitted' && removedAttemptIds.has(attempt.id)) return false;
    const attemptDate = historyDateKey(attempt.status === 'submitted' ? attempt.submittedAt : attempt.updatedAt);
    const containsSection = !section || attempt.activityType === 'full' || attempt.section === section;
    const statusMatches = view === 'questions'
      ? attempt.status === 'submitted'
      : status === 'all' || (status === 'active' ? attempt.status !== 'submitted' : attempt.status === 'submitted');
    const dateMatches = (!from && !to) || Boolean(attemptDate && (!from || attemptDate >= from) && (!to || attemptDate <= to));
    const categoryMatches = !categoryId || (section && attempt.section === section
      && attempt.historyCategories?.some(label => historyCategoryId(section, label) === categoryId));
    return attempt.activityType === tab && containsSection && categoryMatches && statusMatches && dateMatches;
  }), [data, tab, section, categoryId, status, view, from, to, removedAttemptIds]);
  useLayoutEffect(() => {
    if (view !== 'questions') return;
    const controller = new AbortController();
    const { signal } = controller;
    setQuestionRows([]);
    setFailedAttempts(0);
    setQuestionsLoading(true);
    setActionError('');
    void historyQuestions(attempts, api, signal).then(({ rows, failed }) => {
      if (signal.aborted) return;
      setQuestionRows(rows);
      setFailedAttempts(failed);
      setQuestionsLoading(false);
    }).catch(() => {
      if (signal.aborted) return;
      setFailedAttempts(attempts.length);
      setQuestionsLoading(false);
    });
    return () => controller.abort();
  }, [attempts, view, questionReload]);
  const attemptNumbers = useMemo(() => {
    const counts = new Map<string, number>();
    const numbers = new Map<string, number>();
    [...(data?.attempts ?? [])]
      .filter((attempt) => attempt.activityType === tab && attempt.status === 'submitted')
      .sort((left, right) => historyStartTime(left) - historyStartTime(right))
      .forEach((attempt) => {
        const sequence = attempt.definitionId ?? attempt.section ?? 'unknown';
        const next = (counts.get(sequence) ?? 0) + 1;
        counts.set(sequence, next);
        numbers.set(attempt.id, next);
      });
    return numbers;
  }, [data, tab]);
  const questionHistory = useMemo(() => {
    return questionRows.filter(({ question, reviewed }) => (!section || question.section === section)
      && (!categoryId || historyCategoryId(question.section, question.category) === categoryId)
      && (reviewStatus === 'all' || (reviewStatus === 'reviewed' ? reviewed : !reviewed)))
      .map(row => ({ ...row, attemptNumber: attemptNumbers.get(row.attempt.id) ?? 1 }));
  }, [attemptNumbers, questionRows, reviewStatus, section, categoryId]);
  const remember = (element: HTMLElement, attemptId: string, index?: number) => {
    rememberHistory(location, { tab, tools, view, reviewStatus, from, to, attemptId, index,
      top: element.getBoundingClientRect().top });
  };
  const restore = useRef(origin);
  useLayoutEffect(() => {
    const target = restore.current;
    if (!target) return;
    if (!data || (view === 'questions' && questionsLoading)) {
      const cancel = () => { restore.current = undefined; };
      const listeners = new AbortController();
      for (const type of ['keydown', 'pointerdown', 'wheel', 'touchstart']) {
        window.addEventListener(type, cancel, { capture: true, passive: true, signal: listeners.signal });
      }
      return () => listeners.abort();
    }
    restore.current = undefined;
    if (tab !== target.tab || view !== target.view) return;
    const row = Array.from(document.querySelectorAll<HTMLElement>('.history-page [data-history-entry]'))
      .find(item => item.dataset.historyEntry === target.attemptId
        && item.dataset.questionIndex === target.index?.toString());
    if (!row) return; // It may have just left the Not Reviewed set.
    row.focus({ preventScroll: true });
    const rect = row.getBoundingClientRect();
    const top = Math.max(64, Math.min(target.top, window.innerHeight - rect.height - 12));
    window.scrollBy({ top: rect.top - top, behavior: 'instant' });
  }, [data, questionsLoading, tab, view]);
  const remove = async () => {
    const attemptId = removeId;
    if (!attemptId || actionRef.current) return;
    const operation = ++operationRef.current;
    const isCurrent = () => mountedRef.current && operationRef.current === operation;
    actionRef.current = `remove:${attemptId}`;
    setBusy(true); setActionError('');
    try {
      await api.remove(attemptId);
      if (!isCurrent()) { void refresh().catch(() => undefined); return; }
      setRemovedAttemptIds((current) => new Set(current).add(attemptId));
      setClearTarget(undefined);
      try { await refresh(); }
      catch { if (isCurrent()) setActionError('The attempt was cleared, but History could not be refreshed. Reload History to synchronise it.'); }
    }
    catch (cause) {
      if (cause instanceof AttemptCompleted || cause instanceof AttemptMissing) {
        if (isCurrent()) {
          setRemovedAttemptIds(current => new Set(current).add(attemptId));
          setClearTarget(undefined);
        }
        await refresh().catch(() => undefined);
      }
      if (isCurrent()) setActionError(cause instanceof Error ? cause.message : 'Attempt could not be cleared.');
    }
    finally {
      if (operationRef.current === operation) {
        actionRef.current = '';
        if (mountedRef.current) setBusy(false);
      }
    }
  };
  const retry = async (attempt: HistoryItem) => {
    const action = `retry:${attempt.id}`;
    if (actionRef.current || !canUseAttempt(data, attempt)) return;
    const operation = ++operationRef.current;
    const isCurrent = () => mountedRef.current && operationRef.current === operation;
    actionRef.current = action;
    setBusy(true); setActionError('');
    try {
      const nextAttempt = await api.retry(attempt.id);
      if (isCurrent()) navigate(`/attempt/${nextAttempt.id}`);
      void refresh().catch(() => undefined);
    }
    catch (cause) { if (isCurrent()) setActionError(cause instanceof Error ? cause.message : 'Incorrect questions could not be retried.'); }
    finally {
      if (operationRef.current === operation) {
        actionRef.current = '';
        if (mountedRef.current) setBusy(false);
      }
    }
  };
  const restart = async (attempt: HistoryItem) => {
    const action = `restart:${attempt.id}`;
    if (actionRef.current || !canUseAttempt(data, attempt)) return;
    const operation = ++operationRef.current;
    const isCurrent = () => mountedRef.current && operationRef.current === operation;
    actionRef.current = action;
    setBusy(true); setActionError('');
    let removed = false;
    try {
      await api.remove(attempt.id);
      removed = true;
      if (!isCurrent()) { void refresh().catch(() => undefined); return; }
      setRemovedAttemptIds((current) => new Set(current).add(attempt.id));
      setClearTarget(undefined);
      if (attempt.activityType === 'practice') {
        try { await refresh(); } catch { /* Practice setup can still be reopened safely. */ }
        if (isCurrent()) navigate('/ucat/qbank/practice/subtest');
      } else if (attempt.definitionId) {
        const nextAttempt = await api.start({ activityType: attempt.activityType, definitionId: attempt.definitionId });
        if (isCurrent()) navigate(`/attempt/${nextAttempt.id}`);
        void refresh().catch(() => undefined);
      }
    }
    catch (cause) {
      // Keep other screens in sync with a completed clear or submission.
      // Only the originating view owns the dialog and its error message.
      if (removed || cause instanceof AttemptCompleted || cause instanceof AttemptMissing) {
        if (isCurrent()) {
          if (!removed) setRemovedAttemptIds(current => new Set(current).add(attempt.id));
          setClearTarget(undefined);
        }
        await refresh().catch(() => undefined);
      }
      if (isCurrent()) setActionError(cause instanceof Error ? cause.message : 'The outdated attempt could not be restarted.');
    }
    finally {
      if (operationRef.current === operation) {
        actionRef.current = '';
        if (mountedRef.current) setBusy(false);
      }
    }
  };
  const cancelPendingAction = () => {
    operationRef.current += 1;
    actionRef.current = '';
    setBusy(false);
  };
  const prepareTabChange = () => {
    cancelPendingAction();
    setTools(false);
    setView('attempts');
    setFrom('');
    setTo('');
    setReviewStatus('all');
    setActionError('');
    setClearTarget(undefined);
  };
  const changeView = (value: 'attempts' | 'questions') => {
    if (value !== view) cancelPendingAction();
    setView(value);
    setActionError('');
    setClearTarget(undefined);
  };

  const historyRoutes: Record<ActivityType, string> = {
    practice: '/ucat/qbank/history',
    subtest: '/ucat/qbank/history/subtest',
    full: '/ucat/qbank/history/full-exam',
  };

  if (!data) return <Shell><div className="page-card history-page"><h1>History</h1><HistoryBootstrapBoundary loading={loading} error={error} onRetry={() => { void refresh().catch(() => undefined); }} /></div></Shell>;

  const filters = <aside className="history-filter" ref={filterPanel}><h3>Filter</h3><label>Subtest<select value={section} onChange={(event) => { updateFilters(event.target.value as Section | '', '', status); }}><option value="">Select</option>{(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <option key={value} value={value}>{sectionNames[value]}</option>)}</select></label>
      {categories.size > 0 && <label>Category<select value={category} onChange={(event) => updateFilters(section, event.target.value, status)}>
        <option value="">Select</option>
        {Array.from(categories, ([id, label]) => <option key={id} value={label}>{label}</option>)}
      </select></label>}
      <hr />{view === 'questions' ? <fieldset><legend>Review Status</legend>{[['all','All'],['reviewed','Reviewed'],['not-reviewed','Not Reviewed']].map(([value,label]) => <label className="radio-row" key={value}><input type="radio" name="review-status" checked={reviewStatus === value} onChange={() => { setReviewStatus(value as typeof reviewStatus); setActionError(''); }} />{label}</label>)}</fieldset> : <fieldset><legend>Attempt State</legend>{[['all','All'],['active','In Progress'],['submitted','Complete']].map(([value,label]) => <label className="radio-row" key={value}><input type="radio" name="status" checked={status === value} onChange={() => { updateFilters(section, category, value); }} />{label}</label>)}</fieldset>}<hr /><div className="history-date-range"><span>Date Range</span><label>From<input aria-label="From date" type="date" value={from} onChange={(event) => { const value = event.target.value; setFrom(value); if (!value || (to && to < value)) setTo(''); setActionError(''); }} /></label><label>To<input aria-label="To date" type="date" value={to} min={from || undefined} disabled={!from} onChange={(event) => { setTo(event.target.value); setActionError(''); }} /></label></div><button className="text-button" onClick={() => { updateFilters('', '', 'all'); setReviewStatus('all'); setFrom(''); setTo(''); setActionError(''); }}>CLEAR</button></aside>;

  const visibleAttempts = overview && tab === 'subtest' ? attempts.filter(a => a.section === selectedSection) : attempts;
  const rows = view === 'attempts' && visibleAttempts.length ? <div className="history-list">{
    visibleAttempts.map((attempt) => {
      const count = Object.values(attempt.questionIds).flat().length;
      const displaySection = attempt.section ?? 'VR';
      const available = canUseAttempt(data, attempt);
      const restartRequired = available && attempt.status !== 'submitted' && attempt.bankVersion !== data.bankVersion;
      const score = attempt.score;
      const validScore = hasValidScore(score, attempt);
      const retryCandidate = attempt.activityType === 'practice' && attempt.status === 'submitted'
        && validScore && score.incorrect + score.partial + score.unanswered > 0;
      const retryUnavailable = retryCandidate && !canPracticeAgain(attempt, error ? null : data);
      const canRetry = retryCandidate && !retryUnavailable;
      const mock = attempt.activityType !== 'practice';
      const definition = mock && available && data.definitions.find(d => d.id === attempt.definitionId);
      const submitted = attempt.status === 'submitted';
      const date = attempt.submittedAt ? formatHistoryTimestamp(attempt.submittedAt) : 'Submission date unavailable';
      return <article className={mock ? 'history-row history-mock-row' : 'history-row'} key={attempt.id}>
        {!mock && <span className="section-bubble pink"><SectionIcon section={displaySection} size={22} /></span>}
        <div className="history-copy">
          {mock ? <>
            <div className="history-mock-heading"><h4>{attempt.label}</h4>
              {definition && <span title="Mock reference"><span className="history-ref-label">Mock Ref. </span>{definition.reference}</span>}
            </div>
            <span>{submitted ? `${ordinal(attemptNumbers.get(attempt.id) ?? 1)} attempt / ${date}` : `${count} Questions`}</span>
          </> : <>
            <strong>{attempt.label}</strong>
            <span>{count} Questions{attempt.submittedAt || submitted ? ` / ${date}` : ''}</span>
          </>}
          {restartRequired && <span className="stale-attempt-note" role="status">Question bank updated · restart required</span>}
          {!available && attempt.status !== 'submitted' && <span className="stale-attempt-note" role="status">This mock is unavailable.</span>}
          {retryUnavailable && <span className="stale-attempt-note" role="status">Retry is unavailable for this saved attempt.</span>}
        </div>
        <div className="history-actions">
          {attempt.status === 'submitted' ? <>
            <span className="history-score" title={validScore ? 'Raw score' : undefined}>{validScore ? `${score.earned}/${score.possible}` : 'Score unavailable'}</span>
            {mock && available && <HistoryRetry attempt={attempt} busy={busy}
              onRetry={attempt.activityType === 'subtest' ? () => retry(attempt) : undefined} />}
            <button className="text-button green" data-history-entry={attempt.id} disabled={busy} onClick={event => {
              remember(event.currentTarget, attempt.id);
              navigate(`/results/${attempt.id}`, { state: { historyKey: location.key } });
            }}>REVIEW</button>
            {canRetry && <button className="text-button" disabled={busy} onClick={() => retry(attempt)}>RETRY</button>}
          </> : available && <>
            {restartRequired
              ? <button className="text-button" disabled={busy} aria-haspopup="dialog"
                onClick={event => openRemove(event.currentTarget, attempt.id, true)}>CLEAR &amp; RESTART</button>
              : <button className="text-button" disabled={busy} onClick={() => navigate(`/attempt/${attempt.id}`)}>CONTINUE</button>}
            <button className="icon-button" disabled={busy} aria-label={`Delete ${attempt.label}`} onClick={(event) => openRemove(event.currentTarget, attempt.id)}><Trash2 size={16} /></button>
          </>}
        </div>
      </article>;
    })
  }</div> : null;

  return <Shell><div className="page-card history-page"><h1>History</h1>{!removeId && actionError && <p className="error-text" role="alert">{actionError}</p>}
    {error && tab !== 'practice' && <p className="error-text" role="alert">
      Mock history could not be refreshed.{' '}
      <button className="text-button" onClick={() => { void refresh().catch(() => undefined); }}>TRY AGAIN</button>
    </p>}
    {data.pendingExpiry && <p role="alert" className="error-text">
      This browser could not save a mock that ran out of time. You can still review your results.
      {' '}Free up storage, then <button className="text-button" onClick={() => { void refresh().catch(() => undefined); }}>try saving again</button>.
    </p>}
    {!!data.unreadableAttempts && <p role="status" className="error-text">
      {data.unreadableAttempts === 1 ? 'One saved entry could' : data.unreadableAttempts + ' saved entries could'} not be read.
      {' '}The original entries are still stored in this browser.
    </p>}
    {view === 'questions' && failedAttempts > 0 && <div role="alert" className="error-text">
      Could not load questions from {failedAttempts} {failedAttempts === 1 ? 'attempt' : 'attempts'}.{' '}
      <button className="text-button" onClick={() => setQuestionReload((value) => value + 1)}>TRY AGAIN</button>
    </div>}
    <div className="history-tabs" role="tablist" aria-label="History activity type" onKeyDown={moveHistorySelection}>
      {(['practice', 'subtest', 'full'] as ActivityType[]).map(value =>
        <Link role="tab" key={value} tabIndex={tab === value ? 0 : -1} aria-selected={tab === value}
          aria-current={tab === value ? 'page' : undefined} className={tab === value ? 'selected' : ''}
          onClick={prepareTabChange} to={historyRoutes[value]}>{activityNames[value]}</Link>)}
    </div>
    {overview ? <div className={tab === 'subtest' ? 'history-mock-grid' : 'history-mock-full'}>
      {tab === 'subtest' && <MockSectionPicker data={data} selected={selectedSection} onSelect={value => {
        if (selectedSection !== value) {
          cancelPendingAction();
          updateFilters(value, '', 'all', false);
        }
      }} />}
      <section className="history-mock-list">
        <h3>{tab === 'subtest' ? sectionNames[selectedSection] : 'Full Mocks'}</h3>
        {tab === 'full' && local ? <><LocalRow history empty={rows ? null : <MockHistoryEmpty/>}/>{rows}</>
          : rows ?? <MockHistoryEmpty section={tab === 'subtest' ? selectedSection : undefined} />}
      </section>
    </div> : <div className="history-layout"><section className="history-main">
      <div className="history-title"><h2>QBank History</h2>
        <div className="segmented" role="group" aria-label="History view" onKeyDown={moveHistorySelection}>
          {(['attempts', 'questions'] as const).map(value =>
            <button type="button" key={value} tabIndex={view === value ? 0 : -1} aria-pressed={view === value}
              className={view === value ? 'selected' : ''} onClick={() => changeView(value)}>{value.toUpperCase()}</button>)}
        </div>
      </div>
      {compactFilters && <button type="button" className="button outline history-filter-trigger"
        aria-haspopup="dialog" ref={filterTrigger} onClick={() => {
          filterScroll.current = window.scrollY;
          filterDialog.current?.showModal();
          filterPanel.current?.querySelector('select')?.focus({ preventScroll: true });
        }}>FILTER</button>}
      {view === 'questions' ? questionsLoading ? <div className="history-loading">Loading question history…</div>
        : questionHistory.length ? <div className="question-history-list">
          {questionHistory.map(({ attempt, question, index, attemptNumber }) =>
            <Link className="question-history-row" to={`/review/${attempt.id}/${index + 1}`}
              data-history-entry={attempt.id} data-question-index={index} state={{ historyKey: location.key }}
              onClick={event => {
                if (!event.button && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                  remember(event.currentTarget, attempt.id, index);
                }
              }}
              aria-label={`Review ${sectionNames[question.section]} question ${index + 1} from attempt ${attemptNumber}`}
              key={`${attempt.id}-${question.id}`}>
              <span className="question-history-icon" aria-hidden="true"><CircleHelp size={16} /></span>
              <span className="question-history-copy">
                <span className="question-history-heading"><strong>{sectionNames[question.section]}</strong><span className="attempt-pill">Attempt: {attemptNumber}</span></span>
                <span className="question-history-meta">{sectionNames[question.section]} / {question.category} / {formatHistoryDate(attempt.submittedAt)}</span>
              </span>
            </Link>)}
        </div> : failedAttempts ? null : <EmptyState title="No question history" detail="No completed questions match the selected filters." />
        : rows ?? <EmptyState title="No matching attempts" detail="No attempts match the selected filters." />}
    </section>
    {compactFilters ? <dialog aria-label="Filter" className="history-filter-sheet" ref={filterDialog}
      onClose={() => {
        if (focusAfterResize.current) return;
        filterTrigger.current?.focus({ preventScroll: true });
        restoreFilterScroll();
      }}
      onClick={event => { if (event.target === event.currentTarget) filterDialog.current?.close(); }}>
      <button type="button" className="icon-button" aria-label="Close filters" onClick={() => filterDialog.current?.close()}>
        <X size={18} />
      </button>
      {filters}
    </dialog> : filters}
    </div>}
    {tab !== 'practice' && <button type="button" className="history-mock-tools" onClick={() => {
      cancelPendingAction();
      changeView('attempts');
      setTools(overview);
      if (!overview) {
        setFrom('');
        setTo('');
        setReviewStatus('all');
        updateFilters(tab === 'subtest' ? section : '', '', 'all', false);
      }
    }}>{overview ? 'Filters and questions' : 'Back to mock list'}</button>}
    {pendingClear && <ClearAttemptDialog
      title={clearTarget?.restart ? 'Restart with the updated question bank?' : 'Clear this unfinished attempt?'}
      confirmLabel={clearTarget?.restart ? 'CLEAR & RESTART' : 'CLEAR'}
      onCancel={closeRemove} onConfirm={clearTarget?.restart ? () => restart(pendingClear) : remove}
      busy={busy} error={actionError}>
      {clearTarget?.restart && <>This clears the unfinished {pendingClear.label} and {pendingClear.activityType === 'practice'
        ? 'returns to Practice setup' : 'starts a new attempt'}. </>}
      Its local answers, flags and timer state will be removed. Completed results remain immutable.
    </ClearAttemptDialog>}
  </div></Shell>;
}

function formatHistoryDate(value: string | null) {
  const parts = historyDateParts(value);
  if (!parts) return 'Submission date unavailable';
  return `${parts.day} ${parts.month}, ${parts.year}`;
}

function formatHistoryTimestamp(value: string) {
  const parts = historyDateParts(value, true);
  if (!parts) return 'Submission date unavailable';
  return `${parts.day} ${parts.month}, ${parts.year}, ${parts.hour}:${parts.minute}`;
}

function historyDateKey(value: string | null | undefined) {
  const date = parseHistoryDate(value);
  if (!date) return '';
  // The two date inputs refer to the local day shown on the row. The ISO
  // prefix is the storage day and can differ around midnight and DST.
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseHistoryDate(value: string | null | undefined) {
  if (typeof value !== 'string') return null;
  // Validate the recorded day before applying its time zone. JavaScript rolls
  // 29 February of a non-leap year into March, creating false filter matches.
  const day = value.match(/^\d{4}-\d{2}-\d{2}(?=$|[T ])/i)?.[0];
  if (!day) return null;
  const calendar = new Date(day);
  if (!Number.isFinite(calendar.getTime()) || !calendar.toISOString().startsWith(day)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function historyDateParts(value: string | null, includeTime = false) {
  const date = parseHistoryDate(value);
  if (!date) return null;
  const parts = new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const } : {}),
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((candidate) => candidate.type === type)?.value ?? '';
  return { day: part('day'), month: part('month'), year: part('year'), hour: part('hour'), minute: part('minute') };
}

function HistoryBootstrapBoundary({ loading, error, onRetry }: { loading: boolean; error: string; onRetry: () => void }) {
  if (error) return <div className="history-bootstrap-state" role="alert"><strong>QBank history could not be loaded.</strong><span>{error}</span><button className="button primary" aria-disabled={loading} aria-busy={loading} onClick={() => { if (!loading) onRetry(); }}>{loading ? 'TRYING…' : 'TRY AGAIN'}</button></div>;
  return <div className="history-bootstrap-state" role="status">Loading QBank history…</div>;
}
