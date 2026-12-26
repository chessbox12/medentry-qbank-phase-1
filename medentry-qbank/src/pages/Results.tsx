import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Clock3, RotateCcw } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { Shell, sectionNames } from "../components/Shell";
import { useAppState } from "../context";
import type { Attempt, ResponseValue, ReviewQuestion } from "../types";

export function Results() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { refresh } = useAppState();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState("");
  const [retryBusy, setRetryBusy] = useState(false);
  const [view, setView] = useState<"question" | "unit">("question");
  const load = useCallback(async () => {
    if (!id) return;
    try {
      const value = await api.attempt(id);
      if (value.status !== "submitted") {
        navigate(`/attempt/${value.id}`, { replace: true });
        return;
      }
      setAttempt(value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Result unavailable");
    }
  }, [id, navigate]);
  useEffect(() => {
    void load();
  }, [load]);
  const retry = async () => {
    if (!attempt) return;
    setRetryBusy(true); setError("");
    try {
      const next = await api.retry(attempt.id);
      await refresh();
      navigate(`/attempt/${next.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Incorrect questions could not be retried.");
    } finally { setRetryBusy(false); }
  };
  if (!attempt)
    return <div className="center-message">{error || "Loading result…"}</div>;
  const score = attempt.score!;
  const percent = score.possible
    ? Math.round((score.earned / score.possible) * 100)
    : 0;
  const outcomes = (attempt.review ?? []).map((question) => ({ question, ...responseOutcome(question, attempt.responses[question.id]) }));
  const units = Array.from(outcomes.reduce((groups, outcome) => {
    const key = `${sectionNames[outcome.question.section]} · ${outcome.question.category}`;
    const current = groups.get(key) ?? { earned: 0, possible: 0 };
    current.earned += outcome.earned;
    current.possible += 1;
    groups.set(key, current);
    return groups;
  }, new Map<string, { earned: number; possible: number }>()).entries());
  return (
    <Shell>
      <div className="page-card results-page">
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="breadcrumb">History / {attempt.label}</div>
        <h1>{attempt.label}</h1>
        <div className="results-layout">
          <aside className="attempt-summary">
            <h2>Attempt Details</h2>
            <div>
              <CalendarDays size={19} />
              <span>
                Date
                <strong>
                  {new Date(attempt.submittedAt!).toLocaleString("en-AU", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </strong>
              </span>
            </div>
            <div>
              <Clock3 size={20} />
              <span>
                Time Taken
                <strong>
                  {formatDuration(
                    attempt.elapsedSeconds ||
                      Math.max(
                        1,
                        Math.round(
                          (new Date(attempt.submittedAt!).getTime() -
                            new Date(attempt.createdAt).getTime()) /
                            1000,
                        ),
                      ),
                  )}
                </strong>
              </span>
            </div>
            <div>
              <CalendarDays size={19} />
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
                  {score.earned} / {score.possible}
                </strong>
              </span>
            </div>
            {attempt.activityType !== "full" &&
              score.incorrect + score.unanswered > 0 && (
                <button className="retry-link" disabled={retryBusy} onClick={retry}>
                  <RotateCcw size={17} />
                  Retry Incorrect Questions
                </button>
              )}
            <button
              className="button primary wide"
              onClick={() => navigate(`/review/${attempt.id}/1`)}
            >
              REVIEW QUESTIONS
            </button>
            <button
              className="button outline wide"
              onClick={() => navigate("/ucat/qbank/practice/subtest")}
            >
              KEEP PRACTICING
            </button>
          </aside>
          <section className="result-detail">
            <div className="segmented result-segment">
              <button className={view === "question" ? "selected" : ""} onClick={() => setView("question")}>QUESTION</button>
              <button className={view === "unit" ? "selected" : ""} onClick={() => setView("unit")}>GROUP BY UNIT</button>
            </div>
            {view === "question" ? <>
              <div className="outcome-chart-heading"><strong>Question outcomes</strong><span>Per-question timing is unavailable for Phase 1 fixtures.</span></div>
              <div className="timing-chart" aria-label="Per-question outcomes">
                {outcomes.map((outcome, index) => (
                  <div key={outcome.question.id} title={`Question ${index + 1}: ${outcome.state}`}>
                    <span className={outcome.state} />
                    <small>{index + 1}</small>
                  </div>
                ))}
              </div>
              <div className="chart-legend"><span className="correct-dot" />Correct <span className="partial-dot" />Partially Correct <span className="incorrect-dot" />Incorrect <span className="unanswered-dot" />Unanswered</div>
            </> : <div className="unit-breakdown"><h2>Performance by unit</h2>{units.map(([unit, value]) => <div key={unit}><span>{unit}</span><strong>{Number(value.earned.toFixed(2))} / {value.possible}</strong></div>)}</div>}
            <h2>Performance</h2>
            <div className="performance-row">
              <span>My Performance</span>
              <i>
                <b style={{ width: `${percent}%` }}>{percent}%</b>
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
            {attempt.activityType === "full" && (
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
          </section>
        </div>
      </div>
    </Shell>
  );
}

function responseOutcome(question: ReviewQuestion, response: ResponseValue | undefined) {
  if (response === undefined || response === "" || (typeof response === "object" && Object.keys(response).length === 0)) return { state: "unanswered" as const, earned: 0 };
  if (typeof question.correct === "string") return response === question.correct ? { state: "correct" as const, earned: 1 } : { state: "incorrect" as const, earned: 0 };
  if (typeof response !== "object") return { state: "incorrect" as const, earned: 0 };
  const correct = question.correct;
  const keys = Object.keys(correct);
  const hits = keys.filter((key) => response[key] === correct[key]).length;
  return hits === keys.length ? { state: "correct" as const, earned: 1 } : hits ? { state: "partial" as const, earned: hits / keys.length } : { state: "incorrect" as const, earned: 0 };
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${mins ? `${mins} min${mins === 1 ? "" : "s"}, ` : ""}${rest} second${rest === 1 ? "" : "s"}`;
}
