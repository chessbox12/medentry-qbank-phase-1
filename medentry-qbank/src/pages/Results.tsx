import { useLayoutEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, Clock3, RotateCcw } from "lucide-react";
import { Link, Outlet, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { api } from "../api";
import { Shell, sectionNames } from "../components/Shell";
import { useAppState } from "../context";
import { hasValidScore, responseOutcome } from "../scoreIntegrity";
import type { Attempt } from "../types";
import { lastReviewQuestion } from "./Review";

// Both browser Back and the Review breadcrumb return to the selected view.
// Keep it only for this visit, separate from the saved review position.
type Grouping = [string | null, (attemptId: string | null) => void];

export function ResultsAndReview() {
  const grouping: Grouping = useState<string | null>(null);
  return <Outlet context={grouping} />;
}

export function Results() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { refresh } = useAppState();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState("");
  const [loadRevision, setLoadRevision] = useState(0);
  const [retryBusy, setRetryBusy] = useState(false);
  const [groupedAttempt, setGroupedAttempt] = useOutletContext<Grouping>();
  const view = groupedAttempt === id ? "unit" : "question";
  const chartRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    // A focused question may fall outside the chart when the window narrows.
    // Reveal it inside this scroller only, without moving the page vertically.
    const observer = new ResizeObserver(() => {
      const focused = chart.querySelector<HTMLAnchorElement>('a:focus');
      if (!focused) return;
      const item = focused.getBoundingClientRect();
      const left = chart.getBoundingClientRect().left + chart.clientLeft;
      const right = left + chart.clientWidth;
      if (item.left < left) chart.scrollLeft -= Math.ceil(left - item.left);
      else if (item.right > right) chart.scrollLeft += Math.ceil(item.right - right);
    });
    observer.observe(chart);
    return () => observer.disconnect();
  }, [attempt, view]);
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
  const score = hasValidScore(attempt.score, attempt) ? attempt.score : null;
  const legacyTiming = attempt.timingVersion !== 1;
  const percent = score?.possible
    ? Math.round((score.earned / score.possible) * 100)
    : score ? 0 : null;
  // Review indexes the submitted snapshot across all sections. A category,
  // passage or section can contain nonconsecutive positions in that array.
  const outcomes = (attempt.review ?? []).map((question, index) => {
    const result = responseOutcome(question, attempt.responses[question.id]);
    const number = index + 1;
    return {
      question, ...result, number,
      path: `/review/${attempt.id}/${number}`,
      summary: `Question ${number}: ${result.state === "partial" ? "partially correct" : result.state}`,
    };
  });
  // A passage can contain multiple categories, and a category can span
  // several passages. Ungrouped questions have no known shared unit.
  const units = Array.from(outcomes.reduce((groups, outcome, index) => {
    const { section, category, groupId, id } = outcome.question;
    const key = groupId ? `${section}:unit:${groupId}` : `${section}:question:${id}`;
    const current = groups.get(key) ?? {
      title: groupId ? `Unit ${groups.size + 1}` : `Question ${index + 1}`,
      section: sectionNames[section], categories: new Set<string>(), earned: 0, questions: [],
    };
    current.categories.add(category);
    current.earned += outcome.earned;
    current.questions.push(outcome);
    groups.set(key, current);
    return groups;
  }, new Map<string, { title: string; section: string; categories: Set<string>; earned: number; questions: typeof outcomes }>()).entries());
  // The grouped chart still has one target per submitted question. A shared
  // passage can span non-adjacent positions, so never renumber its links.
  const unitLabels = new Map<number, string>();
  if (view === "unit") {
    for (const [, unit] of units) {
      for (const outcome of unit.questions) {
        if (outcome.question.groupId) unitLabels.set(outcome.number, unit.title);
      }
    }
  }
  return (
    <Shell>
      <div className="page-card results-page">
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="breadcrumb"><Link to="/ucat/qbank/history">History</Link> / {attempt.label}</div>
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
                    ? sectionNames[attempt.section ?? "VR"]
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
            {score && attempt.activityType !== "full" &&
              score.incorrect + score.partial + score.unanswered > 0 && (
                <button className="retry-link" disabled={retryBusy} aria-busy={retryBusy} onClick={retry}>
                  <RotateCcw size={17} />
                  Retry Incorrect Questions
                </button>
              )}
          </aside>
          <section className="result-detail">
            <div className="segmented result-segment" role="group" aria-label="Results grouping">
              <button aria-pressed={view === "question"} className={view === "question" ? "selected" : ""} onClick={() => setGroupedAttempt(null)}>QUESTION</button>
              <button aria-pressed={view === "unit"} className={view === "unit" ? "selected" : ""} onClick={() => setGroupedAttempt(attempt.id)}>GROUP BY UNIT</button>
            </div>
            {outcomes.length ? <>
              <p className="timing-unavailable" id="timing-unavailable">
                Per-question timing is unavailable for Phase 1 fixtures.
              </p>
              <ol className="visually-hidden" id="question-outcome-summary">
                {outcomes.map((outcome) => <li key={outcome.question.id}>{outcome.summary}</li>)}
              </ol>
              <div
                className="timing-chart"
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
                  const label = unit ? `${unit} · ${outcome.summary}` : outcome.summary;
                  return (
                    <Link key={outcome.question.id} to={outcome.path}
                      title={label} aria-label={`Review ${label}`}>
                      <span className={outcome.state} aria-hidden="true" />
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
              </div>
            </> : <p className="result-unavailable" role="status">Question outcomes are unavailable for this attempt.</p>}
            <h2>Performance</h2>
            <div className="performance-row">
              <span>My Performance</span>
              <i>
                {percent === null
                  ? <span className="unavailable-bar">Unavailable</span>
                  : <b style={{ width: `${percent}%` }}>{percent}%</b>}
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
                    <span>{sectionNames[section]}</span>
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
                {score && units.length ? units.map(([key, unit]) => <div key={key}>
                  <Link className="unit-summary" to={unit.questions[0].path}>
                    <span>{unit.title}<small>{unit.section} · {Array.from(unit.categories).join(' / ')}</small></span>
                    <strong>{Number(unit.earned.toFixed(2))} / {unit.questions.length}</strong>
                  </Link>
                  {unit.questions.length > 1 && <div className="unit-questions" role="group" aria-label={unit.title}>
                    {unit.questions.map((outcome) => (
                      <Link key={outcome.question.id} to={outcome.path}
                        title={outcome.summary} aria-label={`Review ${outcome.summary}`}>{outcome.number}</Link>
                    ))}
                  </div>}
                </div>) : <p className="result-unavailable" role="status">Unit performance is unavailable for this attempt.</p>}
              </div>
            )}
          </section>
          <nav className="result-actions" aria-label="Next steps">
            {outcomes.length > 0 && <Link
              className="button primary wide"
              to={`/review/${attempt.id}/${lastReviewQuestion(attempt)}`}
            >
              REVIEW QUESTIONS
            </Link>}
            <button
              className="button outline wide"
              onClick={() => navigate("/ucat/qbank/practice/subtest")}
            >
              KEEP PRACTICING
            </button>
          </nav>
        </div>
      </div>
    </Shell>
  );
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
