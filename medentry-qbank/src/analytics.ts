import { readableReview } from '../server/practice-selection.js';
import { submittedQuestions } from './reviewSnapshot.js';
import { hasValidScore, responseOutcome } from './scoreIntegrity.js';
import type { ActivityType, Attempt, Section } from './types.js';

export type AnalyticsRow = {
  attemptId: string;
  label: string;
  activityType: ActivityType;
  date: string;
  /** Whole attempt duration, separate from the per-question visit clock. */
  questionSeconds?: number;
  durationSeconds: number | null;
  number: number;
  section: Section;
  category: string;
  earned: number;
  possible: number;
  outcome: 'correct' | 'incorrect' | 'partial' | 'unanswered';
  reason: string;
  bookmarked: boolean;
};

function localDay(value: string) {
  if (typeof value !== 'string') return NaN;
  const iso = /^(\d{4}-\d{2}-\d{2})(?:T|$)/.exec(value);
  if (!iso) return NaN;
  // Date.parse silently advances dates such as 31 April into the next month.
  const date = new Date(iso[1]);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso[1]) return NaN;
  // Bare dates denote a local calendar day. Timestamps retain their offset.
  return new Date(value === iso[1] ? value + 'T00:00:00' : value).setHours(0, 0, 0, 0);
}

export function inPeriod(date: string, days: number, now = new Date()): boolean {
  const day = localDay(date);
  const start = new Date(now);
  const today = start.setHours(0, 0, 0, 0);
  if (!Number.isInteger(days) || days < 0 || !Number.isFinite(day) || !Number.isFinite(today) || day > today) return false;
  if (!days) return true;
  if (days === 365) {
    // Exclude the anniversary. Leap day has no anniversary in a non-leap year.
    const month = start.getMonth();
    start.setFullYear(start.getFullYear() - 1);
    if (start.getMonth() === month) start.setDate(start.getDate() + 1);
  } else {
    start.setDate(start.getDate() - days + 1);
  }
  return day >= start.getTime();
}

export function analyticsRows(attempt: Attempt, visits: Record<string,number> = {}): AnalyticsRow[] {
  if (attempt?.status !== 'submitted' || !['practice', 'subtest', 'full'].includes(attempt.activityType)
    || typeof attempt.id !== 'string' || !attempt.id.trim() || typeof attempt.label !== 'string'
    || !attempt.submittedAt || !Number.isFinite(localDay(attempt.submittedAt))) return [];

  // Reject a damaged snapshot as a whole. Review links and aggregate scores
  // must refer to exactly the same questions in exactly the same order.
  const review = submittedQuestions(attempt);
  if (!review.length || !readableReview(review) || !hasValidScore(attempt.score, attempt)) return [];
  // Older Full Mocks cannot distinguish active section time from breaks.
  // Keep independently recorded visits even when the total is unavailable.
  const knownTiming = attempt.activityType !== 'full' || attempt.timingVersion === 1;
  const durationSeconds = knownTiming && Number.isSafeInteger(attempt.elapsedSeconds) && attempt.elapsedSeconds >= 0
    ? attempt.elapsedSeconds : null;
  const rows: AnalyticsRow[] = [];
  for (const [index, question] of review.entries()) {
    const { state, earned } = responseOutcome(question, attempt.responses[question.id]);
    if (state === 'unavailable') return [];
    const meta = attempt.reviewMeta?.[question.id];
    const ms = visits[question.id];
    rows.push({
      attemptId: attempt.id, label: attempt.label, activityType: attempt.activityType, date: attempt.submittedAt,
      ...(Number.isSafeInteger(ms) && ms >= 0 ? {questionSeconds:ms/1000} : {}),
      durationSeconds, number: index + 1, section: question.section, category: question.category, earned, possible: 1, outcome: state,
      reason: typeof meta?.mistakeReason === 'string' ? meta.mistakeReason : '',
      bookmarked: meta?.bookmarked === true,
    });
  }
  return rows;
}

export function performanceGuidance(rows: AnalyticsRow[], section: string | null, period: number) {
  const scope = section && ['VR','DM','QR','SJ'].includes(section) ? section : 'Overall';
  const days = [7,30,90,365].includes(period) ? period : 365;
  const selection = rows.filter(r=>inPeriod(r.date,days) &&
    (scope==='Overall' || r.section===(scope==='SJ'?'SJT':scope)));
  const title = scope+' · '+(days===365?'Last year':'Last '+days+' days');
  if(!selection.length) return {title,missed:false,reviewPath:null,
    text:'No completed questions in this view. Try one short practice set, then review each missed answer before repeating it.'};
  const losses=new Map<string,number>();
  let earned=0;
  for(const row of selection) {
    earned+=row.earned;
    const key=row.section+' · '+row.category;
    if(row.earned<1) losses.set(key,(losses.get(key)??0)+(1-row.earned));
  }
  const focus=[...losses].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const score=Math.round(100*earned/selection.length);
  const summary=score+'% accuracy across '+selection.length+(selection.length===1?' question.':' questions.');
  const focusSection=selection.find(r=>r.section+' · '+r.category===focus)?.section;
  const reviewPath=focusSection ? '/ucat/analytics/error-log?section='+focusSection+'&days='+days : null;
  return {title,missed:Boolean(focus),reviewPath,text:summary+(focus
    ? ' Start with '+focus+'. This topic accounts for the most missed marks in the selected period. Review your errors, then try a short set on that topic.'
    : ' You earned every mark in this selection. Try a timed mixed set to check your pacing.')};
}

function csvCell(value: string | number) {
  const text = String(value);
  // CSV quotes delimit values but do not prevent a spreadsheet evaluating a formula.
  const safe = /^[\s\p{Cf}]*[=+@\-＝＋＠－\t\r\n]/u.test(text) ? "'" + text : text;
  return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

export function analyticsCsv(rows: AnalyticsRow[]): string {
  const header = 'Date,Activity,Label,Question,Section,Category,Outcome,Earned,Possible,Bookmarked';
  const records = rows.map(row => [
    row.date, row.activityType, row.label, row.number, row.section, row.category,
    row.outcome, row.earned, row.possible, row.bookmarked ? 'Yes' : 'No',
  ].map(csvCell).join(','));
  return [header, ...records].join('\r\n') + '\r\n';
}
