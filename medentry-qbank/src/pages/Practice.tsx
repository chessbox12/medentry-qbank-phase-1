import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AlertTriangle, ArrowRight, ChevronLeft, Info, Play } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useProfile } from '../profile';
import { practiceLevel } from '../adaptivePractice';
import { dmMaximumCategories } from '../../server/practice-selection';
import { AttemptCompleted, AttemptMissing } from '../../server/history';
import { api } from '../api';
import { ClearAttemptDialog } from '../components/ClearAttemptDialog';
import { useAppState } from '../context';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import { canPracticeAgain, storeConfiguration } from '../practiceContinuation';
import type { ResponseValue, ReviewQuestion, Section } from '../types';

type Step = 'subtest' | 'category' | 'time';
const practiceRoot = '/ucat/qbank/practice';
const qrMinimumCategories = 4;
// Practice can be unmounted and reopened while its POST is still in flight.
// The stable refresh callback identifies this app instance across those routes.
const pendingStarts = new WeakMap<() => Promise<unknown>, Promise<unknown>>();

// The category is also a persisted selection and an API key. Translate only
// the visible copy, including the summary shown when a selection is restored.
const categoryAliases = {
  DM: new Map([
    ['Interpreting Information', 'Conclusions Yes/No - Interpreting Information'],
    ['Syllogisms', 'Conclusions Yes/No - Syllogisms'],
    ['Logical Puzzles', 'Logic Games'],
  ]),
  QR: new Map([
    ['Rates', 'Good Use of the Calculator'],
    ['Tables', 'Stimulus - Table'],
  ]),
};
const categoryOrder = {
  DM: ['Conclusions Yes/No - Interpreting Information', 'Conclusions Yes/No - Syllogisms',
    'Logic Games', 'Probability', 'Recognising Assumptions', 'Venn Diagrams'],
  QR: ['Effective Noteboard Use', 'Eyeballing Data', 'Fractions', 'Good Use of the Calculator',
    'Logical Reasoning Principles', 'Mean/Median/Mode', 'Mental Maths', 'Percentage Increase/Decrease',
    'Percentages', 'Ratios', 'Rounding/estimating', 'Speed/Time/Distance', 'Stimulus - Graph (Bar or Line)',
    'Stimulus - Graph (Pie)', 'Stimulus - Table', 'Stimulus - Text only', 'Unit Conversions'],
};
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
const questionsPerUnit: Record<Section, number> = { VR: 4, DM: 1, QR: 4, SJT: 5 };
function storedValue(key: string) {
  try { return sessionStorage.getItem(key); }
  catch { return null; }
}

function storedSection(): Section | null {
  const value = storedValue('practice-section');
  return value === 'VR' || value === 'DM' || value === 'QR' || value === 'SJT' ? value : null;
}

function storedCategories(): string[] {
  try {
    const value: unknown = JSON.parse(storedValue('practice-categories') ?? '[]');
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((category): category is string => typeof category === 'string'))];
  } catch {
    return [];
  }
}

function storedCategoryScope(): 'all' | 'specific' {
  return storedValue('practice-category-scope') === 'all' ? 'all' : 'specific';
}

function durationLabel(durationSeconds: number) {
  const minutes = Math.floor(durationSeconds / 60);
  const seconds = durationSeconds % 60;
  return `${minutes} ${minutes === 1 ? 'min' : 'mins'}, ${seconds} seconds`;
}

function TopicCard({ label, selected, multi, completed, total, choose }: {
  label: string; selected: boolean; multi: boolean; completed: number; total: number; choose: () => void;
}) {
  const id = useId();
  const icon = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  // The reference distinguishes nearly exhausted and exhausted topics.
  // Use 80% of the current local pool for the early warning.
  const warn = total > 0 && completed / total >= 0.8;
  const complete = completed >= total;
  useLayoutEffect(() => {
    if (!open || !warn) return;
    const place = () => {
      if (!icon.current || !tip.current) return;
      const box = icon.current.getBoundingClientRect();
      const card = icon.current.closest('.practice-page')?.getBoundingClientRect();
      const start = Math.max(12, (card?.left ?? 0) + 4);
      const end = Math.min(document.documentElement.clientWidth - 12, (card?.right ?? Infinity) - 4);
      tip.current.style.maxWidth = (end - start) + 'px';
      const width = tip.current.offsetWidth;
      const centre = box.left + box.width / 2;
      const left = Math.max(start, Math.min(centre - width / 2, end - width));
      tip.current.style.left = (left - box.left) + 'px';
      tip.current.style.setProperty('--arrow', (centre - left) + 'px');
      tip.current.classList.toggle('below', box.top < tip.current.offsetHeight + 68);
    };
    const dismiss = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const outside = (e: PointerEvent) => { if (!icon.current?.contains(e.target as Node)) setOpen(false); };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', outside);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open, warn]);
  const control = {
    'aria-label': label,
    'aria-describedby': warn ? id : undefined,
    onFocus: () => { if (warn) setOpen(true); },
    onBlur: () => setOpen(false),
  };
  const warning = warn && <span ref={icon} className={'topic-warning' + (complete ? ' complete' : '')}
    onPointerEnter={event => { if (event.pointerType !== 'touch') setOpen(true); }}
    onPointerLeave={event => { if (event.pointerType !== 'touch') setOpen(false); }}
    onMouseDown={event => event.preventDefault()}
    onClick={event => { event.preventDefault(); event.stopPropagation(); setOpen(true); }}>
    <AlertTriangle size={16} strokeWidth={1.5} aria-hidden="true" />
    <span ref={tip} role="tooltip" id={id} hidden={!open}>
      {complete ? 'You have covered this category.' : 'You have almost completed this category.'}
      {' '}Your submitted sets include {completed} of {total} questions. Your next set may include repeats.
    </span>
  </span>;
  if (multi) return <label className="category-card category-option">
    <input type="checkbox" checked={selected} onChange={choose} {...control} />
    <span>{label}</span>{warning}
  </label>;
  return <button className={'category-card' + (selected ? ' selected' : '')} onClick={choose} {...control}>{label}{warning}</button>;
}

export function Practice() {
  const { data: cachedData, loading, error, refresh } = useAppState();
  const loadError = error || (cachedData && !cachedData.bankVersion ? 'The current question bank is unavailable.' : '');
  const data = loadError ? null : cachedData;
  const currentBank = useRef(data?.bankVersion);
  useLayoutEffect(() => { currentBank.current = data?.bankVersion; }, [data?.bankVersion]);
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
  const [dialog, setDialog] = useState<{ stale: boolean; ids: string[] } | null>(null);
  const [retryIncorrect, setRetryIncorrect] = useState(false);
  const [adaptive,setAdaptive] = useState(false);
  const [hint,setHint] = useState<'adaptive'|'retry'>();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsToggle = useRef<HTMLButtonElement>(null);
  const optionsId = useId();
  const profile = useProfile();
  const extraTime = [7/6, 1.25].includes(profile.extraTime) ? profile.extraTime : 1;
  const recommendation = useMemo(()=>practiceLevel(data,activeSection),[data,activeSection]);
  const [actionError, setActionError] = useState('');
  const [resolvedAttemptIds, setResolvedAttemptIds] = useState<Set<string>>(() => new Set());
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const timedTabRef = useRef<HTMLButtonElement>(null);
  const untimedTabRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(false);
  const startOperationRef = useRef(0);
  const startPendingRef = useRef(false);
  const clearOperationRef = useRef(0);
  const clearPendingRef = useRef(false);
  // Keep only the outstanding delete targets available while a partial clear is retried.
  const clearData = dialog ? cachedData : data;
  const incomplete = useMemo(() => clearData?.attempts.filter((attempt) => attempt.activityType === 'practice' && attempt.status !== 'submitted' && !resolvedAttemptIds.has(attempt.id)) ?? [], [clearData, resolvedAttemptIds]);
  const staleIncomplete = useMemo(() => incomplete.filter((attempt) => attempt.bankVersion !== clearData?.bankVersion), [clearData, incomplete]);
  const resumableIncomplete = useMemo(() => incomplete.filter((attempt) => data && attempt.bankVersion === data.bankVersion), [data, incomplete]);
  const completedPractice = useMemo(() => data?.attempts.filter((attempt) =>
    attempt.activityType === 'practice' && canPracticeAgain(attempt, data)) ?? [], [data]);
  const progressBySection = useMemo(() => Object.fromEntries((['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => {
    if (!data) return [value, 0];
    const completed = new Set(completedPractice
      .filter((attempt) => attempt.section === value)
      .flatMap((attempt) => attempt.questionIds[value] ?? []));
    const available = data.fixtureCounts[value];
    const count = data.practiceProgress?.[value] ?? completed.size;
    return [value, available > 0 ? Math.min(100, Math.round((count / available) * 100)) : 0];
  })) as Record<Section, number>, [completedPractice, data]);
  const isDM = activeSection === 'DM';
  const unitLabel = isDM ? 'Number of questions' : 'Number of units';
  const isQR = activeSection === 'QR';
  const multiSelect = isDM || isQR;
  const bankCategories = data?.categories[activeSection] ?? [];
  // Use bank totals here. A temporary reservation affects Time, not the category list.
  const activeCategories = multiSelect
    ? [...new Set(bankCategories)].filter((category) => category.trim() && (data?.categoryCounts[activeSection][category] ?? 0) > 0)
    : bankCategories;
  const categoryLabel = (key: string) => {
    const label = multiSelect && categoryAliases[activeSection].get(key);
    // A mixed bank can carry two distinct keys. Keep both selectable.
    return label && !activeCategories.includes(label) ? label : key;
  };
  const categoryPosition = (key: string) => {
    const index = multiSelect ? categoryOrder[activeSection].indexOf(categoryLabel(key)) : -1;
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  // Only the list is reordered. All and explicit selections keep their
  // original bank and click order respectively.
  const visibleCategories = [...activeCategories].sort((a, b) => categoryPosition(a) - categoryPosition(b));
  const minimumCategories = isQR && !data?.importedSections?.includes('QR') ? qrMinimumCategories : 1;
  const maximumCategories = isDM ? dmMaximumCategories : isQR ? Infinity : 1;
  const showOptions = multiSelect && activeCategories.length >= minimumCategories;
  const specificCategories = categoryScope === 'specific'
    ? selectedCategories.filter((category) => activeCategories.includes(category))
    : [];
  const validOptionCount = specificCategories.length >= minimumCategories && specificCategories.length <= maximumCategories;
  const categoriesAreValid = activeCategories.length > 0 && (categoryScope === 'all'
    ? selectedCategories.length === activeCategories.length && activeCategories.every((category) => selectedCategories.includes(category))
    : specificCategories.length === selectedCategories.length && validOptionCount);
  const categorySummary = categoryScope === 'all' && categoriesAreValid ? 'All Question Types'
    : isDM && specificCategories.length > 1 ? 'Multiple Categories' : specificCategories.map(categoryLabel).join(', ');
  // Stored categories alone do not mean this visit reached Time. Remember a
  // valid visit (including a restored Time link) until the selection changes.
  const [timingBank, setTimingBank] = useState<string>();
  const bankVersion = data?.bankVersion;
  useLayoutEffect(() => {
    if (step === 'time' && section && categoriesAreValid && bankVersion) setTimingBank(bankVersion);
  }, [bankVersion, categoriesAreValid, section, step]);
  const canRevisitTime = !!section && !!bankVersion && categoriesAreValid && timingBank === bankVersion;
  const showSectionSummary = step !== 'subtest' || canRevisitTime;
  const showCategorySummary = step === 'time' || canRevisitTime || (step === 'category' && isDM && !!categorySummary);
  const revisit = (target: Step) => {
    // Keep the active button mounted and focusable without pushing another history entry.
    if (target === step || (target !== 'subtest' && !canRevisitTime)) return;
    navigate(`${practiceRoot}/${target}`);
  };
  // Ordinary starts exclude quit attempts. Retries use only the distinct
  // missed questions in compatible history, even for a partial unit.
  const remaining = retryIncorrect ? data?.retryAvailability?.[activeSection] : data?.practiceAvailability?.[activeSection];
  const fixtureCount = remaining?.count ?? (retryIncorrect ? 0 : data?.fixtureCounts[activeSection] ?? 0);
  const categoryCounts = remaining?.categoryCounts ?? (retryIncorrect ? undefined : data?.categoryCounts[activeSection]);
  const selectionContract = retryIncorrect ? undefined : data?.practiceSelection?.[activeSection];
  const scopedSelection = categoryScope === 'all'
    ? selectionContract?.all
    : selectedCategories.length === 1 ? selectionContract?.categories[selectedCategories[0]] : undefined;
  const supportedQuestionCounts = scopedSelection?.counts;
  const eligibleQuestionCount = categoryScope === 'all'
    ? fixtureCount
    : selectedCategories.reduce((total, category) => total + (categoryCounts?.[category] ?? 0), 0);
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
    setDialog(null);
    clearPendingRef.current = false;
    const pending = pendingStarts.get(refresh);
    startPendingRef.current = !!pending;
    setBusy(!!pending);
    if (!pending) return;
    // A late result may update History, but must not redirect this visit.
    let observing = true;
    const settled = () => {
      if (!observing) return;
      startPendingRef.current = false;
      setBusy(false);
    };
    void pending.then(settled, settled);
    return () => { observing = false; };
  }, [location.key, refresh]);
  const closeDialog = () => {
    if (clearPendingRef.current) return;
    setDialog(null);
    setActionError('');
    requestAnimationFrame(() => clearTriggerRef.current?.focus());
  };

  const editConfiguration = () => {
    setActionError('');
  };

  const chooseSection = (value: Section) => {
    editConfiguration();
    setTimingBank(undefined);
    setSection(value);
    setSelectedCategories([]);
    setCategoryScope('specific');
    setMode('timed');
    setUnitsInput('1');
    setCount(timedChoices[value][0].questions);
    storeConfiguration(value, [], 'specific');
    navigate(`${practiceRoot}/category`);
  };
  const saveCategories = (values: string[], scope: 'all' | 'specific') => {
    editConfiguration();
    setTimingBank(undefined);
    setSelectedCategories(values);
    setCategoryScope(scope);
    storeConfiguration(activeSection, values, scope);
  };
  const toggleCategory = (category: string) => {
    const next = specificCategories.includes(category)
      ? specificCategories.filter((value) => value !== category)
      : [...specificCategories, category];
    saveCategories(next, 'specific');
  };
  const chooseCategories = (values: string[], scope: 'all' | 'specific') => {
    saveCategories(values, scope);
    navigate(`${practiceRoot}/time`);
  };
  const start = async () => {
    if (startPendingRef.current || clearPendingRef.current || !data || !categoriesAreValid) return;
    if (mode === 'timed' && !timedCountIsValid) return;
    if (mode === 'untimed' && !unitsAreValid) {
      setActionError(unitsValidation || `Choose a valid ${unitLabel.toLowerCase()}.`);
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
        const completed = completedPractice.filter((attempt) => attempt.section === activeSection);
        const attempts = await Promise.all(completed.map((attempt) => api.attempt(attempt.id)));
        if (!isCurrent()) return;
        if (currentBank.current !== data.bankVersion || attempts.some((attempt, index) =>
          attempt.id !== completed[index].id || attempt.activityType !== 'practice' || attempt.section !== activeSection
          || !canPracticeAgain(attempt, data) || !attempt.review?.length
          || attempt.review.length !== completed[index].questionIds[activeSection].length
          || attempt.review.some((question, i) => question.section !== activeSection || question.id !== completed[index].questionIds[activeSection][i]))) {
          throw new Error('The practice history has changed. Reload QBank before retrying.');
        }
        retryQuestionIds = Array.from(new Set(attempts.flatMap((attempt) => (attempt.review ?? [])
          .filter((question) => selectedCategories.includes(question.category) && !isCorrect(question, attempt.responses[question.id]))
          .map((question) => question.id))));
        if (!retryQuestionIds.length || retryQuestionIds.length !== eligibleQuestionCount) {
          throw new Error('The practice history has changed. Reload QBank before retrying.');
        }
      }
      const creation = api.start({ activityType: 'practice', section: activeSection, categories: selectedCategories,
        questionCount: mode === 'untimed' ? untimedCount : count,
        ...(adaptive && !retryIncorrect ? {challenge:recommendation.level} : {}),
        ...(mode==='timed' && extraTime!==1 ? {extraTime} : {}),
        mode, retryQuestionIds, expectedBankVersion: data.bankVersion });
      pendingStarts.set(refresh, creation);
      const attempt = await creation.finally(() => pendingStarts.delete(refresh));
      // The clock is already running. The player reads the attempt directly.
      if (isCurrent()) navigate(`/attempt/${attempt.id}`);
      void refresh().catch(() => undefined);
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
    if (!dialog || clearPendingRef.current || startPendingRef.current) return;
    // Refreshing a partial batch can reveal another tab's new attempts.
    // Only the attempts covered by this confirmation may be cleared.
    const targets = (dialog.stale ? staleIncomplete : incomplete).filter(attempt => dialog.ids.includes(attempt.id));
    const operation = ++clearOperationRef.current;
    clearPendingRef.current = true;
    const isCurrent = () => mountedRef.current && clearOperationRef.current === operation;
    setBusy(true); setActionError('');
    try {
      const results = await Promise.allSettled(targets.map((attempt) => api.remove(attempt.id)));
      const resolved: string[] = [];
      const failures: { id: string; reason: unknown }[] = [];
      const notices = new Set<string>();
      let removed = 0;
      results.forEach((result, index) => {
        const id = targets[index].id;
        if (result.status === 'fulfilled') removed++;
        else if (result.reason instanceof AttemptMissing || result.reason instanceof AttemptCompleted) {
          notices.add(result.reason.message);
        } else {
          failures.push({ id, reason: result.reason });
          return;
        }
        resolved.push(id);
      });
      if (!isCurrent()) {
        if (resolved.length) void refresh().catch(() => undefined);
        return;
      }
      if (resolved.length) setResolvedAttemptIds(current => new Set([...current, ...resolved]));
      setDialog(failures.length ? { ...dialog, ids: failures.map(failure => failure.id) } : null);
      if (resolved.length) {
        try { await refresh(); }
        catch (cause) {
          notices.add('QBank refresh also failed.');
          if (cause instanceof Error && cause.message) notices.add(cause.message);
          notices.add('Try again to see the latest attempts.');
        }
      }
      if (!isCurrent()) return;
      if (failures.length > 0) {
        const cause = failures[0].reason;
        notices.add(cause instanceof Error ? cause.message : 'Some unfinished attempts could not be cleared.');
        if (removed) notices.add(`${removed} ${removed === 1 ? 'attempt was' : 'attempts were'} cleared; retry to clear the remaining ${failures.length}.`);
      }
      if (notices.size) setActionError([...notices].join(' '));
      else if (dialog.stale) navigate(`${practiceRoot}/subtest`);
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
    ? (supportedQuestionCounts ? supportedQuestionCounts.at(-1) ?? 0 : eligibleQuestionCount)
    : fixtureCount;
  const unitQuestionCounts = scopedSelection?.unitQuestionCounts;
  const unitSize = Math.max(1, Math.min(questionsPerUnit[activeSection], availableQuestionCount));
  const includeLastUnit = retryIncorrect || (isQR && data?.importedSections?.includes('QR'));
  const availableUnits = unitQuestionCounts?.length ?? (includeLastUnit
    ? Math.ceil(availableQuestionCount / unitSize)
    : Math.floor(availableQuestionCount / unitSize));
  // Untimed practice stops at the longest preset even in a larger bank.
  // A variable-length VR passage can hit the question limit before unit 11.
  const questionLimit = timedChoices[activeSection].at(-1)!.questions;
  const unitLimit = questionLimit / questionsPerUnit[activeSection];
  const maxUnits = unitQuestionCounts
    ? unitQuestionCounts.slice(0, unitLimit).filter(total => total <= questionLimit).length
    : Math.min(availableUnits, unitLimit);
  const questionsForUnits = (units: number) => unitQuestionCounts?.[units - 1] ?? Math.min(units * unitSize, availableQuestionCount);
  const parsedUnits = Number(unitsInput);
  const untimedCount = questionsForUnits(parsedUnits);
  const unitsAreWhole = /^\d+$/.test(unitsInput) && Number.isInteger(parsedUnits);
  const unitsAreValid = unitsAreWhole && parsedUnits >= 1 && parsedUnits <= maxUnits;
  const requestedTotal = unitQuestionCounts?.[parsedUnits - 1] ?? parsedUnits * unitSize;
  const fullSjt = activeSection === 'SJT' && !retryIncorrect && maxUnits === unitLimit;
  const emptySjt = fullSjt && (unitsInput === '' || (unitsAreWhole && parsedUnits === 0));
  const showRequestedTotal = (activeSection === 'VR' || isQR || fullSjt) && !retryIncorrect && maxUnits > 0 && unitsAreWhole && parsedUnits > maxUnits &&
    Number.isSafeInteger(requestedTotal) && (maxUnits === unitLimit || unitQuestionCounts?.[parsedUnits - 1] !== undefined);
  const unavailableMessage = retryIncorrect
    ? remaining ? 'No incorrect questions are available for this selection.' : 'Retry counts are unavailable. Reload QBank before retrying.'
    : remaining && !availableQuestionCount
      ? 'No questions remain for this selection. Continue or clear an unfinished attempt, or change your selection.'
      : 'No practice units are available for this selection.';
  const unitsValidation = unitError();
  function unitError() {
    if (!maxUnits) return unavailableMessage;
    if (emptySjt) return 'The number of questions must be at least 1';
    if (unitsInput === '') return `Enter the ${unitLabel.toLowerCase()}.`;
    if (!unitsAreWhole) return `${unitLabel} must be a whole number.`;
    if (parsedUnits < 1) return `${unitLabel} must be at least 1.`;
    if (parsedUnits > maxUnits) return `Max questions limit is ${questionsForUnits(maxUnits)}${fullSjt ? '' : '.'}`;
    return '';
  }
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
    if (unitsAreValid) setCount(untimedCount);
  }, [activeSection, data, eligibleQuestionCount, mode, step, supportedQuestionCounts, timedCountIsValid, unitsAreValid, untimedCount]);
  const chooseMode = (value: 'timed' | 'untimed') => {
    if (mode === value) return;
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
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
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
          <button type="button" className="mobile-practice-options" ref={optionsToggle}
            aria-label="Practice options" aria-controls={optionsId} aria-expanded={optionsOpen}
            onClick={() => setOptionsOpen(value => !value)}>
            {optionsOpen ? 'Close options' : adaptive ? 'Adaptive on' : retryIncorrect ? 'Retry on' : 'Options'}
          </button>
          {import.meta.env.DEV && import.meta.env.VITE_SAVED_REVIEW === 'true' &&
            <Link className="button outline" to="/ucat/qbank/saved">Review saved questions</Link>}
          {incomplete.length > 0 && <div className="incomplete-banner">
            <span>{staleIncomplete.length > 0 ? `${staleIncomplete.length} unfinished QBank practice ${staleIncomplete.length === 1 ? 'attempt uses' : 'attempts use'} an older question bank. Clear ${staleIncomplete.length === 1 ? 'it' : 'them'} to restart safely.` : `You have ${incomplete.length} incomplete QBank practice ${incomplete.length === 1 ? 'attempt' : 'attempts'}.`}</span>
            <div>
              {resumableIncomplete[0] && <button className="button primary" onClick={() => navigate(incomplete.length > 1 ? '/ucat/qbank/history?attemptState=inprogress' : `/attempt/${resumableIncomplete[0].id}`)}>CONTINUE</button>}
              <button ref={clearTriggerRef} className="button outline" disabled={busy} onClick={() => {
                setActionError('');
                const stale = staleIncomplete.length > 0;
                setDialog({ stale, ids: (stale ? staleIncomplete : incomplete).map(attempt => attempt.id) });
              }}>{staleIncomplete.length > 0 ? 'CLEAR & RESTART' : 'CLEAR'}</button>
            </div>
          </div>}
        </div>
        <div className="practice-layout">
          <aside className="setup-rail" id={optionsId} data-mobile-open={optionsOpen}
            onKeyDown={event => {
              if (event.key !== 'Escape' || !optionsToggle.current?.getClientRects().length) return;
              setOptionsOpen(false);
              optionsToggle.current.focus();
            }}>
            <button type="button" aria-current={step === 'subtest' ? 'step' : undefined} className={`setup-step ${step === 'subtest' ? 'current' : ''} ${section ? 'done' : ''}`} onClick={() => revisit('subtest')}>
              <span>1</span><span>{showSectionSummary && <small>Subtest</small>}{showSectionSummary ? sectionNames[activeSection] : 'Subtest'}</span>
            </button>
            <button type="button" disabled={!canRevisitTime} aria-current={step === 'category' ? 'step' : undefined} className={`setup-step ${step === 'category' ? 'current' : ''} ${categoriesAreValid ? 'done' : ''}`} onClick={() => revisit('category')}>
              <span>2</span><span>{showCategorySummary && <small>Category</small>}{showCategorySummary ? categorySummary : 'Category'}</span>
            </button>
            <button type="button" disabled={!canRevisitTime} aria-current={step === 'time' ? 'step' : undefined} className={`setup-step ${step === 'time' ? 'current' : ''}`} onClick={() => revisit('time')}>
              <span>3</span><span>Time</span>
            </button>
            {(['adaptive','retry'] as const).map(option=>{
              const personalise = option==='adaptive';
              const label = personalise ? 'Power Up with AI' : 'Retry incorrect';
              const checked = personalise ? adaptive : retryIncorrect;
              return <div className="practice-preference" key={option}>
                <div className="practice-switch">
                  <label className="switch-row"><input type="checkbox" checked={checked} disabled={busy || !data}
                    onChange={event=>{
                      editConfiguration();
                      const on=event.target.checked;
                      if(personalise){setAdaptive(on); if(on)setRetryIncorrect(false)}
                      else {setRetryIncorrect(on); if(on)setAdaptive(false)}
                    }} /><i aria-hidden="true"/><span>{label}</span></label>
                  <button type="button" aria-label={'About '+label} aria-expanded={hint===option}
                    onClick={()=>setHint(hint===option?undefined:option)}><Info size={16}/></button>
                </div>
                {hint===option && <p>{personalise
                  ? 'Local adaptation uses up to five completed sets in this subtest. It estimates difficulty from reading length, statements, tables and diagrams. No external AI service is used.'
                  : 'Practise missed questions from completed sets. This turns off adaptive selection.'}</p>}
                {personalise && checked && <p role="status">{!section ? 'Select a subtest to see your level.' : recommendation.questions
                  ? activeSection+' · '+recommendation.level+' level based on '+recommendation.questions+' recent questions.'
                  : 'Standard level until your first completed set.'}</p>}
              </div>;
            })}
          </aside>
          <section className={`setup-content setup-content-${step}`} data-section={activeSection} key={step}>
            {step !== 'subtest' && <button type="button" className="practice-mobile-back" onClick={() => navigate(`${practiceRoot}/${step === 'time' ? 'category' : 'subtest'}`)}><ChevronLeft size={14} />{step === 'time' ? 'Category' : 'Subtest'}</button>}
            {loading && !error && <p role="status">Loading QBank…</p>}
            {!dialog && loadError && <div role="alert" className="practice-load-error error-text">
              <span>{actionError || loadError}</span>
              <button className="button primary" aria-disabled={loading} aria-busy={loading} onClick={() => {
                if (!loading) {
                  setActionError('');
                  void refresh().catch(() => undefined);
                }
              }}>{loading ? 'TRYING…' : 'TRY AGAIN'}</button>
            </div>}
            {data && !dialog && actionError && <p className="error-text" role="alert">{actionError}</p>}
            {step === 'subtest' && data && <>
              <div className="setup-title-row"><h2>Subtest</h2><button className="text-button" onClick={() => navigate('/ucat/qbank/history')}>View previous attempts</button></div>
              <p className="setup-prompt">Which subtest would you like to practice?</p>
              <div className="subtest-grid">
                {(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value) => <button key={value} className={`subtest-card ${section === value ? 'selected' : ''}`} onClick={() => chooseSection(value)}>
                  <div className="subtest-card-top"><span className="section-bubble"><SectionIcon section={value} size={24} /></span><strong>{sectionNames[value]}</strong></div>
                  <div className="progress-line" aria-label={`${sectionNames[value]} ${data.importedSections?.includes(value) ? 'practice' : 'local fixture'} progress ${progressBySection[value]}%`}><i style={{ width: `${progressBySection[value]}%` }} /><span>{progressBySection[value]}%</span></div>
                </button>)}
              </div>
            </>}
            {step === 'category' && data && <>
              <h2>Category</h2>
              {showOptions && <p className="category-prompt">{isQR && minimumCategories === 1 ? 'Please select one or more categories' : <>Please select {isDM ? `1-${dmMaximumCategories}` : `at least ${minimumCategories}`} categories</>}</p>}
              <button className={`category-card all ${categoryScope === 'all' && categoriesAreValid ? 'selected' : ''}`} disabled={activeCategories.length === 0} onClick={() => chooseCategories(activeCategories, 'all')}>
                <span>All {sectionNames[activeSection]} Question Types</span>
              </button>
              {(showOptions || !multiSelect) && visibleCategories.map(category => <TopicCard key={category}
                label={categoryLabel(category)} selected={specificCategories.includes(category)} multi={multiSelect}
                completed={data.categoryProgress?.[activeSection]?.[category] ?? 0} total={data.categoryCounts[activeSection][category] ?? 0}
                choose={() => multiSelect ? toggleCategory(category) : chooseCategories([category], 'specific')} />)}
              {showOptions && <>
                <button type="button" className="button category-continue" disabled={!validOptionCount} onClick={() => chooseCategories(specificCategories, 'specific')}>
                  CONTINUE <ArrowRight size={12} aria-hidden="true" />
                </button>
              </>}
              {activeCategories.length === 0 && <p role="status">No practice categories are available for this subtest.</p>}
            </>}
            {step === 'time' && data && <>
              <h2>Time</h2>
              <p>Would you like this attempt to be timed (recommended) or untimed?</p>
              <div className="choice-row" role="tablist" aria-label="Practice timing"><button ref={timedTabRef} id="practice-tab-timed" role="tab" aria-selected={mode === 'timed'} aria-controls="practice-panel-timed" tabIndex={mode === 'timed' ? 0 : -1} className={mode === 'timed' ? 'selected' : ''} disabled={busy} onKeyDown={handleTimingKeys} onClick={() => chooseMode('timed')}>TIMED</button><button ref={untimedTabRef} id="practice-tab-untimed" role="tab" aria-selected={mode === 'untimed'} aria-controls="practice-panel-untimed" tabIndex={mode === 'untimed' ? 0 : -1} className={mode === 'untimed' ? 'selected' : ''} disabled={busy} onKeyDown={handleTimingKeys} onClick={() => chooseMode('untimed')}>UNTIMED</button></div>
              {mode === 'timed' ? <div id="practice-panel-timed" className="mode-panel" role="tabpanel" aria-label="TIMED" aria-labelledby="practice-tab-timed" key="timed">
                <p className="time-prompt">How much time would you like to spend (approximately)?</p>
                {extraTime!==1 && <p>Includes {extraTime===1.25?'25% extra time':'10 extra minutes per hour'}. <Link to="/profile/settings">Timing settings</Link></p>}
                {!availableQuestionCount && <p className="unit-validation" role="status">{unavailableMessage}</p>}
                {isDM && !retryIncorrect && categoriesAreValid && availableQuestionCount > 0 && availableQuestionCount < timedChoices.DM[0].questions &&
                  <p className="unit-validation" role="status">Timed practice needs at least 5 questions. Choose Untimed to practise {availableQuestionCount === 1 ? 'the available question' : `all ${availableQuestionCount} available questions`}.</p>}
                {retryIncorrect && availableQuestionCount > 0 && availableQuestionCount < timedChoices[activeSection][0].questions &&
                  <p className="unit-validation" role="status">Choose Untimed to retry {availableQuestionCount} incorrect {availableQuestionCount === 1 ? 'question' : 'questions'}.</p>}
                <div className="size-grid">{timedChoices[activeSection].map(({ questions, durationSeconds }) => {
                  const unavailable = !supportsQuestionCount(questions);
                  const duration = durationLabel(Math.round(durationSeconds*extraTime));
                  return <button key={questions} className={count === questions && !unavailable ? 'selected' : ''} disabled={busy || unavailable} aria-pressed={count === questions && !unavailable} aria-label={`${duration} — ${questions} Questions${unavailable ? ' (unavailable)' : ''}`} title={unavailable ? 'This size is unavailable for the current selection.' : undefined} onClick={() => { editConfiguration(); setCount(questions); }}><strong>{duration}</strong><span>{questions}{'\u00a0'}Questions</span></button>;
                })}</div>
                <p className="practice-recommendation">If you would like to do longer timed practice, we recommend you do a <button onClick={() => navigate('/ucat/qbank/subtest-mocks')}>Subtest Mock</button> or a <button onClick={() => navigate('/ucat/qbank/full-exam-mocks')}>Full Mock</button>.</p>
                <button className="button primary start-practice" disabled={busy || !categoriesAreValid || !timedCountIsValid} onClick={start}>START PRACTICE <Play size={18} /></button>
              </div> : <div id="practice-panel-untimed" className="mode-panel untimed-panel" data-section={activeSection} role="tabpanel" aria-label="UNTIMED" aria-labelledby="practice-tab-untimed" key="untimed">
                <div className="untimed-advice"><Info size={15} /><p>We recommend that you select timed practice to simulate the live UCAT and so more accurate feedback can be provided.</p></div>
                <h3>How many questions / units would you like to practice?</h3>
                <label className="unit-input"><span>{unitLabel}</span><input aria-label={unitLabel} type="number" min={maxUnits ? 1 : 0} max={maxUnits} step={1} value={maxUnits ? unitsInput : ''} disabled={busy || !maxUnits} aria-invalid={!unitsAreValid} aria-describedby={unitsAreValid ? 'practice-unit-question-count' : 'practice-unit-validation'} onChange={(event) => updateUnits(event.currentTarget.value)} /></label>
                {unitsAreValid && <p id="practice-unit-question-count" className="untimed-question-count">{untimedCount} {untimedCount === 1 ? 'Question' : 'Questions'}</p>}
                {emptySjt && <p className="untimed-question-count">0 Question</p>}
                {showRequestedTotal && <p className="untimed-question-count">{requestedTotal} Questions</p>}
                {!unitsAreValid && <p id="practice-unit-validation" className="unit-validation" role="status" aria-live="polite">{unitsValidation}</p>}
                <button className="button primary start-practice" disabled={busy || !categoriesAreValid || !unitsAreValid} onClick={start}>START PRACTICE <Play size={18} /></button>
              </div>}
            </>}
          </section>
        </div>
      </div>
      {dialog && <ClearAttemptDialog
        title={dialog.stale ? 'Restart with the updated question bank?' : 'Clear unfinished attempts?'}
        confirmLabel={dialog.stale ? 'CLEAR & RESTART' : 'CLEAR'}
        error={actionError} busy={busy} onConfirm={clear} onCancel={closeDialog}>
        {dialog.stale
          ? `This removes ${dialog.ids.length} incompatible unfinished attempt${dialog.ids.length === 1 ? '' : 's'} and returns you to Practice setup. Completed results are not affected.`
          : `This removes ${dialog.ids.length} unfinished attempt${dialog.ids.length === 1 ? '' : 's'}. Completed results are not affected.`}
      </ClearAttemptDialog>}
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
