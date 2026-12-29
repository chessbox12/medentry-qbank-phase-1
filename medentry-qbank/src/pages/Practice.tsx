import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AlertTriangle, ChevronLeft, Info, Play } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAppState } from '../context';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import type { ResponseValue, ReviewQuestion, Section } from '../types';

type Step = 'subtest' | 'category' | 'time';
const practiceRoot = '/ucat/qbank/practice';
const timedChoices: Record<Section, { questions: number; durationSeconds: number }[]> = {
  VR: Array.from({ length: 11 }, (_, index) => {
    const questions = (index + 1) * 4;
    return { questions, durationSeconds: questions * 30 };
  }),
  DM: Array.from({ length: 7 }, (_, index) => {
    const questions = (index + 1) * 5;
    return { questions, durationSeconds: Math.round((questions * 2220) / 35) };
  }),
  QR: Array.from({ length: 9 }, (_, index) => {
    const questions = (index + 1) * 4;
    return { questions, durationSeconds: Math.round((questions * 1560) / 36) };
  }),
  SJT: Array.from({ length: 7 }, (_, index) => {
    const questions = (index + 1) * 5;
    return { questions, durationSeconds: Math.round((questions * 791) / 35) };
  }),
};
const questionsPerUnit: Record<Section, number> = { VR: 4, DM: 5, QR: 4, SJT: 5 };
function storedSection(): Section | null {
  const value = sessionStorage.getItem('practice-section');
  return value === 'VR' || value === 'DM' || value === 'QR' || value === 'SJT' ? value : null;
}

function storedCategories(): string[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem('practice-categories') ?? '[]');
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((category): category is string => typeof category === 'string'))];
  } catch {
    return [];
  }
}

function storedCategoryScope(): 'all' | 'specific' {
  return sessionStorage.getItem('practice-category-scope') === 'all' ? 'all' : 'specific';
}

function durationLabel(durationSeconds: number) {
  const minutes = Math.floor(durationSeconds / 60);
  const seconds = durationSeconds % 60;
  return `${minutes} ${minutes === 1 ? 'min' : 'mins'}, ${seconds} seconds`;
}

export function Practice() {
  const { data, loading, error, refresh } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const routeStep = location.pathname.split('/').at(-1);
  const step: Step = routeStep === 'category' || routeStep === 'time' ? routeStep : 'subtest';
  const [section, setSection] = useState<Section | null>(storedSection);
  const activeSection: Section = section ?? 'VR';
  const [selectedCategories, setSelectedCategories] = useState<string[]>(storedCategories);
  const [categoryScope, setCategoryScope] = useState<'all' | 'specific'>(storedCategoryScope);
  const [mode, setMode] = useState<'timed' | 'untimed'>('timed');
  const [count, setCount] = useState(() => timedChoices[activeSection][0].questions);
  const [unitsInput, setUnitsInput] = useState('1');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'all' | 'stale' | null>(null);
  const [retryIncorrect, setRetryIncorrect] = useState(false);
  const [actionError, setActionError] = useState('');
  const [removedAttemptIds, setRemovedAttemptIds] = useState<Set<string>>(() => new Set());
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const clearCancelRef = useRef<HTMLButtonElement>(null);
  const timedTabRef = useRef<HTMLButtonElement>(null);
  const untimedTabRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(busy);
  const mountedRef = useRef(false);
  const startOperationRef = useRef(0);
  const startPendingRef = useRef(false);
  const clearOperationRef = useRef(0);
  const clearPendingRef = useRef(false);
  const incomplete = useMemo(() => data?.attempts.filter((attempt) => attempt.activityType === 'practice' && attempt.status !== 'submitted' && !removedAttemptIds.has(attempt.id)) ?? [], [data, removedAttemptIds]);
  const staleIncomplete = useMemo(() => incomplete.filter((attempt) => data && attempt.bankVersion !== data.bankVersion), [data, incomplete]);
  const resumableIncomplete = useMemo(() => incomplete.filter((attempt) => !data || attempt.bankVersion === data.bankVersion), [data, incomplete]);
  const progressBySection = useMemo(() => Object.fromEntries((['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => {
    if (!data) return [value, 0];
    const completed = new Set(data.attempts
      .filter((attempt) => attempt.activityType === 'practice' && attempt.status === 'submitted')
      .flatMap((attempt) => attempt.questionIds[value] ?? []));
    const available = data.fixtureCounts[value];
    return [value, available > 0 ? Math.min(100, Math.round((completed.size / available) * 100)) : 0];
  })) as Record<Section, number>, [data]);
  const activeCategories = data?.categories[activeSection] ?? [];
  const categoriesAreValid = activeCategories.length > 0 && (categoryScope === 'all'
    ? selectedCategories.length === activeCategories.length && activeCategories.every((category) => selectedCategories.includes(category))
    : selectedCategories.length === 1 && activeCategories.includes(selectedCategories[0]));
  const fixtureCount = data?.fixtureCounts[activeSection] ?? questionsPerUnit[activeSection];
  const selectionContract = data?.practiceSelection?.[activeSection];
  const scopedSelection = categoryScope === 'all'
    ? selectionContract?.all
    : selectedCategories.length === 1 ? selectionContract?.categories[selectedCategories[0]] : undefined;
  const supportedQuestionCounts = scopedSelection?.counts;
  const eligibleQuestionCount = categoryScope === 'all'
    ? fixtureCount
    : selectedCategories.reduce((total, category) => total + (data?.categoryCounts?.[activeSection]?.[category] ?? 0), 0);
  const supportsQuestionCount = (questions: number) => questions > 0 && (supportedQuestionCounts
    ? supportedQuestionCounts.includes(questions)
    : questions <= eligibleQuestionCount);
  const timedCountIsValid = timedChoices[activeSection].some((choice) => choice.questions === count)
    && supportsQuestionCount(count);

  useEffect(() => {
    if (step === 'subtest') return;
    if (!section) {
      navigate(`${practiceRoot}/subtest`, { replace: true });
      return;
    }
    if (step === 'time' && data && !categoriesAreValid) navigate(`${practiceRoot}/category`, { replace: true });
  }, [categoriesAreValid, data, navigate, section, step]);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startOperationRef.current += 1;
      startPendingRef.current = false;
      clearOperationRef.current += 1;
      clearPendingRef.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    startOperationRef.current += 1;
    clearOperationRef.current += 1;
    if (startPendingRef.current || clearPendingRef.current) {
      startPendingRef.current = false;
      clearPendingRef.current = false;
      setBusy(false);
    }
  }, [location.pathname]);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => {
    if (!dialog) return;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : clearTriggerRef.current;
    const frame = window.requestAnimationFrame(() => clearCancelRef.current?.focus());
    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) { event.preventDefault(); setDialog(null); return; }
      if (event.key !== 'Tab') return;
      const modal = document.querySelector<HTMLElement>('.practice-clear-dialog');
      const focusable = modal ? Array.from(modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')) : [];
      if (!focusable.length) {
        if (modal) { event.preventDefault(); modal.focus(); }
        return;
      }
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', handleKeys);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', handleKeys);
      if (returnFocus?.isConnected && !returnFocus.matches(':disabled')) returnFocus.focus();
    };
  }, [dialog]);

  const editConfiguration = () => {
    setActionError('');
  };

  const chooseSection = (value: Section) => {
    editConfiguration();
    setSection(value);
    setSelectedCategories([]);
    setCategoryScope('specific');
    setMode('timed');
    setUnitsInput('1');
    setCount(timedChoices[value][0].questions);
    sessionStorage.setItem('practice-section', value);
    sessionStorage.removeItem('practice-categories');
    sessionStorage.removeItem('practice-category-scope');
    navigate(`${practiceRoot}/category`);
  };
  const chooseCategories = (values: string[], scope: 'all' | 'specific') => {
    editConfiguration();
    setSelectedCategories(values);
    setCategoryScope(scope);
    sessionStorage.setItem('practice-categories', JSON.stringify(values));
    sessionStorage.setItem('practice-category-scope', scope);
    navigate(`${practiceRoot}/time`);
  };
  const start = async () => {
    if (startPendingRef.current || clearPendingRef.current) return;
    if (mode === 'timed' && !timedCountIsValid) return;
    if (mode === 'untimed' && !unitsAreValid) {
      setActionError(unitsValidation || 'Choose a valid number of units.');
      return;
    }
    const operation = ++startOperationRef.current;
    startPendingRef.current = true;
    const isCurrent = () => mountedRef.current && startOperationRef.current === operation;
    if (!section) setSection(activeSection);
    setBusy(true);
    setActionError('');
    try {
      let retryQuestionIds: string[] | undefined;
      if (retryIncorrect) {
        const completed = data?.attempts.filter((attempt) => attempt.activityType === 'practice' && attempt.section === activeSection && attempt.status === 'submitted') ?? [];
        const attempts = await Promise.all(completed.map((attempt) => api.attempt(attempt.id)));
        if (!isCurrent()) return;
        retryQuestionIds = Array.from(new Set(attempts.flatMap((attempt) => (attempt.review ?? []).filter((question) => !isCorrect(question, attempt.responses[question.id])).map((question) => question.id))));
        if (!retryQuestionIds.length) throw new Error(`There are no incorrect ${sectionNames[activeSection]} questions to retry.`);
      }
      const attempt = await api.start({ activityType: 'practice', section: activeSection, categories: selectedCategories, questionCount: count, mode, retryQuestionIds });
      if (!isCurrent()) { void refresh().catch(() => undefined); return; }
      try { await refresh(); } catch { /* The destination loads the created attempt directly. */ }
      if (isCurrent()) navigate(`/attempt/${attempt.id}`);
    } catch (cause) {
      if (isCurrent()) setActionError(cause instanceof Error ? cause.message : 'Practice could not be started.');
    } finally {
      if (startOperationRef.current === operation) {
        startPendingRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    }
  };
  const clear = async () => {
    if (clearPendingRef.current || startPendingRef.current) return;
    const restartRequired = dialog === 'stale';
    const targets = restartRequired ? staleIncomplete : incomplete;
    const operation = ++clearOperationRef.current;
    clearPendingRef.current = true;
    const isCurrent = () => mountedRef.current && clearOperationRef.current === operation;
    setBusy(true); setActionError('');
    try {
      const results = await Promise.allSettled(targets.map((attempt) => api.remove(attempt.id)));
      const removedIds = results.flatMap((result, index) => result.status === 'fulfilled' ? [targets[index].id] : []);
      const removed = removedIds.length;
      const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (!isCurrent()) {
        if (removed > 0) void refresh().catch(() => undefined);
        return;
      }
      if (removed > 0) setRemovedAttemptIds((current) => new Set([...current, ...removedIds]));
      let refreshFailure: unknown;
      if (removed > 0) {
        try { await refresh(); } catch (cause) { refreshFailure = cause; }
      }
      if (!isCurrent()) return;
      if (failures.length > 0) {
        const cause = failures[0].reason;
        const message = cause instanceof Error ? cause.message : 'Some unfinished attempts could not be cleared.';
        const refreshMessage = refreshFailure ? ' The cleared attempts are hidden locally because QBank refresh also failed.' : '';
        setActionError(removed > 0 ? `${message} ${removed} ${removed === 1 ? 'attempt was' : 'attempts were'} cleared; retry to clear the remaining ${failures.length}.${refreshMessage}` : message);
        return;
      }
      setDialog(null);
      if (refreshFailure) setActionError(refreshFailure instanceof Error ? `Attempts were cleared, but QBank could not refresh: ${refreshFailure.message}` : 'Attempts were cleared, but QBank could not refresh.');
      if (restartRequired) navigate(`${practiceRoot}/subtest`);
    }
    catch (cause) { if (isCurrent()) setActionError(cause instanceof Error ? cause.message : 'Unfinished attempts could not be cleared.'); }
    finally {
      if (clearOperationRef.current === operation) {
        clearPendingRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    }
  };
  const availableQuestionCount = categoriesAreValid
    ? (supportedQuestionCounts?.at(-1) ?? eligibleQuestionCount)
    : fixtureCount;
  const unitQuestionCounts = scopedSelection?.unitQuestionCounts;
  const unitSize = Math.max(1, Math.min(questionsPerUnit[activeSection], availableQuestionCount));
  const maxUnits = unitQuestionCounts?.length ?? Math.floor(availableQuestionCount / unitSize);
  const parsedUnits = Number(unitsInput);
  const unitsAreWhole = /^\d+$/.test(unitsInput) && Number.isInteger(parsedUnits);
  const unitsAreValid = unitsAreWhole && parsedUnits >= 1 && parsedUnits <= maxUnits;
  const unitsValidation = !maxUnits
    ? 'No practice units are available for this selection.'
    : unitsInput === ''
      ? 'Enter the number of units.'
      : !unitsAreWhole
        ? 'Number of units must be a whole number.'
        : parsedUnits < 1
          ? 'Number of units must be at least 1.'
          : parsedUnits > maxUnits
            ? `Max questions limit is ${unitQuestionCounts?.at(-1) ?? maxUnits * unitSize}.`
            : '';
  const questionsForUnits = (units: number) => unitQuestionCounts?.[units - 1] ?? units * unitSize;
  const supportedCountKey = supportedQuestionCounts?.join(',') ?? `range:${eligibleQuestionCount}`;
  const unitCountKey = unitQuestionCounts?.join(',') ?? `fixed:${unitSize}:${maxUnits}`;
  useEffect(() => {
    if (step !== 'time' || !data) return;
    if (mode === 'timed') {
      if (!timedCountIsValid) {
        setCount(timedChoices[activeSection].find((choice) => supportedQuestionCounts
          ? supportedQuestionCounts.includes(choice.questions)
          : choice.questions <= eligibleQuestionCount)?.questions ?? 0);
      }
      return;
    }
    if (unitsAreValid) setCount(unitQuestionCounts?.[parsedUnits - 1] ?? parsedUnits * unitSize);
  }, [activeSection, data, eligibleQuestionCount, mode, parsedUnits, step, supportedCountKey, supportedQuestionCounts, timedCountIsValid, unitCountKey, unitQuestionCounts, unitSize, unitsAreValid]);
  const chooseMode = (value: 'timed' | 'untimed') => {
    editConfiguration();
    setMode(value);
    if (value === 'untimed') {
      setUnitsInput('1');
      setCount(questionsForUnits(1));
    } else {
      setUnitsInput('1');
      setCount(timedChoices[activeSection].find((choice) => supportsQuestionCount(choice.questions))?.questions ?? 0);
    }
  };
  const updateUnits = (value: string) => {
    editConfiguration();
    setUnitsInput(value);
    const nextUnits = Number(value);
    if (/^\d+$/.test(value) && Number.isInteger(nextUnits) && nextUnits >= 1 && nextUnits <= maxUnits) {
      setCount(questionsForUnits(nextUnits));
    }
  };
  const handleTimingKeys = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const nextMode = event.key === 'Home' ? 'timed'
      : event.key === 'End' ? 'untimed'
        : event.key === 'ArrowRight' || event.key === 'ArrowLeft' ? (mode === 'timed' ? 'untimed' : 'timed')
          : null;
    if (!nextMode) return;
    event.preventDefault();
    chooseMode(nextMode);
    window.requestAnimationFrame(() => (nextMode === 'timed' ? timedTabRef : untimedTabRef).current?.focus());
  };

  return (
    <Shell>
      <div className="page-card practice-page">
        <div className={`practice-heading ${incomplete.length > 0 ? 'has-incomplete' : ''}`}>
          <h1>Practice</h1>
          {import.meta.env.DEV && import.meta.env.VITE_SAVED_REVIEW === 'true' &&
            <a className="button outline" href="/ucat/qbank/saved">Review saved questions</a>}
          {incomplete.length > 0 && <div className="incomplete-banner"><span>{staleIncomplete.length > 0 ? `${staleIncomplete.length} unfinished QBank practice ${staleIncomplete.length === 1 ? 'attempt uses' : 'attempts use'} an older question bank. Clear ${staleIncomplete.length === 1 ? 'it' : 'them'} to restart safely.` : `You have ${incomplete.length} incomplete QBank practice ${incomplete.length === 1 ? 'attempt' : 'attempts'}.`}</span><div>{resumableIncomplete[0] && <button className="button primary" onClick={() => navigate(incomplete.length > 1 ? '/ucat/qbank/history?attemptState=inprogress' : `/attempt/${resumableIncomplete[0].id}`)}>CONTINUE</button>}<button ref={clearTriggerRef} className="button outline" onClick={() => setDialog(staleIncomplete.length > 0 ? 'stale' : 'all')}>{staleIncomplete.length > 0 ? 'CLEAR & RESTART' : 'CLEAR'}</button></div></div>}
        </div>
        <div className="practice-layout">
          <aside className="setup-rail">
            <button type="button" aria-current={step === 'subtest' ? 'step' : undefined} className={`setup-step ${step === 'subtest' ? 'current' : ''} ${section ? 'done' : ''}`} onClick={() => navigate(`${practiceRoot}/subtest`)}><span>1</span><span><small>{step !== 'subtest' ? 'Subtest' : ''}</small>{step !== 'subtest' ? sectionNames[activeSection] : 'Subtest'}</span></button>
            <button type="button" disabled={step !== 'time'} aria-current={step === 'category' ? 'step' : undefined} className={`setup-step ${step === 'category' ? 'current' : ''} ${categoriesAreValid ? 'done' : ''}`} onClick={() => navigate(`${practiceRoot}/category`)}><span>2</span><span><small>{step === 'time' ? 'Category' : ''}</small>{step === 'time' ? (categoryScope === 'all' && categoriesAreValid && selectedCategories.length === activeCategories.length ? 'All Question Types' : selectedCategories.join(', ')) : 'Category'}</span></button>
            <div aria-current={step === 'time' ? 'step' : undefined} className={`setup-step ${step === 'time' ? 'current' : ''}`}><span>3</span><div>Time</div></div>
            <label className="switch-row" title="Power Up with AI is unavailable in the isolated Phase 1 build">
              <input type="checkbox" disabled aria-label="Power Up with AI (unavailable in Phase 1)" />
              <i aria-hidden="true" /><span>Power Up with AI</span><Info size={16} aria-hidden="true" />
            </label>
            <label className="switch-row" title="Only include questions you previously missed in this selection">
              <input type="checkbox" checked={retryIncorrect} disabled={busy} onChange={(event) => { editConfiguration(); setRetryIncorrect(event.target.checked); }} />
              <i aria-hidden="true" /><span>Retry incorrect</span><Info size={16} aria-hidden="true" />
            </label>
          </aside>
          <section className={`setup-content setup-content-${step}`} key={step}>
            {step !== 'subtest' && <button type="button" className="practice-mobile-back" onClick={() => navigate(`${practiceRoot}/${step === 'time' ? 'category' : 'subtest'}`)}><ChevronLeft size={14} />{step === 'time' ? 'Category' : 'Subtest'}</button>}
            {loading && <p>Loading QBank…</p>}{(actionError || error) && <p className="error-text" role="alert">{actionError || error}</p>}
            {step === 'subtest' && data && <>
              <div className="setup-title-row"><h2>Subtest</h2><button className="text-button" onClick={() => navigate('/ucat/qbank/history')}>View previous attempts</button></div>
              <p className="setup-prompt">Which subtest would you like to practice?</p>
              <div className="subtest-grid">
                {(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <button key={value} className={`subtest-card ${section === value ? 'selected' : ''}`} onClick={() => chooseSection(value)}>
                  <div className="subtest-card-top"><span className="section-bubble"><SectionIcon section={value} size={24} /></span><strong>{sectionNames[value]}</strong></div>
                  <div className="progress-line" aria-label={`${sectionNames[value]} local fixture progress ${progressBySection[value]}%`}><i style={{ width: `${progressBySection[value]}%` }} /><span>{progressBySection[value]}%</span></div>
                </button>)}
              </div>
            </>}
            {step === 'category' && data && <>
              <h2>Category</h2>
              <button className={`category-card all ${categoryScope === 'all' && categoriesAreValid && selectedCategories.length === activeCategories.length ? 'selected' : ''}`} disabled={activeCategories.length === 0} onClick={() => chooseCategories(activeCategories, 'all')}>All {sectionNames[activeSection]} Question Types</button>
              {activeCategories.map((category) => <button key={category} className={`category-card ${categoryScope === 'specific' && selectedCategories.includes(category) ? 'selected' : ''}`} onClick={() => chooseCategories([category], 'specific')}>{category}<AlertTriangle size={15} /></button>)}
              {activeCategories.length === 0 && <p role="status">No practice categories are available for this subtest.</p>}
            </>}
            {step === 'time' && data && <>
              <h2>Time</h2>
              <p>Would you like this attempt to be timed (recommended) or untimed?</p>
              <div className="choice-row" role="tablist" aria-label="Practice timing"><button ref={timedTabRef} id="practice-tab-timed" role="tab" aria-selected={mode === 'timed'} aria-controls="practice-panel-timed" tabIndex={mode === 'timed' ? 0 : -1} className={mode === 'timed' ? 'selected' : ''} disabled={busy} onKeyDown={handleTimingKeys} onClick={() => chooseMode('timed')}>TIMED</button><button ref={untimedTabRef} id="practice-tab-untimed" role="tab" aria-selected={mode === 'untimed'} aria-controls="practice-panel-untimed" tabIndex={mode === 'untimed' ? 0 : -1} className={mode === 'untimed' ? 'selected' : ''} disabled={busy} onKeyDown={handleTimingKeys} onClick={() => chooseMode('untimed')}>UNTIMED</button></div>
              {mode === 'timed' ? <div id="practice-panel-timed" className="mode-panel" role="tabpanel" aria-label="TIMED" aria-labelledby="practice-tab-timed" key="timed">
                <p className="time-prompt">How much time would you like to spend (approximately)?</p>
                <div className="size-grid">{timedChoices[activeSection].map(({ questions, durationSeconds }) => {
                  const unavailable = !supportsQuestionCount(questions);
                  const duration = durationLabel(durationSeconds);
                  return <button key={questions} className={count === questions ? 'selected' : ''} disabled={busy || unavailable} aria-pressed={count === questions} aria-label={`${duration} — ${questions} Questions${unavailable ? ' (unavailable)' : ''}`} title={unavailable ? 'This size will be available when the complete bank is integrated.' : undefined} onClick={() => { editConfiguration(); setCount(questions); }}><strong>{duration}</strong><span>{questions}{'\u00a0'}Questions</span></button>;
                })}</div>
                <p className="practice-recommendation">If you would like to do longer timed practice, we recommend you do a <button onClick={() => navigate('/ucat/qbank/subtest-mocks')}>Subtest Mock</button> or a <button onClick={() => navigate('/ucat/qbank/full-exam-mocks')}>Full Mock</button>.</p>
                <button className="button primary start-practice" disabled={busy || !timedCountIsValid} onClick={start}>START PRACTICE <Play size={18} /></button>
              </div> : <div id="practice-panel-untimed" className="mode-panel untimed-panel" role="tabpanel" aria-label="UNTIMED" aria-labelledby="practice-tab-untimed" key="untimed">
                <div className="untimed-advice"><Info size={15} /><p>We recommend that you select timed practice to simulate the live UCAT and so more accurate feedback can be provided.</p></div>
                <h3>How many questions / units would you like to practice?</h3>
                <label className="unit-input"><span>Number of units</span><input aria-label="Number of units" type="number" min={1} max={maxUnits} step={1} value={unitsInput} disabled={busy} aria-invalid={!unitsAreValid} aria-describedby={unitsAreValid ? 'practice-unit-question-count' : 'practice-unit-validation'} onChange={(event) => updateUnits(event.currentTarget.value)} /></label>
                {unitsAreValid
                  ? <p id="practice-unit-question-count" className="untimed-question-count">{questionsForUnits(parsedUnits)} Questions</p>
                  : <p id="practice-unit-validation" className="unit-validation" role="status" aria-live="polite">{unitsValidation}</p>}
                <button className="button primary start-practice" disabled={busy || !unitsAreValid} onClick={start}>START PRACTICE <Play size={18} /></button>
              </div>}
            </>}
          </section>
        </div>
      </div>
      {dialog && <div className="modal-backdrop practice-clear-dialog" role="dialog" aria-modal="true" aria-labelledby="practice-clear-title" tabIndex={-1}><div className="modal"><h2 id="practice-clear-title">{dialog === 'stale' ? 'Restart with the updated question bank?' : 'Clear unfinished attempts?'}</h2><p>{dialog === 'stale' ? `This removes ${staleIncomplete.length} incompatible unfinished attempt${staleIncomplete.length === 1 ? '' : 's'} and returns you to Practice setup. Completed results are not affected.` : `This removes ${incomplete.length} unfinished attempt${incomplete.length === 1 ? '' : 's'}. Completed results are not affected.`}</p><div className="modal-actions"><button ref={clearCancelRef} className="button outline" disabled={busy} onClick={() => setDialog(null)}>CANCEL</button><button className="button primary" disabled={busy} onClick={clear}>{dialog === 'stale' ? 'CLEAR & RESTART' : 'CLEAR'}</button></div></div></div>}
    </Shell>
  );
}

function isCorrect(question: ReviewQuestion, response: ResponseValue | undefined) {
  if (response === undefined || response === '') return false;
  const correct = question.correct;
  if (typeof correct === 'string') return response === correct;
  if (typeof response !== 'object') return false;
  return Object.keys(correct).every((key) => response[key] === correct[key]);
}
