import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bell, Bookmark, Calculator, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3, Eye, EyeOff, Flag, List, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { CalculatorPanel } from '../components/CalculatorPanel';
import {
  ShellAnalyticsIcon, ShellCalendarIcon, ShellChatIcon, ShellCommunityIcon,
  ShellHomeIcon, ShellInterviewsIcon, ShellLearnIcon, ShellLiveTeachingIcon,
  ShellQBankIcon, ShellSkillTrainersIcon, ShellUniversityIcon,
} from '../components/ShellIcons';
import { responseOutcome } from '../scoreIntegrity';
import type { Attempt, ResponseValue, ReviewQuestion } from '../types';

type ReviewFilter = 'over-time' | 'incorrect' | 'flagged' | 'not-reviewed';
const filterOptions = [
  ['over-time', 'Over-Time'], ['incorrect', 'Incorrect'], ['flagged', 'Flagged'], ['not-reviewed', 'Not yet reviewed'],
] as const;
const mobileReview = '(max-width: 768px)';
type ReviewOutcome = 'correct' | 'partial' | 'incorrect' | 'unanswered';
type ReviewMetaUpdate = { note?: string; bookmarked?: boolean; mistakeReason?: string; reviewed?: boolean };
type BookmarkIntent = { desired: boolean; confirmed: boolean; revision: number };
const reviewAssetPaths = {
  question: /^\/api\/attempts\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})\/imported-assets\/question\/(?:vr|dm|qr)\/([^/?#]+)$/,
  explanation: /^\/api\/attempts\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})\/imported-assets\/explanation\/(?:vr|dm|qr)\/([^/?#]+)$/,
};
const reviewAssetFile = /^[a-z0-9-]+\.(?:png|jpe?g|gif|webp)$/i;

const reviewPositionKey = (id: string) => `qbank:review-position:${id}`;

// Store only the one-based position. Explicit History links always take precedence.
export function lastReviewQuestion(attempt: Attempt) {
  try {
    const position = Number(localStorage.getItem(reviewPositionKey(attempt.id)));
    if (Number.isSafeInteger(position) && position >= 1 && position <= (attempt.review?.length ?? 0)) return position;
  } catch { /* Storage may be blocked in an embedded or private browser. */ }
  return 1;
}

export function Review() {
  const { id, questionNumber } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [hideAnswers, setHideAnswers] = useState(false);
  const [ucat, setUcat] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter | null>(null);
  const [notReviewedSnapshot, setNotReviewedSnapshot] = useState<number[] | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [maiOpen, setMaiOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(61);
  const [error, setError] = useState('');
  const [loadRevision, setLoadRevision] = useState(0);
  const [locallyReviewedIds, setLocallyReviewedIds] = useState<Set<string>>(() => new Set());
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const bookmarkIntents = useRef<Map<string, BookmarkIntent>>(new Map());
  const failedReviewMarks = useRef<Set<string>>(new Set());
  const startedReviewMarks = useRef<Set<string>>(new Set());
  const previousReviewMarkKey = useRef('');
  const dragCleanup = useRef<() => void>(() => undefined);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const previousQuestionId = useRef<string | undefined>(undefined);
  const screenRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [fullscreenBusy, setFullscreenBusy] = useState(false);
  const activeAttemptId = useRef(id);
  const navigateRef = useRef(navigate);
  const requestedQuestion = questionNumber ? Number(questionNumber) : attempt ? lastReviewQuestion(attempt) : 1;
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
    setCalculatorOpen(false);
    setReportOpen(false);
    setMaiOpen(false);
    setExpanded(false);
    setFullscreenBusy(false);
    previousQuestionId.current = undefined;
    setLeftWidth(61);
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
  useEffect(() => () => dragCleanup.current(), []);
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
  const review = attempt?.review ?? [];
  const index = review.length ? Math.min(review.length - 1, requestedIndex) : 0;
  const question = review[index];
  const response = question && attempt?.responses[question.id];
  const meta = question && attempt?.reviewMeta?.[question.id];
  const isReviewed = (item: ReviewQuestion) => Boolean(attempt?.reviewMeta?.[item.id]?.reviewed || locallyReviewedIds.has(item.id));
  useEffect(() => {
    if (id && attempt?.id === id && review.length && questionNumber !== String(index + 1)) {
      navigate(`/review/${id}/${index + 1}`, { replace: true });
    }
  }, [attempt?.id, id, index, navigate, questionNumber, review.length]);
  useLayoutEffect(() => {
    if (!id || attempt?.id !== id || !question) return;
    try { localStorage.setItem(reviewPositionKey(id), String(index + 1)); }
    catch { /* Review and direct links work even when position cannot be saved. */ }
  }, [attempt?.id, id, index, question]);
  const filteredIndexes = review.map((item, itemIndex) => ({ item, itemIndex })).filter(({ item, itemIndex }) => {
    if (!filter || !attempt) return true;
    if (filter === 'over-time') return false;
    if (filter === 'incorrect') return reviewState(item, attempt.responses[item.id]) === 'incorrect';
    if (filter === 'flagged') return attempt.flags.includes(item.id);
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
    'over-time': 0,
    incorrect: review.filter((item) => reviewState(item, attempt?.responses[item.id]) === 'incorrect').length,
    flagged: review.filter((item) => attempt?.flags.includes(item.id)).length,
    'not-reviewed': filter === 'not-reviewed' && notReviewedSnapshot
      ? notReviewedSnapshot.length
      : review.filter((item) => !isReviewed(item)).length,
  } satisfies Record<ReviewFilter, number>;
  const go = (next: number) => navigate(`/review/${id}/${Math.max(0, Math.min(review.length - 1, next)) + 1}`);
  const closeFilter = () => {
    setFilterOpen(false);
    filterTriggerRef.current?.focus({ preventScroll: true });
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
    const first = value === 'not-reviewed' ? unreviewed?.[0] : review.map((item, itemIndex) => ({ item, itemIndex })).find(({ item }) => {
      if (value === 'over-time') return false;
      if (value === 'incorrect') return reviewState(item, attempt?.responses[item.id]) === 'incorrect';
      if (value === 'flagged') return Boolean(attempt?.flags.includes(item.id));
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
    const request = saveQueue.current.catch(() => undefined).then(async () => {
      const updated = await api.save(attemptId, { reviewMeta: { questionId, ...values } });
      if (activeAttemptId.current === attemptId) setAttempt((current) => mergeAttemptUpdate(current, updated, bookmarkIntents.current));
    });
    saveQueue.current = request.catch(() => undefined);
    try {
      if (activeAttemptId.current === attemptId) setError('');
      await request;
      if (activeAttemptId.current === attemptId) setError('');
      return true;
    } catch (cause) {
      if (activeAttemptId.current === attemptId) setError(cause instanceof Error ? cause.message : 'Review changes could not be saved.');
      return false;
    }
  };
  const toggleBookmark = async () => {
    if (!attempt || !question) return;
    const attemptId = attempt.id;
    const questionId = question.id;
    const persisted = Boolean(attempt.reviewMeta?.[questionId]?.bookmarked);
    const previous = bookmarkIntents.current.get(questionId) ?? { desired: persisted, confirmed: persisted, revision: 0 };
    const operation = { ...previous, desired: !previous.desired, revision: previous.revision + 1 };
    bookmarkIntents.current.set(questionId, operation);
    applyBookmarkState(attemptId, questionId, operation.desired);

    const saved = await saveMeta({ bookmarked: operation.desired });
    const latest = bookmarkIntents.current.get(questionId);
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
  const reviewMarked = Boolean(reviewQuestionId && attempt?.reviewMeta?.[reviewQuestionId]?.reviewed);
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
    setLocallyReviewedIds((current) => new Set(current).add(reviewQuestionId));
    const request = saveQueue.current.catch(() => undefined).then(() => api.save(reviewAttemptId, {
      reviewMeta: { questionId: reviewQuestionId, reviewed: true },
    }));
    saveQueue.current = request.then(() => undefined).catch(() => undefined);
    void request.then((updated) => {
      if (activeAttemptId.current === reviewAttemptId) {
        setAttempt((current) => mergeAttemptUpdate(current, updated, bookmarkIntents.current));
        setError((current) => current === 'Review status could not be saved.' ? '' : current);
        setLocallyReviewedIds((current) => {
          const next = new Set(current);
          next.delete(reviewQuestionId);
          return next;
        });
      }
    }).catch(() => {
      failedReviewMarks.current.add(reviewMarkKey);
      startedReviewMarks.current.delete(reviewMarkKey);
      if (activeAttemptId.current === reviewAttemptId) {
        setLocallyReviewedIds((current) => {
          const next = new Set(current);
          next.delete(reviewQuestionId);
          return next;
        });
        setError('Review status could not be saved.');
      }
    });
  }, [locallyReviewedIds, reviewAttemptId, reviewMarkKey, reviewMarked, reviewQuestionId]);
  const drag = (event: React.PointerEvent) => {
    dragCleanup.current();
    event.currentTarget.setPointerCapture(event.pointerId);
    const content = event.currentTarget.parentElement?.getBoundingClientRect();
    const move = (pointer: PointerEvent) => {
      if (!content) return;
      const ratio = ((pointer.clientX - content.left) / content.width) * 100;
      setLeftWidth(Math.max(32, Math.min(68, ratio)));
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      dragCleanup.current = () => undefined;
    };
    dragCleanup.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const resizeWithKeyboard = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const next = event.key === 'Home' ? 32 : event.key === 'End' ? 68 : event.key === 'ArrowLeft' ? leftWidth - 2 : event.key === 'ArrowRight' ? leftWidth + 2 : null;
    if (next === null) return;
    event.preventDefault();
    setLeftWidth(Math.max(32, Math.min(68, next)));
  };
  if (!attempt) return <div className="center-message">{error ? <><p className="error-text" role="alert">{error}</p><button className="button primary" onClick={() => setLoadRevision((value) => value + 1)}>TRY AGAIN</button></> : 'Loading answer review…'}</div>;
  if (!question) return <div className="center-message"><div>
    <p>{error || 'Answer review is unavailable for this attempt.'}</p>
    <Link to={`/results/${attempt.id}`}>Back to results</Link>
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
  const filterTrigger = <button ref={filterTriggerRef} aria-haspopup="listbox" aria-expanded={filterOpen}
    aria-controls="review-result-filter" className={filter ? 'active' : ''} onClick={() => setFilterOpen((value) => !value)}>
    Filters ({filter ? 1 : 0})<ChevronDown size={13} />
  </button>;
  const filterList = filterOpen && <div id="review-result-filter" className="review-filter-popover" role="listbox" aria-label="Filters">
    <strong>{drawerOpen ? 'Select' : 'Filters'}</strong>
    {filterOptions.map(([value, label]) => {
      if (drawerOpen && value === 'not-reviewed') return null;
      const count = filterCounts[value];
      const selected = filter === value;
      return <button role="option" aria-selected={selected} key={value} disabled={count === 0}
        className={selected ? 'selected' : ''} onClick={() => applyFilter(drawerOpen && selected ? null : value)}>
        <span>{label}</span>{value !== 'over-time' && <small>{count}</small>}
      </button>;
    })}
    {(!drawerOpen || filter === 'not-reviewed') &&
      <button className="review-filter-clear" disabled={!filter} onClick={() => applyFilter(null)}>Clear filters</button>}
  </div>;
  return <div ref={screenRef} className={expanded ? 'review-screen review-expanded' : 'review-screen'}>
    <header className="review-topbar"><div className="review-session-mark" data-review-session-mark role="img" aria-label="Review session status"><span aria-hidden="true"><Clock3 size={16} /><i /></span><ChevronRight className="review-session-chevron" size={12} aria-hidden="true" /></div><div className="review-top-actions"><button disabled aria-label="Help unavailable in review"><CircleHelp size={17} /></button><button disabled aria-label="Saved items unavailable in review"><Bookmark size={17} /></button><button disabled aria-label="Notifications unavailable in review"><Bell size={17} className="red-icon" /></button><button disabled className="review-account-control" aria-label="Account menu unavailable in review"><span><b>Evaluation User</b><small>Student</small></span><ChevronRight size={13} /></button></div></header>
    <aside className="review-icon-rail" aria-label="Compact navigation"><Link aria-label="Home" to="/"><ShellHomeIcon /></Link><Link aria-label="Calendar" to="/ucat/calendar"><ShellCalendarIcon /></Link><Link aria-label="Chat with Mai" to="/ucat/chatbot"><ShellChatIcon /></Link><Link aria-label="Live Teaching" to="/teaching/classes/bookings"><ShellLiveTeachingIcon /></Link><Link aria-label="Learn" to="/ucat/learn"><ShellLearnIcon /></Link><Link aria-label="QBank" to="/ucat/qbank/practice/subtest"><ShellQBankIcon className="active" /></Link><Link aria-label="Analytics" to="/ucat/analytics/performance"><ShellAnalyticsIcon /></Link><Link aria-label="Skill Trainers" to="/ucat/skill-trainers"><ShellSkillTrainersIcon /></Link><Link aria-label="Interviews" to="/interviews"><ShellInterviewsIcon /></Link><button disabled aria-label="University admissions unavailable in review"><ShellUniversityIcon /></button><Link aria-label="Community" to="/community"><ShellCommunityIcon /></Link></aside>
    {error && <div className="save-error" role="alert">{error}</div>}
    <main className="review-main">
      <div className="review-heading" onKeyDown={(event) => {
        if (event.key === 'Escape' && filterOpen) { event.preventDefault(); closeFilter(); }
      }}>
        <div>
          <div className="breadcrumb"><Link to="/ucat/qbank/history">History</Link> / <Link aria-label="Back to results" to={`/results/${attempt.id}`}>{attempt.activityType === 'practice' ? 'Practice Review' : 'Mock Review'}</Link> / <span>{reviewTitle}</span></div>
          <Link className="review-mobile-back" aria-label="Back to results" to={`/results/${attempt.id}`}><ChevronLeft size={14} />{reviewTitle}</Link>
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
          <button onClick={() => setCalculatorOpen(true)} aria-label="Open calculator"><Calculator size={17} /></button>
        </div>
        <div>
          <button aria-expanded={notesOpen} aria-controls="review-notes-panel" onClick={() => setNotesOpen((value) => !value)}>My Notes</button>
          <span aria-hidden="true" />
          <button className="report-button" onClick={() => setReportOpen(true)}>Report</button>
          <button aria-label={expanded ? 'Exit fullscreen' : 'Enter fullscreen'} aria-pressed={expanded} aria-busy={fullscreenBusy} onClick={() => { void toggleFullscreen(); }}>{expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
        </div>
      </div>
      <div className="review-content" key={question.id}><section className="review-stimulus" style={{ width: `${leftWidth}%` }}>{question.stimulus ? question.stimulus.split('\n').map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>) : !question.table ? <div className="review-prompt-only"><Flag size={24} /><p>{question.category}</p></div> : null}{question.table && <ReviewTable question={question} />}<ReviewAssets attemptId={attempt.id} question={question} role="question" /></section><button className="review-divider" role="separator" aria-orientation="vertical" aria-valuemin={32} aria-valuemax={68} aria-valuenow={leftWidth} onPointerDown={drag} onKeyDown={resizeWithKeyboard} aria-label="Resize review columns"><span aria-hidden="true">Ⅱ</span></button><section className="review-answer" style={{ width: `${100 - leftWidth}%` }}><h2>{question.prompt}</h2><AnswerReview question={question} response={response} hideAnswers={hideAnswers} />{!hideAnswers && <ReviewExplanation attemptId={attempt.id} question={question} response={response} onAskMai={() => setMaiOpen(true)} />}<div className="review-metadata"><h3>Timing</h3><div><span>My Timing<strong>Unavailable</strong></span><span>Fixture Average<strong>Unavailable</strong></span></div><h3>Why do you think you made a mistake?</h3><select value={meta?.mistakeReason ?? ''} onChange={(event) => saveMeta({ mistakeReason: event.target.value })}><option value="">Select</option><option>Misread the question</option><option>Knowledge gap</option><option>Ran out of time</option><option>Calculation error</option></select></div></section></div>
      <ReviewPagination position={filteredPosition} indexes={filteredIndexes} go={go}
        unanswered={(value) => !hideAnswers && reviewState(review[value], attempt.responses[review[value].id]) === 'unanswered'} />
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
    {notesOpen && <NotesPanel key={question.id} initial={meta?.note ?? ''} onClose={() => setNotesOpen(false)} onSave={(note) => saveMeta({ note })} />}
    {calculatorOpen && <CalculatorPanel onClose={() => setCalculatorOpen(false)} />}
    {reportOpen && <InfoModal title="Report a question" onClose={() => setReportOpen(false)}>External reporting is unavailable in this isolated Phase 1 rehearsal. No report has been sent.</InfoModal>}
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
    <button disabled={position <= 0} onClick={() => step(position - 1)}><ArrowLeft size={12} aria-hidden="true" />PREV</button>
    <div ref={railRef} role="group" aria-label="Question numbers" onKeyDown={moveFocus}
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) revealNumber(event.currentTarget, event.target);
      }}>
      {indexes.map((value) => <button key={value} aria-current={value === selected ? 'page' : undefined}
        className={value === selected ? 'selected' : unanswered(value) ? 'unanswered' : ''}
        onClick={() => go(value)}>{value + 1}</button>)}
    </div>
    <button disabled={position < 0 || position === last} onClick={() => step(position + 1)}>NEXT<ArrowRight size={12} aria-hidden="true" /></button>
  </footer>;
}

function mergeAttemptUpdate(current: Attempt | null, updated: Attempt, bookmarkIntents: Map<string, BookmarkIntent>) {
  if (!current || current.id !== updated.id) return current;
  const reviewMeta = { ...updated.reviewMeta };
  for (const [questionId, intent] of bookmarkIntents) {
    reviewMeta[questionId] = { ...reviewMeta[questionId], bookmarked: intent.desired };
  }
  return { ...updated, questions: current.questions, review: current.review, reviewMeta };
}

function AnswerReview({ question, response, hideAnswers }: { question: ReviewQuestion; response?: ResponseValue; hideAnswers: boolean }) {
  if (question.renderer === 'yesno' && question.statements) {
    const values = typeof response === 'object' ? response : {};
    const correct = typeof question.correct === 'object' ? question.correct : {};
    return <div className="review-statements">{question.statements.map((statement) => {
      const statementExplanation = question.statementExplanations?.[statement.id]?.trim();
      return <div className="review-statement" key={statement.id}>
        <strong>{statement.text}</strong>
        <div>{['Yes', 'No'].map((value) => <span className={values[statement.id] === value ? 'chosen' : ''} key={value}><i />{value}{!hideAnswers && correct[statement.id] === value && <b>Correct Answer</b>}</span>)}</div>
        {!hideAnswers && <>
          {values[statement.id]
            ? <p className={values[statement.id] === correct[statement.id] ? 'correct-feedback' : 'incorrect-feedback'}>{values[statement.id] === correct[statement.id] ? 'You answered correctly' : `You selected ${values[statement.id]}`}</p>
            : <p className="incorrect-feedback unanswered-statement-feedback">You did not answer the question</p>}
          {statementExplanation && <><h4>Explanation:</h4><p>{statementExplanation}</p></>}
        </>}
      </div>;
    })}</div>;
  }
  const correct = typeof question.correct === 'string' ? question.correct : '';
  return <div className="review-options">{question.options?.map((option) => {
    const chosen = response === option.id;
    const incorrectlyChosen = chosen && response !== correct;
    return <div className={`review-option ${chosen ? 'chosen' : ''}`} key={option.id}>
      <i />
      <span className="review-option-copy">
        <span>{option.id}. {option.text}</span>
        {!hideAnswers && incorrectlyChosen && <b className="your-answer-badge">Your Answer</b>}
        {!hideAnswers && correct === option.id && <b className="correct-answer-badge">Correct Answer</b>}
      </span>
      {!hideAnswers && question.polls && <em><small style={{ width: `${question.polls[option.id] ?? 0}%` }} />{question.polls[option.id] ?? 0}%</em>}
    </div>;
  })}</div>;
}

function ReviewExplanation({ attemptId, question, response, onAskMai }: { attemptId: string; question: ReviewQuestion; response?: ResponseValue; onAskMai: () => void }) {
  const correct = typeof question.correct === 'string' ? question.correct : null;
  const outcome = reviewState(question, response);
  const state = outcome === 'unanswered' ? 'You did not answer the question' : outcome === 'correct' ? 'You answered correctly' : outcome === 'partial' ? 'Your answer was partially correct' : 'Your answer was incorrect';
  const feedbackClass = outcome === 'correct' ? 'correct-feedback' : outcome === 'partial' ? 'partial-feedback' : 'incorrect-feedback';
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

function reviewState(question: ReviewQuestion | undefined, response: ResponseValue | undefined): ReviewOutcome {
  return question ? responseOutcome(question, response).state : 'unanswered';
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

function NotesPanel({ initial, onClose, onSave }: { initial: string; onClose: () => void; onSave: (note: string) => Promise<boolean> }) {
  const [note, setNote] = useState(initial);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);
  const textarea = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    mountedRef.current = true;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    textarea.current?.focus();
    return () => {
      mountedRef.current = false;
      if (returnFocus?.isConnected) returnFocus.focus();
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
  return <aside id="review-notes-panel" className="notes-panel" aria-label="My Notes" aria-busy={saving} onKeyDown={(event) => { if (event.key === 'Escape' && !savingRef.current) { event.preventDefault(); onClose(); } }}><header><strong>My Notes</strong><button disabled={saving} onClick={onClose} aria-label="Close notes">×</button></header><textarea ref={textarea} disabled={saving} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note for this question" /><button className="button primary" disabled={saving} onClick={() => { void save(); }}>{saving ? 'SAVING…' : 'ADD NOTE'}</button></aside>;
}
