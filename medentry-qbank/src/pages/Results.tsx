import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Clock3, RotateCcw } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { Shell, sectionNames } from "../components/Shell";
import { useAppState } from "../context";
import type { Attempt } from "../types";

export function Results() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { refresh } = useAppState();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState("");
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
    const next = await api.retry(attempt.id);
    await refresh();
    navigate(`/attempt/${next.id}`);
  };
  if (!attempt)
    return <div className="center-message">{error || "Loading result…"}</div>;
  const score = attempt.score!;
  const percent = score.possible
    ? Math.round((score.earned / score.possible) * 100)
    : 0;
  return (
    <Shell>
      <div className="page-card results-page">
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
                Activity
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
                <button className="retry-link" onClick={retry}>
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
              <button className="selected">QUESTION</button>
              <button>GROUP BY UNIT</button>
            </div>
            <div
              className="timing-chart"
              aria-label="Per-question performance chart"
            >
              {Array.from({ length: score.possible }, (_, index) => (
                <div key={index}>
                  <span style={{ height: `${20 + ((index * 17) % 70)}px` }} />
                  <small>{index + 1}</small>
                </div>
              ))}
            </div>
            <div className="chart-legend">
              <span className="correct-dot" />
              Correct <span className="partial-dot" />
              Partially Correct <span className="incorrect-dot" />
              Incorrect <span className="average-dot" />
              Average Time
            </div>
            <h2>Performance</h2>
            <div className="performance-row">
              <span>My Performance</span>
              <i>
                <b style={{ width: `${percent}%` }}>{percent}%</b>
              </i>
            </div>
            <div className="performance-row">
              <span>Average</span>
              <i>
                <b className="average" style={{ width: "53%" }}>
                  Unavailable
                </b>
              </i>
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

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${mins ? `${mins} min${mins === 1 ? "" : "s"}, ` : ""}${rest} second${rest === 1 ? "" : "s"}`;
}
