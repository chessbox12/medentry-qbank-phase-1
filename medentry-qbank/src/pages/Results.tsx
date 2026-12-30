import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, Clock3, RotateCcw } from "lucide-react";
import { Link, Outlet, useLocation, useNavigate, useNavigationType, useOutletContext, useParams } from "react-router-dom";
import { api } from "../api";
import { Shell, sectionNames } from "../components/Shell";
import { useAppState } from "../context";
import { canPracticeAgain, continuationPath } from "../practiceContinuation";
import { submittedQuestions } from "../reviewSnapshot";
import { displayDuration, readDurations } from "../questionTiming";
import { hasValidScore, responseOutcome, validResponseMap, validSection } from "../scoreIntegrity";
import type { Attempt } from "../types";
import { createReviewPositions, historyForReview } from "./Review";
import { historyDestination } from "../historyReturn";

// Both browser Back and the Review breadcrumb return to the selected view.
// Keep it only for this visit, separate from the saved review position.
type ReviewOrigin = { attemptId: string; link?: string; grouped: boolean };
type ReviewVisit = {
  groupedAttempt: string | null;
  setGroupedAttempt: (attemptId: string | null) => void;
  positions: ReturnType<typeof createReviewPositions>;
  rememberOrigin: (key: string, origin: ReviewOrigin) => void;
  readOrigin: (key: string) => ReviewOrigin | undefined;
};

export function ResultsAndReview() {
  const [groupedAttempt, setGroupedAttempt] = useState<string | null>(null);
  const [positions] = useState(createReviewPositions);
  // A breadcrumb pushes another Results entry for the same attempt. Back
  // and Forward can revisit either entry repeatedly before leaving Review.
  const origins = useRef(new Map<string, ReviewOrigin>());
  const rememberOrigin = useCallback((key: string, origin: ReviewOrigin) => {
    origins.current.set(key, origin);
  }, []);
  const readOrigin = useCallback((key: string) => origins.current.get(key), []);
  return <Outlet context={{ groupedAttempt, setGroupedAttempt, positions, rememberOrigin, readOrigin }} />;
}

function revealOutcome(chart: HTMLElement, link: HTMLAnchorElement) {
  const item = link.getBoundingClientRect();
  const plot = chart.getBoundingClientRect();
  const left = plot.left + chart.clientLeft;
  // clientWidth rounds to whole pixels. A fractional grid column can end
  // before that edge, clipping the restored mark after browser Back.
  const right = Math.min(plot.right, left + chart.clientWidth);
  if (item.left < left) chart.scrollLeft -= Math.ceil(left - item.left);
  else if (item.right > right) chart.scrollLeft += Math.ceil(item.right - right);
}

function revealReturnLink(link: HTMLElement) {
  const header = link.closest('.app-shell')?.querySelector(':scope > .topbar');
  const top = (header?.getBoundingClientRect().bottom ?? 0) + 8;
  const bottom = document.documentElement.clientHeight - 8;
  const item = link.getBoundingClientRect();
  const shift = item.height > bottom - top
    ? (item.top + item.bottom - top - bottom) / 2
    : item.top < top ? Math.floor(item.top - top) : Math.max(0, Math.ceil(item.bottom - bottom));
  if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
}

export function Results() {
  const { id } = useParams();
  const { key, state } = useLocation();
  const navigation = useNavigationType();
  const navigate = useNavigate();
  const { refresh, data, error: availabilityError } = useAppState();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState("");
  const [loadRevision, setLoadRevision] = useState(0);
  const [retryBusy, setRetryBusy] = useState(false);
  const { groupedAttempt, setGroupedAttempt, positions, rememberOrigin, readOrigin } = useOutletContext<ReviewVisit>();
  const restoredKey = useRef<string | null>(null);
  const view = groupedAttempt === id ? "unit" : "question";
  const chartRef = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const chart = chartRef.current;
    const saved = readOrigin(key);
    const origin = navigation === 'POP' && restoredKey.current !== key ? saved : undefined;
    if (origin && origin.attemptId === id && origin.grouped !== (view === 'unit')) {
      setGroupedAttempt(origin.grouped ? origin.attemptId : null);
      return;
    }
    if (!attempt || attempt.id !== id) {
      if (!origin?.link) return;
      // If the user moves on while the saved attempt loads, do not steal
      // focus or move the viewport when its response eventually arrives.
      const cancel = () => { restoredKey.current = key; };
      const listeners = new AbortController();
      for (const name of ['keydown', 'pointerdown', 'touchstart', 'wheel']) {
        window.addEventListener(name, cancel, { capture: true, passive: true, signal: listeners.signal });
      }
      return () => listeners.abort();
    }
    // A breadcrumb entry can be revisited without any clicks on that page.
    // Capture its inherited grouping before another entry can change it.
    if (!saved) rememberOrigin(key, { attemptId: attempt.id, grouped: view === 'unit' });
    restoredKey.current = key;
    if (!chart) return;
    // Overlay scrollbars can intercept clicks on numbers even when the
    // browser reports zero scrollbar height. Measure after a bank or font
    // change as well as resizing. Only the overflowing plot needs clearance.
    const measure = () => {
      // One slot per submitted question, irrespective of which axis ticks
      // fit. A 30px tick pitch reproduces 1,3,... at 1280px and 1,6,...
      // at 390px on a 36-question set. Re-evaluate on sidebar resize too.
      if (chart.hasAttribute("data-fit") && chart.firstElementChild) {
        const slot = chart.firstElementChild.getBoundingClientRect().width;
        const stride = Math.max(1, Math.ceil(30 / Math.max(slot, 1)));
        Array.from(chart.children).forEach((link, index) => {
          link.toggleAttribute("data-tick", index % stride === 0);
        });
      }
      chart.toggleAttribute("data-scrollable", chart.scrollWidth > chart.clientWidth);
      const focused = chart.querySelector<HTMLAnchorElement>('a:focus');
      if (focused) revealOutcome(chart, focused);
    };
    measure();
    // Restore once, after the scrollbar clearance and all grouped rows
    // have been laid out. Do not re-scroll on a resize or breadcrumb visit.
    if (origin?.link && origin.attemptId === id) {
      const link = results.current?.querySelector<HTMLAnchorElement>(`[data-review-link="${origin.link}"]`);
      if (link) {
        link.focus({ preventScroll: true });
        if (chart.contains(link)) revealOutcome(chart, link);
        revealReturnLink(link);
      }
    }
    const observer = new ResizeObserver(measure);
    observer.observe(chart);
    if (chart.firstElementChild) observer.observe(chart.firstElementChild);
    return () => observer.disconnect();
  }, [attempt, id, key, navigation, readOrigin, rememberOrigin, setGroupedAttempt, view]);
  const retryLock = useRef(false);
  const retryOperation = useRef(0);
  const mountedRef = useRef(false);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      retryOperation.current += 1;
      retryLock.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    let current = true;
    retryOperation.current += 1;
    retryLock.current = false;
    setRetryBusy(false);
    setAttempt(null);
    setError("");
    if (!id) return () => { current = false; };
    void api.attempt(id).then((value) => {
      if (!current) return;
      if (value.status !== "submitted") {
        navigate(`/attempt/${value.id}`, { replace: true });
        return;
      }
      setAttempt(value);
    }).catch((cause: unknown) => {
      if (current) setError(cause instanceof Error ? cause.message : "Result unavailable");
    });
    return () => { current = false; };
  }, [id, loadRevision, navigate]);
  const retry = async () => {
    if (!attempt || retryLock.current) return;
    if (!hasValidScore(attempt.score, attempt) || attempt.score.correct === attempt.score.possible) return;
    if (!canPracticeAgain(attempt, availabilityError ? null : data)) return;
    const operation = ++retryOperation.current;
    retryLock.current = true;
    setRetryBusy(true); setError("");
    try {
      const next = await api.retry(attempt.id);
      if (!mountedRef.current || retryOperation.current !== operation) {
        void refresh().catch(() => undefined);
        return;
      }
      try { await refresh(); } catch { /* The destination loads the created retry directly. */ }
      if (!mountedRef.current || retryOperation.current !== operation) return;
      navigate(`/attempt/${next.id}`);
    } catch (cause) {
      if (mountedRef.current && retryOperation.current === operation) {
        setError(cause instanceof Error ? cause.message : "Incorrect questions could not be retried.");
      }
    } finally {
      if (retryOperation.current === operation) {
        retryLock.current = false;
        if (mountedRef.current) setRetryBusy(false);
      }
    }
  };
  if (!attempt) return <Shell><div className="page-card results-page"><div className="center-message">
    {error ? <><p className="error-text" role="alert">{error}</p><button className="button primary" onClick={() => setLoadRevision((value) => value + 1)}>TRY AGAIN</button></> : "Loading result…"}
  </div></div></Shell>;
  const selectGrouping = (grouped: boolean) => {
    // A manual switch supersedes the previous link even if the user goes
    // Forward to Review without opening a new mark.
    rememberOrigin(key, { attemptId: attempt.id, grouped });
    setGroupedAttempt(grouped ? attempt.id : null);
  };
  const score = hasValidScore(attempt.score, attempt) ? attempt.score : null;
  const retryAvailable = canPracticeAgain(attempt, availabilityError ? null : data);
  const subtest = attempt.activityType === 'subtest';
  const retryReason = !score || !retryAvailable ? 'Retry is unavailable for this saved attempt.'
    : score.correct === score.possible ? 'All questions were correct. There are no questions to retry.' : '';
  const legacyTiming = attempt.timingVersion !== 1;
  const times = readDurations(attempt.id);
  const percent = score?.possible
    ? Math.round((score.earned / score.possible) * 100)
    : score ? 0 : null;
  // Review indexes the submitted snapshot across all sections. A category,
  // passage or section can contain nonconsecutive positions in that array.
  const responses = validResponseMap(attempt.responses) ? attempt.responses : null;
  const outcomes = submittedQuestions(attempt).map((question, index) => {
    // Missing keys in a readable map are unanswered. A missing or damaged
    // map cannot establish which questions were answered.
    const result = responses ? responseOutcome(question, Object.hasOwn(responses, question.id) ? responses[question.id] : undefined)
      : { state: 'unavailable' as const, earned: 0 };
    const number = index + 1;
    return {
      question, ...result, number,
      path: `/review/${attempt.id}/${number}`,
      summary: `Question ${number}: ${result.state === "partial" ? "partially correct" : result.state}`,
    };
  });
  const peak = outcomes.reduce((longest, q) => Math.max(longest, times[q.question.id] ?? 0), 0);
  // A passage can contain multiple categories in historical snapshots. A category can span
  // several passages. Ungrouped questions have no known shared unit.
  const units = Array.from(outcomes.reduce((groups, outcome, index) => {
    const { section, category, groupId } = outcome.question;
    // Missing or malformed identifiers are not evidence of a shared
    // stimulus. In particular, two ungrouped QR tables can look identical.
    const grouped = validSection(section) && typeof groupId === 'string' && groupId.trim().length > 0;
    const key = grouped ? `${section}:unit:${groupId}` : `question:${index}`;
    const current = groups.get(key) ?? {
      grouped, title: grouped ? `Unit ${groups.size + 1}` : `Question ${index + 1}`,
      section: validSection(section) ? sectionNames[section] : 'Unavailable', categories: new Set<string>(), earned: 0, questions: [],
    };
    current.categories.add(typeof category === 'string' && category.trim() ? category : 'Category unavailable');
    current.earned += outcome.earned;
    current.questions.push(outcome);
    groups.set(key, current);
    return groups;
  }, new Map<string, { grouped: boolean; title: string; section: string; categories: Set<string>; earned: number; questions: typeof outcomes }>()).entries());
  // The grouped chart still has one target per submitted question. A shared
  // passage can span non-adjacent positions, so never renumber its links.
  const unitLabels = new Map<number, string>();
  if (view === "unit") {
    for (const [, unit] of units) {
      for (const outcome of unit.questions) {
        if (unit.grouped) unitLabels.set(outcome.number, unit.title);
      }
    }
  }
  return (
    <Shell>
      <div className="page-card results-page" ref={results} onClickCapture={event => {
        if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const link = (event.target as Element).closest<HTMLElement>('[data-review-link]')?.dataset.reviewLink;
        if (link) rememberOrigin(key, { attemptId: attempt.id, link, grouped: view === 'unit' });
      }}>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="breadcrumb"><Link state={state} to={historyDestination(state, attempt) ?? historyForReview(attempt)}>History</Link> / {attempt.label}</div>
        <h1>{attempt.label}</h1>
        <div className="results-layout">
          <aside className="attempt-summary">
            <h2>Attempt Details</h2>
            <div>
              <CalendarDays size={19} />
              <span>
                Date
                <strong>
                  {hasValidDate(attempt.submittedAt) ? new Date(attempt.submittedAt).toLocaleString("en-AU", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }) : "Unavailable"}
                </strong>
              </span>
            </div>
            <div>
              <Clock3 size={20} />
              <span>
                Time Taken
                <strong>
                  {legacyTiming
                    ? "Unavailable for this legacy attempt"
                    : hasValidElapsedSeconds(attempt.elapsedSeconds)
                      ? formatDuration(attempt.elapsedSeconds)
                      : "Unavailable"}
                </strong>
              </span>
            </div>
            <div>
              <BookOpen size={19} data-result-icon="subtest" />
              <span>
                {attempt.activityType === "practice" ? "Subtest" : "Activity"}
                <strong>
                  {attempt.activityType === "practice"
                    ? validSection(attempt.section) ? sectionNames[attempt.section] : 'Unavailable'
                    : attempt.label}
                </strong>
              </span>
            </div>
            <div>
              <CalendarDays size={19} />
              <span>
                Grade
                <strong>
                  {score ? `${score.earned} / ${score.possible}` : "Unavailable"}
                </strong>
              </span>
            </div>
            {score && attempt.activityType === "practice" &&
              score.incorrect + score.partial + score.unanswered > 0 && (retryAvailable ? (
                <div className="result-retry">
                  <RotateCcw size={20} aria-hidden="true" />
                  <button className="retry-link" disabled={retryBusy} aria-busy={retryBusy} onClick={retry}>
                    Retry Incorrect Questions
                  </button>
                </div>
              ) : <p className="result-unavailable" role="status">Retry is unavailable for this saved attempt.</p>)}
          </aside>
          <section className="result-detail">
            <div className="result-grouping" role="group" aria-label="Results grouping">
              <div className="segmented result-segment">
                <button aria-pressed={view === "question"} className={view === "question" ? "selected" : ""} onClick={() => selectGrouping(false)}>QUESTION</button>
                <button aria-pressed={view === "unit"} className={view === "unit" ? "selected" : ""} onClick={() => selectGrouping(true)}>GROUP BY UNIT</button>
              </div>
            </div>
            {outcomes.length ? <>
              <p className={peak ? 'timing-unavailable measured' : 'timing-unavailable'} id="timing-unavailable">
                {peak ? 'Time on questions · longest ' + displayDuration(peak) : attempt.bankVersion?.startsWith('phase1-fixtures-')
                  ? 'Per-question timing is unavailable for Phase 1 fixtures.'
                  : 'Per-question timing is unavailable for this attempt.'}
              </p>
              <ol className="visually-hidden" id="question-outcome-summary">
                {outcomes.map((outcome) => <li key={outcome.question.id}>{outcome.summary}</li>)}
              </ol>
              <div
                className="timing-chart"
                data-measured={peak ? '' : undefined}
                data-fit={attempt.activityType !== "full" && outcomes.length > 8 && outcomes.length <= 44 ? "" : undefined}
                ref={chartRef}
                role="group"
                tabIndex={0}
                onKeyDown={(event) => {
                  const chart = event.currentTarget;
                  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                  if (!['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
                  const links = Array.from(chart.querySelectorAll('a'));
                  const current = links.findIndex((link) => link === event.target);
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? links.length - 1
                    : current + (event.key === 'ArrowRight' ? 1 : -1);
                  event.preventDefault();
                  links[Math.max(0, Math.min(links.length - 1, next))]?.focus();
                }}
                aria-label="Per-question outcomes"
                aria-describedby="timing-unavailable question-outcome-summary"
              >
                {outcomes.map((outcome) => {
                  const unit = unitLabels.get(outcome.number);
                  const ms = times[outcome.question.id];
                  const duration = ms === undefined ? undefined : displayDuration(ms);
                  const label = unit ? `${unit} · ${outcome.summary}` : outcome.summary;
                  return (
                    <Link key={outcome.question.id} state={state} to={outcome.path} data-review-link={`mark-${outcome.number}`}
                      title={duration ? label + ' · ' + duration : label} aria-label={`Review ${label}`} data-duration={duration}
                      aria-description={duration ? 'Time on question ' + duration : undefined}>
                      <span className={outcome.state} aria-hidden="true" style={peak ? { height: ms ? 'max(4px, ' + ms * 85 / peak + '%)' : '2px' } : undefined} />
                      <small>{outcome.number}</small>
                    </Link>
                  );
                })}
              </div>
              <div className="chart-axis-label">Questions</div>
              <div className="chart-legend">
                <div><span className="correct-dot" />Correct</div>
                <div><span className="partial-dot" />Partially Correct</div>
                <div><span className="incorrect-dot" />Incorrect</div>
                <div><span className="unanswered-dot" />Unanswered</div>
                {outcomes.some(outcome => outcome.state === 'unavailable') &&
                  <div><span className="unavailable-dot" />Unavailable</div>}
              </div>
            </> : <p className="result-unavailable" role="status">Question outcomes are unavailable for this attempt.</p>}
            <h2>Performance</h2>
            <div className="performance-row">
              <span>My Performance</span>
              <i>
                {percent === null
                  ? <span className="unavailable-bar">Unavailable</span>
                  : <b className="performance-fill" style={{ width: `${percent}%` }}><span>{percent}%</span></b>}
              </i>
            </div>
            <div className="performance-row">
              <span>Average</span>
              <i><span className="unavailable-bar">Unavailable</span></i>
            </div>
            <p className="analytics-note">
            Cohort percentiles and official scaled marks are unavailable for
            this rehearsal.
            </p>
            {attempt.activityType === "full" && score && Object.keys(score.bySection).length > 0 && (
              <div className="section-breakdown">
                <h2>Section breakdown</h2>
                {Object.entries(score.bySection).map(([section, value]) => (
                  <div key={section}>
                    <span>{validSection(section) ? sectionNames[section] : 'Unavailable'}</span>
                    <strong>
                      {value.earned} / {value.possible}
                    </strong>
                  </div>
                ))}
              </div>
            )}
            {attempt.activityType === "full" && (!score || Object.keys(score.bySection).length === 0) && (
              <div className="section-breakdown"><h2>Section breakdown</h2><p className="result-unavailable" role="status">Section performance is unavailable for this attempt.</p></div>
            )}
            {view === "unit" && (
              <div className="unit-breakdown">
                <h2>Performance by unit</h2>
                {score && unitLabels.size < outcomes.length && <p className="result-unavailable" role="status">
                  {unitLabels.size ? 'Questions without a saved unit are listed separately.'
                    : 'Unit grouping is unavailable for this attempt. Each question is listed separately.'}
                </p>}
                {score && units.length ? units.map(([key, unit]) => <div key={key}>
                  <Link className="unit-summary" state={state} to={unit.questions[0].path} data-review-link={`unit-${unit.questions[0].number}`}>
                    <span>{unit.title}<small>{unit.section} · {Array.from(unit.categories).join(' / ')}</small></span>
                    <strong>{Number(unit.earned.toFixed(2))} / {unit.questions.length}</strong>
                  </Link>
                  {unit.questions.length > 1 && <div className="unit-questions" role="group" aria-label={unit.title}>
                    {unit.questions.map((outcome) => (
                      <Link key={outcome.question.id} state={state} to={outcome.path} data-review-link={`entry-${outcome.number}`}
                        title={outcome.summary} aria-label={`Review ${outcome.summary}`}>{outcome.number}</Link>
                    ))}
                  </div>}
                </div>) : <p className="result-unavailable" role="status">Unit performance is unavailable for this attempt.</p>}
              </div>
            )}
          </section>
          <nav className={subtest ? 'result-actions subtest-actions' : 'result-actions'} aria-label="Next steps">
            {outcomes.length > 0 && <Link
              className="button primary wide"
              data-review-link="resume"
              state={state}
              to={`/review/${attempt.id}/${positions.read(attempt)}`}
            >
              REVIEW QUESTIONS
            </Link>}
            {subtest ? <>
              <button className="button outline wide" disabled={retryBusy || !!retryReason} aria-busy={retryBusy}
                aria-describedby="subtest-retry-description" onClick={retry}>RETRY</button>
              <p id="subtest-retry-description" className={retryReason ? 'result-unavailable' : 'visually-hidden'}>
                {retryReason || 'Practise missed questions in a new untimed set.'}
              </p>
            </> : attempt.activityType === "practice" ? <PracticeContinuation key={attempt.id} attempt={attempt} /> : <button
              className="button outline wide"
              onClick={() => navigate("/ucat/qbank/practice/subtest")}
            >
              KEEP PRACTICING
            </button>}
          </nav>
        </div>
      </div>
    </Shell>
  );
}

function PracticeContinuation({ attempt }: { attempt: Attempt }) {
  const navigate = useNavigate();
  const { refresh } = useAppState();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const request = useRef(0);
  const [same, setSame] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLFormElement>(null);
  const menuId = useId();

  useLayoutEffect(() => {
    const panel = menu.current;
    if (!open || !panel) return;
    const stacked = window.matchMedia("(width < 640px)");
    const openedStacked = stacked.matches;
    let closing = false;
    const close = (restoreFocus: boolean) => {
      if (closing) return;
      closing = true;
      // A pending GO may finish before React commits the closed state.
      request.current++;
      setOpen(false);
      if (restoreFocus && trigger.current) {
        trigger.current.focus({ preventScroll: true });
        revealReturnLink(trigger.current);
      }
    };
    panel.querySelector<HTMLInputElement>("input:checked")?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) close(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    const reveal = () => {
      if (closing) return;
      // At the phone breakpoint the actions move below Performance.
      // Dismiss this panel, keeping the radio choice for the next open.
      if (stacked.matches !== openedStacked) close(true);
      else panel.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(panel);
    stacked.addEventListener("change", reveal);
    window.addEventListener("resize", reveal);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      request.current += 1;
      observer.disconnect();
      stacked.removeEventListener("change", reveal);
      window.removeEventListener("resize", reveal);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return <div ref={container} className="practice-continuation">
    <button className="button outline wide" aria-expanded={open} aria-controls={open ? menuId : undefined}
      aria-haspopup="dialog" ref={trigger} onClick={() => { setChecking(false); setUnavailable(false); setOpen(!open); }}>
      KEEP PRACTICING
    </button>
    {open && <form id={menuId} ref={menu} role="dialog" className="practice-continuation-menu" aria-label="Keep practicing"
      onSubmit={async event => {
        event.preventDefault();
        if (checking) return;
        const generation = ++request.current;
        setChecking(true);
        const fresh = await refresh().catch(() => null);
        if (generation !== request.current) return;
        setChecking(false);
        const path = continuationPath(attempt, fresh, same);
        if (path) navigate(path);
        else setUnavailable(true);
      }}>
      {[true, false].map(value => <label key={String(value)}>
        <input type="radio" name="question-type" checked={same === value}
          onChange={() => { request.current++; setChecking(false); setSame(value); setUnavailable(false); }} />
        {value ? "Same Question Type" : "Different Question Type"}
      </label>)}
      <button type="submit" aria-busy={checking} aria-disabled={checking}>GO</button>
      {unavailable && <p role="status">This question type is unavailable. Choose a different question type.</p>}
    </form>}
  </div>;
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${mins ? `${mins} min${mins === 1 ? "" : "s"}, ` : ""}${rest} second${rest === 1 ? "" : "s"}`;
}

function hasValidDate(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0 && Number.isFinite(Date.parse(value));
}

function hasValidElapsedSeconds(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}
