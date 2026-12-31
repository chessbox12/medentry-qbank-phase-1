import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, Calculator, ChevronDown, ChevronLeft, Eye, EyeOff, Flag, List, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { historyDestination } from '../historyReturn';
import { api } from '../api';
import { CalculatorPanel } from '../components/CalculatorPanel';
import { PracticeChart } from '../components/PracticeChart';
import { ReviewReport } from '../components/ReviewReport';
import { ReviewHeader } from '../components/Shell';
import {
  ShellAnalyticsIcon, ShellCalendarIcon, ShellChatIcon, ShellCommunityIcon,
  ShellHomeIcon, ShellInterviewsIcon, ShellLearnIcon, ShellLiveTeachingIcon,
  ShellQBankIcon, ShellSkillTrainersIcon, ShellUniversityIcon,
} from '../components/ShellIcons';
import { responseOutcome, validResponseMap, validSection } from '../scoreIntegrity';
import { historySearch } from '../../server/history';
import { submittedFlags, submittedQuestions } from '../reviewSnapshot';
import { readDurations, displayDuration, overPace } from '../questionTiming';
import { reviewReasons } from '../errorReasons';
import type { Attempt, ResponseValue, ReviewQuestion } from '../types';

type ReviewFilter = 'over-time' | 'incorrect' | 'flagged' | 'not-reviewed';
const filterOptions = [
  ['over-time', 'Over-Time'], ['incorrect', 'Incorrect'], ['flagged', 'Flagged'], ['not-reviewed', 'Not yet reviewed'],
] as const;
const mobileReview = '(max-width: 768px)';
type ReviewOutcome = ReturnType<typeof responseOutcome>['state'];
type ReviewMetaUpdate = { note?: string; bookmarked?: boolean; mistakeReason?: string; reviewed?: boolean };

// An unreadable annotation must not invalidate the other fields or mark a
// question as reviewed. In particular the string "false" is truthy in JS.
function annotation(value?: ReviewMetaUpdate): ReviewMetaUpdate {
  return {
    note: typeof value?.note === 'string' ? value.note : '',
    mistakeReason: typeof value?.mistakeReason === 'string' ? value.mistakeReason : '',
    bookmarked: value?.bookmarked === true,
    reviewed: value?.reviewed === true,
  };
}

type BookmarkIntent = { desired: boolean; confirmed: boolean; revision: number };
const reviewAssetPaths = {
  question: /^\/api\/attempts\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})\/imported-assets\/question\/(?:vr|dm|qr)\/([^/?#]+)$/,
  explanation: /^\/api\/attempts\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})\/imported-assets\/explanation\/(?:vr|dm|qr)\/([^/?#]+)$/,
};
const reviewAssetFile = /^[a-z0-9-]+\.(?:png|jpe?g|gif|webp)$/i;

const reviewPositionKey = (id: string) => `qbank:review-position:${id}`;

export function historyForReview({ activityType, section }: Pick<Attempt, 'activityType' | 'section'>) {
  if (activityType === 'subtest') {
    // History opens on VR by default. Its SJT filter and the catalogue
    // use different numbers, so route through the shared History mapping.
    const search = validSection(section) && section !== 'VR' ? '?' + historySearch(section, '', 'all') : '';
    return '/ucat/qbank/history/subtest' + search;
  }
  if (activityType === 'full') return '/ucat/qbank/history/full-exam';
  return '/ucat/qbank/history';
}

function focusFilterOption(list: HTMLDivElement, key: string) {
  const options = Array.from(list.querySelectorAll<HTMLButtonElement>('button[role="option"]:enabled'));
  const current = options.findIndex(option => option === document.activeElement);
  const last = options.length - 1;
  const next = key === 'Home' ? 0 : key === 'End' ? last
    : key === 'ArrowUp' ? (current < 0 ? last : Math.max(0, current - 1))
    : Math.min(last, current + 1);
  options[next]?.focus();
}

function reviewShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.repeat || event.isComposing || !event.altKey
    || event.ctrlKey || event.metaKey || event.shiftKey || event.getModifierState('AltGraph')) return;
  // Option on a Mac can turn N into a dead key. Use the physical key for
  // these three shortcuts and the letter only when no code is available.
  const code = event.code || `Key${event.key.toUpperCase()}`;
  if (code !== 'KeyN' && code !== 'KeyP' && code !== 'KeyC') return;
  const target = event.target instanceof Element ? event.target : document.activeElement;
  if (target?.closest('input, select, textarea, [role="textbox"], [contenteditable]:not([contenteditable="false"])')
    || document.querySelector('dialog[open], [aria-modal="true"]:not(dialog), .mobile-qbank-menu, .help-links')) return;
  return code;
}

// Keep only one-based positions. If the browser rejects a write, reading an
// older durable value on return would reopen the wrong question.
export function createReviewPositions() {
  const pending = new Map<string, number>();
  return {
    read(attempt: Attempt) {
      let position = pending.get(attempt.id);
      if (position === undefined) {
        try { position = Number(localStorage.getItem(reviewPositionKey(attempt.id))); }
        catch { return 1; }
      }
      return Number.isSafeInteger(position) && position >= 1 && position <= (attempt.review?.length ?? 0) ? position : 1;
    },
    write(id: string, number: number) {
      try {
        localStorage.setItem(reviewPositionKey(id), String(number));
        pending.delete(id);
      } catch {
        pending.set(id, number);
      }
    },
  };
}

export function Review() {
  const { id, questionNumber } = useParams();
  const { state } = useLocation();
  const { positions } = useOutletContext<{ positions: ReturnType<typeof createReviewPositions> }>();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [hideAnswers, setHideAnswers] = useState(false);
  const [ucat, setUcat] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState(() => new Map<string, string>());
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const calculatorRef = useRef<{ focus: () => void }>(null);
  const openCalculator = () => {
    if (calculatorRef.current) calculatorRef.current.focus();
    else setCalculatorOpen(true);
  };
  const [filterOpen, setFilterOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter | null>(null);
  const [notReviewedSnapshot, setNotReviewedSnapshot] = useState<number[] | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [maiOpen, setMaiOpen] = useState(false);
  const [manualWidth, setManualWidth] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [loadRevision, setLoadRevision] = useState(0);
  const [locallyReviewedIds, setLocallyReviewedIds] = useState<Set<string>>(() => new Set());
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const bookmarkIntents = useRef<Map<string, BookmarkIntent>>(new Map());
  const failedReviewMarks = useRef<Set<string>>(new Set());
  const startedReviewMarks = useRef<Set<string>>(new Set());
  const previousReviewMarkKey = useRef('');
  const dragCleanup = useRef<(() => void) | null>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const filterListRef = useRef<HTMLDivElement>(null);
  const filterOpeningKey = useRef('');
  const drawerTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const previousQuestionId = useRef<string | undefined>(undefined);
  const screenRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [fullscreenBusy, setFullscreenBusy] = useState(false);
  const activeAttemptId = useRef(id);
  const navigateRef = useRef(navigate);
  const requestedQuestion = questionNumber ? Number(questionNumber) : attempt ? positions.read(attempt) : 1;
  const requestedIndex = Number.isFinite(requestedQuestion) ? Math.max(0, Math.floor(requestedQuestion) - 1) : 0;
  useLayoutEffect(() => {
    activeAttemptId.current = id;
    return () => { if (activeAttemptId.current === id) activeAttemptId.current = undefined; };
  }, [id]);
  useEffect(() => { navigateRef.current = navigate; }, [navigate]);
  useLayoutEffect(() => {
    let current = true;
    setAttempt(null);
    setError('');
    setFilter(null);
    setFilterOpen(false);
    setDrawerOpen(false);
    setNotReviewedSnapshot(null);
    setHideAnswers(false);
    setUcat(false);
    setNotesOpen(false);
    setNoteDrafts(new Map());
    setCalculatorOpen(false);
    setReportOpen(false);
    setMaiOpen(false);
    setExpanded(false);
    setFullscreenBusy(false);
    previousQuestionId.current = undefined;
    setManualWidth(null);
    setLocallyReviewedIds(new Set());
    failedReviewMarks.current = new Set();
    startedReviewMarks.current = new Set();
    previousReviewMarkKey.current = '';
    bookmarkIntents.current = new Map();
    saveQueue.current = Promise.resolve();
    if (!id) return () => { current = false; };
    void api.attempt(id).then((value) => {
      if (!current) return;
      if (value.status !== 'submitted') {
        navigateRef.current(`/attempt/${value.id}`, { replace: true });
        return;
      }
      setAttempt(value);
    }).catch((cause: unknown) => {
      if (current) setError(cause instanceof Error ? cause.message : 'Answer review could not be loaded.');
    });
    return () => { current = false; };
  }, [id, loadRevision]);
  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    if (drawerOpen) drawer.showModal();
    else if (drawer.open) {
      drawer.close();
      const trigger = window.matchMedia(mobileReview).matches ? drawerTriggerRef.current : filterTriggerRef.current;
      trigger?.focus({ preventScroll: true });
    }
  }, [drawerOpen]);
  useEffect(() => {
    const mobile = window.matchMedia(mobileReview);
    const switchToolbar = () => {
      // Dismiss only transient UI. The filter snapshot and answer settings
      // belong to the review, independently of which toolbar is visible.
      if (!drawerOpen && !filterOpen) return;
      setFilterOpen(false);
      setDrawerOpen(false);
      if (mobile.matches) drawerTriggerRef.current?.focus({ preventScroll: true });
    };
    mobile.addEventListener('change', switchToolbar);
    return () => mobile.removeEventListener('change', switchToolbar);
  }, [drawerOpen, filterOpen]);
  useLayoutEffect(() => {
    if (filterOpen && filterOpeningKey.current && filterListRef.current) {
      focusFilterOption(filterListRef.current, filterOpeningKey.current);
    }
    filterOpeningKey.current = '';
  }, [filterOpen]);
  useEffect(() => {
    // The desktop popover must release review shortcuts when focus leaves.
    // The mobile list lives inside its own modal with separate dismissal.
    if (!filterOpen || drawerOpen) return;
    const dismiss = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && !filterTriggerRef.current?.contains(target) && !filterListRef.current?.contains(target)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('focusin', dismiss);
    document.addEventListener('pointerdown', dismiss);
    return () => {
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, [drawerOpen, filterOpen]);
  const review = submittedQuestions(attempt);
  const flagged = submittedFlags(attempt?.flags);
  const index = review.length ? Math.min(review.length - 1, requestedIndex) : 0;
  const question = review[index];
  const statementReview = attempt?.activityType === 'practice' && question?.section === 'DM'
    && question.renderer === 'yesno' && question.statements?.length === 5;
  // Apply question-specific defaults only until the learner adjusts the divider.
  const leftWidth = manualWidth ?? (statementReview ? 40 : 60);
  useLayoutEffect(() => {
    const content = screenRef.current?.querySelector<HTMLElement>('.review-content');
    const passage = content?.querySelector<HTMLElement>('.review-stimulus');
    const answer = content?.querySelector<HTMLElement>('.review-answer');
    if (!content || !passage || !answer) return;
    // Overlay scrollbars consume no layout width. Keep the same 12px
    // reading gutter as a native scrollbar on overflowing reading panes.
    const reserve = () => {
      const stacked = window.matchMedia(mobileReview).matches;
      for (const pane of statementReview ? [content, passage, answer] : [content, passage]) {
        const scrolls = (pane === content) === stacked && pane.scrollHeight > pane.clientHeight;
        pane.toggleAttribute('data-overlay-gutter', scrolls && pane.offsetWidth === pane.clientWidth);
      }
    };
    reserve();
    const observer = new ResizeObserver(reserve);
    observer.observe(passage);
    observer.observe(content);
    if (statementReview) observer.observe(answer);
    return () => observer.disconnect();
  }, [question?.id, statementReview, hideAnswers, notesOpen]);
  const responses = validResponseMap(attempt?.responses) ? attempt.responses : null;
  // Share one interpretation across answer feedback, navigation and filters.
  // A bad answer must not turn its neighbours into unanswered questions.
  const states = review.map(item => responses
    ? responseOutcome(item, Object.hasOwn(responses, item.id) ? responses[item.id] : undefined).state
    : 'unavailable');
  const outcome = states[index];
  const response = question && responses && outcome !== 'unavailable' && Object.hasOwn(responses, question.id)
    ? responses[question.id] : undefined;
  const meta = annotation(question && attempt?.reviewMeta?.[question.id]);
  const isReviewed = (item: ReviewQuestion) => attempt?.reviewMeta?.[item.id]?.reviewed === true || locallyReviewedIds.has(item.id);
  useEffect(() => {
    if (id && attempt?.id === id && review.length && questionNumber !== String(index + 1)) {
      navigate(`/review/${id}/${index + 1}`, { replace: true, state });
    }
  }, [attempt?.id, id, index, navigate, questionNumber, review.length, state]);
  useLayoutEffect(() => {
    if (!id || attempt?.id !== id || !question) return;
    positions.write(id, index + 1);
  }, [attempt?.id, id, index, positions, question]);
  const times = attempt ? readDurations(attempt.id) : {};
  const overTime = (item: ReviewQuestion) => overPace(item.section, times[item.id]);
  const filteredIndexes = review.map((item, itemIndex) => ({ item, itemIndex })).filter(({ item, itemIndex }) => {
    if (!filter || !attempt) return true;
    if (filter === 'over-time') return overTime(item);
    if (filter === 'incorrect') return states[itemIndex] === 'incorrect';
    if (filter === 'flagged') return flagged.has(item.id);
    // The live site keeps the numeric rail stable while this filter is active,
    // even after reviewed-state writes complete. Rebuild only when the filter
    // is applied again so the rail does not jump under the user.
    return notReviewedSnapshot?.includes(itemIndex) ?? !isReviewed(item);
  }).map(({ itemIndex }) => itemIndex);
  const filteredPosition = filteredIndexes.indexOf(index);
  useLayoutEffect(() => {
    if (!question || attempt?.id !== id) return;
    // React Router may defer the first filtered navigation. Only clear the
    // filter after an actual route change to a question outside its snapshot.
    if (previousQuestionId.current !== question.id) {
      previousQuestionId.current = question.id;
      if (filter && filteredPosition === -1) {
        setFilter(null);
        setNotReviewedSnapshot(null);
      }
      if (!drawerOpen) setFilterOpen(false);
    }
  }, [attempt?.id, drawerOpen, filter, filteredPosition, id, question]);
  useEffect(() => {
    const sync = () => setExpanded(Boolean(screenRef.current && document.fullscreenElement === screenRef.current));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useEffect(() => {
    if (!expanded || notesOpen || calculatorOpen || filterOpen || drawerOpen || reportOpen || maiOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) setExpanded(false);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [expanded, notesOpen, calculatorOpen, filterOpen, drawerOpen, reportOpen, maiOpen]);
  const toggleFullscreen = async () => {
    const screen = screenRef.current;
    if (!screen || fullscreenBusy) return;
    setFullscreenBusy(true);
    try {
      if (document.fullscreenElement === screen) await document.exitFullscreen();
      else if (expanded) setExpanded(false);
      else if (document.fullscreenEnabled && screen.requestFullscreen) await screen.requestFullscreen();
      else setExpanded(true);
    } catch {
      // Embedded browsers may refuse native fullscreen. The review can still
      // expand to fill its own viewport without obscuring the exit control.
      if (screenRef.current !== screen) return;
      if (document.fullscreenElement === screen) setError('Unable to exit fullscreen. Press Escape to exit.');
      else setExpanded(true);
    } finally {
      if (screenRef.current === screen) setFullscreenBusy(false);
    }
  };
  const filterCounts = {
    'over-time': review.filter(overTime).length,
    incorrect: states.filter(state => state === 'incorrect').length,
    flagged: review.filter((item) => flagged.has(item.id)).length,
    'not-reviewed': filter === 'not-reviewed' && notReviewedSnapshot
      ? notReviewedSnapshot.length
      : review.filter((item) => !isReviewed(item)).length,
  } satisfies Record<ReviewFilter, number>;
  const go = (next: number) => {
    // Re-selecting the current number must not add a second Back step.
    if (next === index || next < 0 || next >= review.length) return;
    navigate(`/review/${id}/${next + 1}`, { state });
  };
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!question || attempt?.id !== id || filteredPosition < 0 || filterOpen || drawerOpen
      || notesOpen || reportOpen || maiOpen) return;
    if (!event.defaultPrevented && !event.isComposing && !calculatorOpen
      && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
      && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(event.key)) {
      const target = event.target instanceof Element ? event.target : document.activeElement;
      if (target?.closest('input,select,textarea,[contenteditable],[role="separator"],[role="listbox"],.review-pagination')
        || document.querySelector('dialog[open],[aria-modal="true"]:not(dialog),.mobile-qbank-menu,.help-links')) return;
      const panes = Array.from(screenRef.current?.querySelectorAll<HTMLElement>('.review-stimulus,.review-answer,.review-content') ?? [])
        .filter(p => p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY));
      const pane = panes.find(p => target && p.contains(target)) ?? panes[0];
      if (!pane) return;
      event.preventDefault();
      pane.scrollTop += (event.key.endsWith('Up') ? -1 : 1) * (event.key.startsWith('Page') ? Math.max(1, pane.clientHeight - 24) : 40);
      return;
    }
    const code = reviewShortcut(event);
    if (!code) return;
    event.preventDefault();
    if (code === 'KeyC') {
      openCalculator();
      return;
    }
    const target = filteredIndexes[filteredPosition + (code === 'KeyN' ? 1 : -1)];
    if (target !== undefined) go(target);
  });
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => shortcut(event);
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);
  const closeFilter = () => {
    setFilterOpen(false);
    filterTriggerRef.current?.focus({ preventScroll: true });
  };
  const navigateFilter = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown'
      && !(filterOpen && (event.key === 'Home' || event.key === 'End'))) return;
    event.preventDefault();
    if (filterListRef.current) focusFilterOption(filterListRef.current, event.key);
    else {
      filterOpeningKey.current = event.key;
      setFilterOpen(true);
    }
  };
  const closeDrawer = () => {
    setFilterOpen(false);
    setDrawerOpen(false);
  };
  const applyFilter = (value: ReviewFilter | null) => {
    setFilter(value);
    if (!drawerOpen || (!value && filter === 'not-reviewed')) closeFilter();
    const unreviewed = value === 'not-reviewed'
      ? review.map((item, itemIndex) => ({ item, itemIndex })).filter(({ item }) => !isReviewed(item)).map(({ itemIndex }) => itemIndex)
      : null;
    setNotReviewedSnapshot(unreviewed);
    if (!value) return;
    const first = value === 'not-reviewed' ? unreviewed?.[0] : review.map((item, itemIndex) => ({ item, itemIndex })).find(({ item, itemIndex }) => {
      if (value === 'over-time') return overTime(item);
      if (value === 'incorrect') return states[itemIndex] === 'incorrect';
      if (value === 'flagged') return flagged.has(item.id);
    })?.itemIndex;
    if (first !== undefined && first !== index) go(first);
  };
  const applyBookmarkState = (attemptId: string, questionId: string, bookmarked: boolean) => {
    if (activeAttemptId.current !== attemptId) return;
    setAttempt((current) => current?.id === attemptId ? {
      ...current,
      reviewMeta: {
        ...current.reviewMeta,
        [questionId]: { ...current.reviewMeta?.[questionId], bookmarked },
      },
    } : current);
  };
  const saveMeta = async (values: ReviewMetaUpdate) => {
    if (!attempt || !question) return false;
    const attemptId = attempt.id;
    const questionId = question.id;
    const intents = bookmarkIntents.current;
    const isCurrent = () => activeAttemptId.current === attemptId && bookmarkIntents.current === intents;
    const request = saveQueue.current.catch(() => undefined).then(async () => {
      const updated = await api.save(attemptId, { reviewMeta: { questionId, ...values } });
      if (values.bookmarked !== undefined || values.note !== undefined) {
        window.dispatchEvent(new Event('ucat:library-change'));
      }
      if (isCurrent()) setAttempt((current) => mergeAttemptUpdate(current, updated, intents));
    });
    saveQueue.current = request.catch(() => undefined);
    try {
      if (isCurrent()) setError('');
      await request;
      if (isCurrent()) setError('');
      return true;
    } catch (cause) {
      if (isCurrent()) setError(cause instanceof Error ? cause.message : 'Review changes could not be saved.');
      return false;
    }
  };
  const toggleBookmark = async () => {
    if (!attempt || !question) return;
    const attemptId = attempt.id;
    const questionId = question.id;
    const persisted = meta.bookmarked === true;
    const intents = bookmarkIntents.current;
    const previous = intents.get(questionId) ?? { desired: persisted, confirmed: persisted, revision: 0 };
    const operation = { ...previous, desired: !previous.desired, revision: previous.revision + 1 };
    intents.set(questionId, operation);
    applyBookmarkState(attemptId, questionId, operation.desired);

    const saved = await saveMeta({ bookmarked: operation.desired });
    // A different attempt can contain this question and reuse its revision.
    if (bookmarkIntents.current !== intents) return;
    const latest = intents.get(questionId);
    if (!latest) return;
    if (saved) latest.confirmed = operation.desired;
    if (latest.revision !== operation.revision || saved) return;

    // If the newest write failed, return to the last server-confirmed value.
    // Superseded failures are left to the later queued operation to reconcile.
    latest.desired = latest.confirmed;
    applyBookmarkState(attemptId, questionId, latest.confirmed);
  };
  const reviewAttemptId = attempt?.id;
  const reviewQuestionId = question?.id;
  const reviewMarked = meta.reviewed;
  const reviewMarkKey = reviewAttemptId && reviewQuestionId ? `${reviewAttemptId}:${reviewQuestionId}` : '';
  useEffect(() => {
    if (reviewMarkKey && previousReviewMarkKey.current && previousReviewMarkKey.current !== reviewMarkKey) {
      // A failed automatic mark remains failed while the user stays on that
      // question, avoiding a retry loop. Returning after real navigation is a
      // new user opportunity and may safely retry the persisted review mark.
      failedReviewMarks.current.delete(reviewMarkKey);
    }
    previousReviewMarkKey.current = reviewMarkKey;
  }, [reviewMarkKey]);
  useEffect(() => {
    if (!reviewAttemptId || !reviewQuestionId || reviewMarked || locallyReviewedIds.has(reviewQuestionId) || failedReviewMarks.current.has(reviewMarkKey) || startedReviewMarks.current.has(reviewMarkKey)) return;
    // Keep a pending mark separate from persisted attempt data. This makes the
    // not-yet-reviewed queue stable while the request is in flight without
    // falsely retaining the reviewed state when persistence fails.
    startedReviewMarks.current.add(reviewMarkKey);
    const intents = bookmarkIntents.current;
    const isCurrent = () => activeAttemptId.current === reviewAttemptId && bookmarkIntents.current === intents;
    setLocallyReviewedIds((current) => new Set(current).add(reviewQuestionId));
    const request = saveQueue.current.catch(() => undefined).then(() => api.save(reviewAttemptId, {
      reviewMeta: { questionId: reviewQuestionId, reviewed: true },
    }));
    saveQueue.current = request.then(() => undefined).catch(() => undefined);
    void request.then((updated) => {
      if (isCurrent()) {
        setAttempt((current) => mergeAttemptUpdate(current, updated, intents));
        setError((current) => current === 'Review status could not be saved.' ? '' : current);
        setLocallyReviewedIds((current) => {
          const next = new Set(current);
          next.delete(reviewQuestionId);
          return next;
        });
      }
    }).catch(() => {
      if (isCurrent()) {
        failedReviewMarks.current.add(reviewMarkKey);
        startedReviewMarks.current.delete(reviewMarkKey);
        setLocallyReviewedIds((current) => {
          const next = new Set(current);
          next.delete(reviewQuestionId);
          return next;
        });
        setError('Review status could not be saved.');
      }
    });
  }, [locallyReviewedIds, reviewAttemptId, reviewMarkKey, reviewMarked, reviewQuestionId]);
  useLayoutEffect(() => () => dragCleanup.current?.(), [reviewAttemptId, reviewQuestionId]);
  const drag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragCleanup.current || event.button !== 0) return;
    const { currentTarget: track, pointerId, clientX: startX } = event;
    const width = track.parentElement?.getBoundingClientRect().width;
    if (!width) return;
    track.setPointerCapture(pointerId);
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      // Move by the pointer's delta so a grab anywhere on the handle or
      // track keeps its original offset from the passage edge.
      const ratio = leftWidth + (pointer.clientX - startX) * 100 / width;
      setManualWidth(Math.max(32, Math.min(68, ratio)));
    };
    const release = () => {
      listeners.abort();
      dragCleanup.current = null;
      if (track.hasPointerCapture(pointerId)) track.releasePointerCapture(pointerId);
    };
    const end = (pointer: PointerEvent) => {
      if (pointer.pointerId === pointerId) release();
    };
    dragCleanup.current = release;
    window.addEventListener('pointermove', move, options);
    window.addEventListener('pointerup', end, options);
    window.addEventListener('pointercancel', end, options);
    track.addEventListener('lostpointercapture', end, options);
    window.addEventListener('blur', release, options);
    window.addEventListener('resize', release, options);
  };
  const resizeWithKeyboard = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const next = event.key === 'Home' ? 32 : event.key === 'End' ? 68 : event.key === 'ArrowLeft' ? leftWidth - 2 : event.key === 'ArrowRight' ? leftWidth + 2 : null;
    if (next === null) return;
    event.preventDefault();
    setManualWidth(Math.max(32, Math.min(68, next)));
  };
  if (!attempt) return <div className="center-message">{error ? <><p className="error-text" role="alert">{error}</p><button className="button primary" onClick={() => setLoadRevision((value) => value + 1)}>TRY AGAIN</button></> : 'Loading answer review…'}</div>;
  if (!question) return <div className="center-message"><div>
    <p>{error || 'Answer review is unavailable for this attempt.'}</p>
    <Link state={state} to={`/results/${attempt.id}`}>Back to results</Link>
  </div></div>;
  const reviewName = attempt.activityType === 'practice' ? `MedEntry QBank (${attempt.label})` : attempt.label;
  const reviewTitle = `${reviewName} - ${review.length} Questions`;
  const answerControlLabel = hideAnswers ? 'Show Answers' : 'Hide Answers';
  const AnswerIcon = hideAnswers ? EyeOff : Eye;
  const displayGroup = <div className="review-display-group">
    <label className="toggle-control">
      <input type="checkbox" role="switch" aria-label="UCAT View" checked={ucat} onChange={(event) => setUcat(event.target.checked)} />
      <i aria-hidden="true" />UCAT View
    </label>
    <span aria-hidden="true" />
    <button aria-label={answerControlLabel} aria-pressed={hideAnswers} onClick={() => setHideAnswers((value) => !value)}>
      <AnswerIcon size={16} aria-hidden="true" /><span>{answerControlLabel}</span>
    </button>
  </div>;
  const filterTrigger = <button ref={filterTriggerRef} onKeyDown={navigateFilter} aria-haspopup="listbox" aria-expanded={filterOpen}
    aria-controls="review-result-filter" className={filter ? 'active' : ''} onClick={() => setFilterOpen((value) => !value)}>
    Filters ({filter ? 1 : 0})<ChevronDown size={13} />
  </button>;
  const filterList = filterOpen && <div ref={filterListRef} onKeyDown={navigateFilter} id="review-result-filter" className="review-filter-popover" role="listbox" aria-label="Filters">
    <strong>{drawerOpen ? 'Select' : 'Filters'}</strong>
    {filterOptions.map(([value, label]) => {
      if (drawerOpen && value === 'not-reviewed') return null;
      const count = filterCounts[value];
      const selected = filter === value;
      return <button role="option" aria-selected={selected} key={value} disabled={count === 0}
        className={selected ? 'selected' : ''} onClick={() => applyFilter(drawerOpen && selected ? null : value)}>
        <span>{label}</span>{(value !== 'over-time' || count > 0) && <small>{count}</small>}
      </button>;
    })}
    {(!drawerOpen || filter === 'not-reviewed') &&
      <button className="review-filter-clear" disabled={!filter} onClick={() => applyFilter(null)}>Clear filters</button>}
  </div>;
  return <div ref={screenRef} className={expanded ? 'review-screen review-expanded' : 'review-screen'}>
    <ReviewHeader />
    <aside className="review-icon-rail" aria-label="Compact navigation"><Link aria-label="Home" to="/"><ShellHomeIcon /></Link><Link aria-label="Calendar" to="/ucat/calendar"><ShellCalendarIcon /></Link><Link aria-label="Chat with Mai" to="/ucat/chatbot"><ShellChatIcon /></Link><Link aria-label="Live Teaching" to="/teaching/classes/bookings"><ShellLiveTeachingIcon /></Link><Link aria-label="Learn" to="/ucat/learn"><ShellLearnIcon /></Link><Link aria-label="QBank" to="/ucat/qbank/practice/subtest"><ShellQBankIcon className="active" /></Link><Link aria-label="Analytics" to="/ucat/analytics/performance"><ShellAnalyticsIcon /></Link><Link aria-label="Skill Trainers" to="/ucat/skill-trainers"><ShellSkillTrainersIcon /></Link><Link aria-label="Interviews" to="/interviews"><ShellInterviewsIcon /></Link><button disabled aria-label="University admissions unavailable in review"><ShellUniversityIcon /></button><Link aria-label="Community" to="/community"><ShellCommunityIcon /></Link></aside>
    {error && <div className="save-error" role="alert">{error}</div>}
    <main className="review-main">
      <div className="review-heading" onKeyDown={(event) => {
        if (event.key === 'Escape' && filterOpen) { event.preventDefault(); closeFilter(); }
      }}>
        <div>
          <div className="breadcrumb"><Link state={state} to={historyDestination(state, attempt) ?? historyForReview(attempt)}>History</Link> / <Link state={state} aria-label="Back to results" to={`/results/${attempt.id}`}>{attempt.activityType === 'practice' ? 'Practice Review' : 'Mock Review'}</Link> / <span>{reviewTitle}</span></div>
          <Link className="review-mobile-back" state={state} aria-label="Back to results" to={`/results/${attempt.id}`}><ChevronLeft size={14} />{reviewTitle}</Link>
          <h1>{reviewTitle}</h1>
        </div>
        {!drawerOpen && <>
          <div className="review-controls">{displayGroup}{filterTrigger}</div>
          {filterList}
        </>}
      </div>
      <div className={ucat ? 'review-questionbar review-ucat' : 'review-questionbar'}>
        <div>
          <strong>Question {index + 1}</strong>
          <button aria-label="Bookmark question" aria-pressed={Boolean(meta?.bookmarked)} className={meta?.bookmarked ? 'active' : ''} onClick={() => { void toggleBookmark(); }}><Bookmark size={17} /></button>
          <button onClick={openCalculator} aria-label="Open calculator" aria-keyshortcuts="Alt+C"><Calculator size={17} /></button>
        </div>
        <div>
          <button aria-expanded={notesOpen} aria-controls="review-notes-panel" onClick={() => {
            if (!notesOpen) setNotesOpen(true);
            else screenRef.current?.querySelector<HTMLTextAreaElement>('#review-notes-panel textarea')?.focus();
          }}>My Notes</button>
          <span aria-hidden="true" />
          <button className="report-button" onClick={() => setReportOpen(true)}>Report</button>
          <button aria-label={expanded ? 'Exit fullscreen' : 'Enter fullscreen'} aria-pressed={expanded} aria-busy={fullscreenBusy} onClick={() => { void toggleFullscreen(); }}>{expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
        </div>
      </div>
      <div className={notesOpen ? 'review-reading with-notes' : 'review-reading'} key={question.id}>
      <div className={statementReview ? 'review-content review-dm-statements' : 'review-content'}>
        <section className="review-stimulus" style={{ width: `${leftWidth}%` }}>
          {question.stimulus ? question.stimulus.split('\n').map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>) : !question.table && !statementReview ? <div className="review-prompt-only"><Flag size={24} /><p>{question.category}</p></div> : null}
          <PracticeChart question={question} />
          {question.table && <ReviewTable question={question} />}
          <ReviewAssets attemptId={attempt.id} question={question} role="question" />
          {statementReview && <h2>{question.prompt}</h2>}
        </section>
        <div className="review-divider-track" onPointerDown={drag}>
          <button className="review-divider" role="separator" aria-orientation="vertical" aria-valuemin={32} aria-valuemax={68} aria-valuenow={leftWidth} onKeyDown={resizeWithKeyboard} aria-label="Resize review columns"><span aria-hidden="true">Ⅱ</span></button>
        </div>
        <section className="review-answer" tabIndex={-1}>
          {!statementReview && <h2>{question.prompt}</h2>}
          <AnswerReview question={question} response={response} outcome={outcome} hideAnswers={hideAnswers} />
          {!hideAnswers && <ReviewExplanation attemptId={attempt.id} question={question} outcome={outcome} onAskMai={() => setMaiOpen(true)} />}
          <div className="review-metadata">
            <h3>Timing</h3>
            <div><span>My Timing<strong>{times[question.id] === undefined ? 'Unavailable' : displayDuration(times[question.id])}</strong></span><span>Average Time<strong>Unavailable</strong></span></div>
            <h3><label htmlFor="review-mistake">Why do you think you made a mistake?</label></h3>
            <select id="review-mistake" value={meta.mistakeReason} onChange={event => saveMeta({ mistakeReason: event.target.value })}>
              <option value="">Select</option>
              {reviewReasons(question.section, meta.mistakeReason ?? '').map(reason => <option key={reason}>{reason}</option>)}
            </select>
          </div>
        </section>
      </div>
      {notesOpen && <NotesPanel note={noteDrafts.get(question.id) ?? meta.note ?? ''}
        setNote={note => setNoteDrafts(current => new Map(current).set(question.id, note))}
        onClose={() => {
          setNoteDrafts(current => {
            const next = new Map(current);
            next.delete(question.id);
            return next;
          });
          setNotesOpen(false);
        }}
        onSave={(note) => saveMeta({ note })} />}
      </div>
      <ReviewPagination position={filteredPosition} indexes={filteredIndexes} go={go}
        unanswered={(value) => !hideAnswers && states[value] === 'unanswered'} />
    </main>
    <button ref={drawerTriggerRef} className="review-filter-launcher" aria-label="Open review filters" aria-haspopup="dialog"
      aria-expanded={drawerOpen} aria-controls="review-filter-modal" onClick={() => { setFilterOpen(false); setDrawerOpen(true); }}>
      <List size={16} aria-hidden="true" />
    </button>
    <dialog ref={drawerRef} id="review-filter-modal" className="review-filter-modal" aria-labelledby="review-drawer-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && filterOpen) { event.preventDefault(); closeFilter(); }
      }}
      onCancel={(event) => { event.preventDefault(); closeDrawer(); }}
      onClick={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}>
      {drawerOpen && <>
        <div className="review-filter-drawer">
          <h2 id="review-drawer-title">Filter</h2>
          {displayGroup}
          <span>Filter By</span>
          {filterTrigger}
          {filterList}
        </div>
        <button className="review-filter-launcher" aria-label="Close review filters" onClick={closeDrawer}>
          <List size={16} aria-hidden="true" />
        </button>
      </>}
    </dialog>
    {calculatorOpen && <CalculatorPanel ref={calculatorRef} onClose={() => setCalculatorOpen(false)} />}
    {reportOpen && <ReviewReport onClose={() => setReportOpen(false)} />}
    {maiOpen && <InfoModal title="Chat with Mai" onClose={() => setMaiOpen(false)}>Mai is not connected to the isolated Phase 1 evaluation build. The verified explanation remains available below the answer.</InfoModal>}
  </div>;
}

function revealNumber(rail: HTMLElement, item: HTMLElement | null) {
  if (!item) return;
  const box = item.getBoundingClientRect();
  const bounds = rail.getBoundingClientRect();
  const left = bounds.left + parseFloat(getComputedStyle(rail).paddingLeft);
  if (box.left < left) rail.scrollLeft -= Math.ceil(left - box.left);
  else if (box.right > bounds.right) rail.scrollLeft += Math.ceil(box.right - bounds.right);
}

function ReviewPagination({ position, indexes, go, unanswered }: {
  position: number;
  indexes: number[];
  go: (index: number) => void;
  unanswered: (index: number) => boolean;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  const last = indexes.length - 1;
  const selected = indexes[position];
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const current = rail.querySelector<HTMLButtonElement>('[aria-current="page"]');
    // Browser Back can change the selection while the rail still owns focus.
    if (rail.matches(':focus-within')) current?.focus({ preventScroll: true });
    const update = () => {
      setScrollable(rail.scrollWidth > rail.clientWidth);
      revealNumber(rail, rail.querySelector<HTMLButtonElement>('button:focus') ?? current);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [position, selected, last]);

  const step = (next: number) => {
    // A direction button becomes disabled at its boundary. Keep focus in the rail.
    if (next === 0 || next === last) railRef.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true });
    go(indexes[next]);
  };
  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
    const offset = buttons.findIndex((button) => button === event.target);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
      : event.key === 'ArrowLeft' ? offset - 1 : event.key === 'ArrowRight' ? offset + 1 : null;
    if (next === null) return;
    event.preventDefault();
    buttons[Math.max(0, Math.min(last, next))]?.focus({ preventScroll: true });
  };
  return <footer className={scrollable ? 'review-pagination scrollable' : 'review-pagination'} aria-label="Review question navigation">
    <button disabled={position <= 0} aria-keyshortcuts="Alt+P" onClick={() => step(position - 1)}><ArrowLeft size={12} aria-hidden="true" />PREV</button>
    <div ref={railRef} role="group" aria-label="Question numbers" onKeyDown={moveFocus}
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) revealNumber(event.currentTarget, event.target);
      }}>
      {indexes.map((value) => <button key={value} aria-current={value === selected ? 'page' : undefined}
        className={value === selected ? 'selected' : unanswered(value) ? 'unanswered' : ''}
        onClick={() => go(value)}>{value + 1}</button>)}
    </div>
    <button disabled={position < 0 || position === last} aria-keyshortcuts="Alt+N" onClick={() => step(position + 1)}>NEXT<ArrowRight size={12} aria-hidden="true" /></button>
  </footer>;
}

function mergeAttemptUpdate(current: Attempt | null, updated: Attempt, bookmarkIntents: Map<string, BookmarkIntent>) {
  if (!current || current.id !== updated.id) return current;
  const reviewMeta = { ...updated.reviewMeta };
  for (const [questionId, intent] of bookmarkIntents) {
    reviewMeta[questionId] = { ...reviewMeta[questionId], bookmarked: intent.desired };
  }
  // Annotation writes cannot change the submitted questions or flags.
  return { ...current, reviewMeta };
}

function AnswerReview({ question, response, outcome, hideAnswers }: {
  question: ReviewQuestion; response?: ResponseValue; outcome: ReviewOutcome; hideAnswers: boolean;
}) {
  const statementPrefix = useId();
  if (question.renderer === 'yesno' && question.statements) {
    const values = response && typeof response === 'object' ? response : {};
    const correct = question.correct && typeof question.correct === 'object' ? question.correct : {};
    return <div className="review-statements">{question.statements.map((statement, index) => {
      const label = statementPrefix + '-' + index;
      const statementExplanation = question.statementExplanations?.[statement.id]?.trim();
      return <div className="review-statement" key={statement.id}>
        <strong id={label}>{statement.text}</strong>
        <div role="group" aria-labelledby={label}>{['Yes', 'No'].map((value) => {
          const chosen = values[statement.id] === value;
          return <span className={chosen ? 'chosen' : ''} key={value}>
            {chosen ? <i role="img" aria-label="Your answer" /> : <i aria-hidden="true" />}
            {value}
            {!hideAnswers && correct[statement.id] === value && <b>Correct Answer</b>}
          </span>;
        })}</div>
        {!hideAnswers && <>
          {outcome === 'unavailable' ? <p className="unavailable-feedback">Your saved answer is unavailable.</p> : values[statement.id]
            ? <p className={values[statement.id] === correct[statement.id] ? 'correct-feedback' : 'incorrect-feedback'}>{values[statement.id] === correct[statement.id] ? 'You answered correctly' : `You selected ${values[statement.id]}`}</p>
            : <p className="incorrect-feedback unanswered-statement-feedback">You did not answer the question</p>}
          {statementExplanation && <><h4>Explanation:</h4><p>{statementExplanation}</p></>}
        </>}
      </div>;
    })}</div>;
  }
  const correct = typeof question.correct === 'string' ? question.correct : '';
  return <div className="review-options">{question.options?.map((option, index) => {
    const chosen = response === option.id;
    const incorrectlyChosen = chosen && response !== correct;
    return <div className={`review-option ${chosen ? 'chosen' : ''}`} key={option.id}>
      <i />
      <span className="review-option-copy">
        <span>{question.renderer === 'tfct' ? String.fromCharCode(65 + index) : option.id}. {option.text}</span>
        {!hideAnswers && incorrectlyChosen && <b className="your-answer-badge">Your Answer</b>}
        {!hideAnswers && correct === option.id && <b className="correct-answer-badge">Correct Answer</b>}
      </span>
      {/* Saved polls from older rehearsals have no verified cohort source. */}
      {!hideAnswers && <em className="review-poll-unavailable">Poll unavailable</em>}
    </div>;
  })}</div>;
}

function ReviewExplanation({ attemptId, question, outcome, onAskMai }: {
  attemptId: string; question: ReviewQuestion; outcome: ReviewOutcome; onAskMai: () => void;
}) {
  const correct = typeof question.correct === 'string' ? question.correct : null;
  const state = {
    unavailable: 'Your saved answer is unavailable.',
    unanswered: 'You did not answer the question',
    correct: 'You answered correctly',
    partial: 'Your answer was partially correct',
    incorrect: 'Your answer was incorrect',
  }[outcome];
  const feedbackClass = outcome === 'unanswered' ? 'incorrect-feedback' : `${outcome}-feedback`;
  return <div className="explanation-block"><p className={feedbackClass}>{state}</p><div className="mai-card"><div><span className="mai-avatar" data-mai-avatar="assistant" aria-hidden="true"><Sparkles /></span><strong>Need help with this question or solution?</strong></div><button onClick={onAskMai}>ASK MAI</button></div><h3>Explain Answer</h3><p>{question.explanation}</p><ReviewAssets attemptId={attemptId} question={question} role="explanation" />{correct && <p>The correct answer is: <strong>{correct}</strong></p>}</div>;
}

function ReviewAssets({ attemptId, question, role }: { attemptId: string; question: ReviewQuestion; role: 'question' | 'explanation' }) {
  const visible = (question.assets ?? []).filter((asset) => {
    if (asset.role !== role) return false;
    const match = asset.path.match(reviewAssetPaths[role]);
    return Boolean(match && match[1].toLowerCase() === attemptId.toLowerCase() && reviewAssetFile.test(match[2]));
  });
  if (!visible.length) return null;
  const label = role === 'question' ? 'Question images' : 'Explanation images';
  return <div className={`review-assets review-${role}-assets`} role="group" aria-label={label}>{visible.map((asset, index) => <ReviewAsset key={`${asset.path}-${index}`} path={asset.path} alt={asset.view?.trim() || `${role === 'question' ? 'Question' : 'Explanation'} image ${index + 1}`} />)}</div>;
}

function ReviewAsset({ path, alt }: { path: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  return <figure className={`review-asset ${failed ? 'failed' : ''}`}>{failed
    ? <div className="review-asset-fallback" role="img" aria-label={`${alt} unavailable`}>Image unavailable</div>
    : <img src={path} alt={alt} decoding="async" draggable={false} onError={() => setFailed(true)} />}</figure>;
}

function InfoModal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    return () => { if (returnFocus?.isConnected) returnFocus.focus(); };
  }, []);
  return <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={(event) => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    else if (event.key === 'Tab') { event.preventDefault(); closeButton.current?.focus(); }
  }}><div className="modal"><h2 id={titleId}>{title}</h2><p>{children}</p><div className="modal-actions"><button ref={closeButton} className="button primary" onClick={onClose}>CLOSE</button></div></div></div>;
}

function ReviewTable({ question }: { question: ReviewQuestion }) {
  const table = question.table!;
  return <table className="question-table"><caption>{table.caption}</caption><thead><tr>{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{table.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table>;
}

function NotesPanel({ note, setNote, onClose, onSave }: {
  note: string; setNote: (note: string) => void; onClose: () => void; onSave: (note: string) => Promise<boolean>;
}) {
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);
  const textarea = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    mountedRef.current = true;
    const input = textarea.current!;
    const reading = input.closest<HTMLElement>('.review-reading')!;
    const trigger = reading.closest('main')?.querySelector<HTMLButtonElement>('[aria-controls="review-notes-panel"]');
    // Keep the question toolbar and pagination fixed while revealing the form.
    // On resize only follow the editor when the learner is still writing.
    const reveal = () => {
      reading.toggleAttribute('data-overlay-gutter', reading.offsetWidth === reading.clientWidth);
      if (document.activeElement !== input) return;
      const panel = input.closest<HTMLElement>('#review-notes-panel')!;
      const top = panel.getBoundingClientRect().top - reading.getBoundingClientRect().top;
      reading.scrollTop += top + (reading.clientHeight < input.offsetHeight + 82 ? 82 : 0);
    };
    input.focus({ preventScroll: true });
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(reading);
    observer.observe(reading.firstElementChild!);
    return () => {
      mountedRef.current = false;
      observer.disconnect();
      reading.removeAttribute('data-overlay-gutter');
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const saved = await onSave(note);
    if (!mountedRef.current) return;
    savingRef.current = false;
    if (saved) onClose();
    else setSaving(false);
  };
  return <section id="review-notes-panel" className="review-inline-notes" aria-label="My Notes" aria-busy={saving} onKeyDown={(event) => {
    if (event.key === 'Escape' && !savingRef.current) { event.preventDefault(); onClose(); }
  }}>
    <header>
      <div role="tablist" aria-label="Question notes">
        <button role="tab" id="review-notes-tab" aria-selected="true" aria-controls="review-note-form"
          onClick={() => textarea.current?.focus()}>My Notes</button>
      </div>
      <button type="button" disabled={saving} onClick={onClose} aria-label="Close notes">×</button>
    </header>
    <div id="review-note-form" role="tabpanel" aria-labelledby="review-notes-tab">
      <label htmlFor="review-note-text">Note</label>
      <textarea id="review-note-text" ref={textarea} disabled={saving} value={note}
        onChange={(event) => setNote(event.target.value)} placeholder="Add a note for this question" />
      <button className="button primary" disabled={saving} onClick={() => { void save(); }}>{saving ? 'SAVING…' : 'ADD NOTE'}</button>
    </div>
  </section>;
}
