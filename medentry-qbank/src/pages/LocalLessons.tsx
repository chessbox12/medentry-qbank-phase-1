import { useEffect, useState } from 'react';
import { Bookmark, Check, ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { admissionsBooks } from '../admissions';
import '../styles/local-lessons.css';

type Activity = readonly [label: string, path: string];
type Reading = readonly [idea: string, exercise: string, takeaway: string, activity?: Activity];
type Topic = readonly [slug: string, title: string, minutes: number, reading?: Reading];
type Course = { label: string; title: string; topics: Topic[] };

export const guideSlug = 'using-the-practice-section';
export const guideTitle = 'Using the Practice Section';
export const guidePath = '/ucat/learn/' + guideSlug + '/';

// Catalogue labels only. No lesson content, signed media URLs or account state.
const topics = [
  ['introduction-welcome', 'Introduction & Welcome', 16],
  ['ucat-what-why-how', 'UCAT: What, Why and How', 26],
  ['ucat-structure-timing-scoring', 'UCAT Structure, Timing and Scoring', 36],
  ['how-the-ucat-is-different', 'How the UCAT is different', 22],
  ['why-some-people-dont-test-well', 'Why some people don’t "test well"', 12],
  ['what-it-takes-to-beat-the-ucat', 'What it takes to beat the UCAT', 16],
  ['ucat-preparation-strategies', 'UCAT Preparation Strategies', 13],
  ['how-to-use-the-learn-section', 'How to use the Learn Section', 14],
  [guideSlug, guideTitle, 24],
  ['how-to-gain-the-most-from-your-practice-attempts', 'How to gain the most from your practice attempts', 35],
  ['ucat-preparation-pitfalls', 'UCAT Preparation Pitfalls', 12],
  ['creating-a-ucat-preparation-plan', 'Creating a UCAT Preparation Plan', 38],
  ['stress-management-5-2', 'Stress Management', 26],
  ['managing-lack-of-motivation-and-procrastination', 'Managing Lack of Motivation and Procrastination', 30],
  ['dealing-with-disappointing-scores-and-score-plateaus', 'Dealing With Disappointing Scores and Score Plateaus', 31],
] as const;

export const practiceLessons = [
  ['Video', 'Learning objectives', 1],
  ['Video', 'Practice section overview', 1],
  ['Video', 'How to use questions and subtest mocks', 4],
  ['Video', 'How to use full mocks', 4],
  ['Reading', '‘Train like you fight’', 2],
  ['Video', 'Do not be intimidated', 4],
  ['Reading', 'Tips for scheduling full mocks', 7],
  ['Video', 'Summary', 1],
] as const;

const practice = ['Open Practice', '/ucat/qbank/practice/subtest'] as const;
const history = ['Open History', '/ucat/qbank/history'] as const;
const calendar = ['Plan a session', '/ucat/calendar'] as const;
const errors = ['Open Error Log', '/ucat/analytics/error-log'] as const;
const progress = ['View Performance', '/ucat/analytics/performance'] as const;
const trainer = (name: string): Activity => ['Open trainer', '/ucat/skill-trainers/' + name + '-trainer'];

// Original short exercises. Catalogue durations on existing subjects describe the full course.
export const foundation: Record<string, Reading> = {
  introduction: [
    'Use Learn to choose a method, a trainer to practise one skill and the question bank to test it in context.',
    'If you keep finding the right paragraph but choosing the wrong answer, which skill should you work on?',
    'Practise inference. The problem is deciding what the evidence supports once you have found it.', trainer('inference')],
  'introduction-welcome': [
    'Choose one skill you want to improve this week. Make the goal observable so you can tell whether practice helps.',
    'Turn “get better at maths” into a goal for one session.',
    'For example, estimate each answer before entering numbers for ten calculations. Count any decimal errors at the end.', trainer('arithmetic')],
  'ucat-what-why-how': [
    'A reasoning task asks you to work with information supplied in the question. Read the instructions before applying a familiar rule.',
    'A passage says a museum closes on Mondays. You visited on a public holiday Monday last year. Which evidence should you use to answer a passage question?',
    'Use the passage. A personal experience could involve a different year, an exception or a different museum.', trainer('inference')],
  'ucat-structure-timing-scoring': [
    'Track correct responses, attempts and elapsed time together. A percentage without a denominator hides skipped questions.',
    'You got 12 of 15 attempted questions right in a set of 20 equally weighted questions. Compare accuracy on attempts with accuracy across the set.',
    'The rates are 80% and 60%. These are raw practice results. Neither is a scaled score or a percentile.', progress],
  'how-the-ucat-is-different': [
    'Reading time is part of solving a problem. A long passage sometimes contains a detail that answers several related items.',
    'After reading a short paragraph, name the claim, its evidence and any exception without looking back.',
    'Check your summary against the original. Keep qualifiers such as “usually” and “only” in the summary.', trainer('speed-reading')],
  'why-some-people-dont-test-well': [
    'Distinguish misunderstandings from problems that appear only under time pressure.',
    'Retry one missed question untimed before reading the explanation. Record exactly where your approach changed.',
    'A correct retry may point to pacing or attention. A repeated error gives you a specific method to revisit.', history],
  'what-it-takes-to-beat-the-ucat': [
    'A useful routine has a stopping point. Decide when to move on from an expensive question and come back later.',
    'Identify which part of your last difficult item used most of your time.',
    'If finding the relevant information took longer than solving the problem, practise scanning a fresh passage.', trainer('keyword-scanning')],
  'ucat-preparation-strategies': [
    'Alternate focused practice with mixed sets. A mixed set tests whether you can recognise which method to use.',
    'Choose a familiar skill and one you often avoid. Schedule one short session on each.',
    'At the next mixed session, note whether the second skill is easier to recognise and start.', calendar],
  'how-to-use-the-learn-section': [
    'Open a module, select a topic and use the lesson list to move through it. On small screens, the round list button opens the index.',
    'Save this guide, add a note about what you want to practise and open My Library.',
    'Choose Guide in the Type filter to see saved lessons separately from question reviews.', ['My Library', '/library/bookmarks?type=guide']],
  'how-to-gain-the-most-from-your-practice-attempts': [
    'Return to a completed attempt in History. Retry missed questions before opening explanations, then compare your reasoning with the review.',
    'For each miss, write the first point at which you went wrong. What would have prevented that error?',
    'A note such as “check the units on the vertical axis” gives you an action for the next set. Revisit the saved question later.', history],
  'ucat-preparation-pitfalls': [
    'Repeating the same items can make recall look like improvement. Use unseen examples to check your method.',
    'Find a question you answered correctly but guessed. Explain why every alternative fails.',
    'If two alternatives still seem plausible, review the supporting evidence and practise that distinction on another item.', history],
  'creating-a-ucat-preparation-plan': [
    'Reserve time for feedback as well as questions. Separate a timed session and its review if a single block feels too long.',
    'Plan an exercise, a review and a later check on the same skill.',
    'Give the check a clear target, such as completing a short set without missing a negative qualifier.', calendar],
  'stress-management-5-2': [
    'Build a brief reset into your usual practice routine so it feels familiar when an item is difficult.',
    'Try pausing at a question boundary, relaxing your grip and reading the next task once before looking at its choices.',
    'Record whether that helped you start the next problem with a clear goal.', practice],
  'managing-lack-of-motivation-and-procrastination': [
    'Lower the effort needed to start. Specify where, when and what the first action will be.',
    'Replace “study tomorrow” with one concrete action you can begin in a minute.',
    'For example, open the error log after breakfast and choose one recurring error to practise.', errors],
  'dealing-with-disappointing-scores-and-score-plateaus': [
    'Compare sets with similar conditions. A change in question mix can hide improvements in a particular skill.',
    'Look at two recent sessions. Were they both timed, in the same subtest and roughly the same length?',
    'If the conditions differ, compare one repeated error pattern and test it on a new set before revising your plan.', progress],
};

export const courses: Record<string, Course> = {
  '57': { label: 'Module 1', title: 'Introduction & How to Prepare', topics: [...topics] },
  '58': { label: 'Module 2', title: 'Essential Strategies', topics: [
    ['pacing-and-flagging', 'Pacing and flagging', 2, [
      'Set a time checkpoint. If you are still setting up a difficult problem when you reach it, flag it and move forward.',
      'In a six-minute drill of twelve items, where would the halfway checkpoint fall at a steady pace?',
      'Three minutes for the first six items. Expect passages and multi-step problems to vary around that pace.', practice]],
    ['reviewing-errors', 'Reviewing errors', 2, [
      'Record the earliest error rather than every later consequence.',
      'You selected the wrong row, then calculated its total correctly. Which part should you practise?',
      'Practise matching labels to the question. Repeating the calculation alone leaves the original mistake in place.', errors]],
  ] },
  '59': { label: 'Module 3', title: 'Verbal Reasoning', topics: [
    ['drawing-inferences', 'Drawing inferences', 2, [
      'Separate a claim that must follow from one that merely could be true.',
      'Every Saturday tour is guided. A visitor took a guided tour. Must it have been Saturday?',
      'No. Tours on other days might also be guided. The day cannot be determined from this information.', trainer('inference')]],
    ['speed-reading-introduction-and-pitfalls', 'Speed reading introduction and pitfalls', 2, [
      'Read for the point of each paragraph. Slow down when the author changes direction or introduces a condition.',
      'Read “Attendance rose, although weekday visits fell.” Which trend would a hurried reader miss?',
      'The overall increase hides a weekday decline. The word “although” signals the contrast.', trainer('speed-reading')]],
    ['finding-keywords', 'Finding useful keywords', 2, [
      'Choose a distinctive anchor such as a name or year. Check every occurrence before drawing a conclusion.',
      'In a passage comparing several years, which is easier to find quickly, “results” or “2019”?',
      'The year is more distinctive. Read around it to confirm the measure and the comparison being made.', trainer('keyword-scanning')]],
  ] },
  '60': { label: 'Module 4', title: 'Decision Making', topics: [
    ['introduction-and-approach-to-syllogisms', 'Introduction and approach to syllogisms', 2, [
      'Represent each premise separately. To test a conclusion, try to find one case that obeys the premises but breaks the conclusion.',
      'Only members have keys. Lee is a member. Does Lee have a key?',
      'Membership is necessary for a key. A member without a key still satisfies the rule, so the conclusion is unsupported.', trainer('syllogisms')]],
    ['introduction-venn-diagram-basics', 'Venn diagram basics', 2, [
      'Start in the overlap. Subtract it from each group before adding the separate regions.',
      'Of 32 readers, 20 read fiction, 16 read essays and 8 read both. How many read neither?',
      'There are 12 fiction-only readers and 8 essay-only readers. Add 8 in both to get 28, leaving 4 in neither.', trainer('venn-diagram')]],
  ] },
  '61': { label: 'Module 5', title: 'Quantitative Reasoning', topics: [
    ['mental-maths-shortcuts', 'Mental maths shortcuts', 2, [
      'Split a difficult product into a nearby round product and a correction.',
      'Work out 49 × 18 without a calculator.',
      'Use 50 × 18 = 900, then subtract one group of 18 to get 882.', trainer('arithmetic')]],
    ['fractions', 'Fractions, percentages, decimals and ratios', 2, [
      'Name the whole before converting a part to a fraction or percentage.',
      'A team wins 9 of 24 games. Express its win rate as a simplified fraction and percentage.',
      'Divide by 3 to get 3/8. Each eighth is 12.5%, so three eighths is 37.5%. The ratio of wins to other results is 9 to 15.', trainer('graph-table')]],
    ['using-the-ucat-calculator-effectively', 'Using the UCAT calculator effectively', 2, [
      'Estimate first. Enter the calculation, then check the magnitude and the decimal point.',
      'You enter 16.5 × 4 and see 660. Does that fit the estimate?',
      'The result should be between 60 and 80. A misplaced decimal gives a result ten times too large. The exact result is 66.', trainer('numeric-keypad')]],
  ] },
  '63': { label: 'Module 6', title: 'Situational Judgement', topics: [
    ['identifying-the-issue', 'Identifying the issue', 2, [
      'Separate what the scenario confirms from what you infer about a person’s motives.',
      'A teammate misses a meeting. Which facts do you need before deciding how to respond?',
      'Check whether they received the invitation, whether they need support and which tasks now need cover.', practice]],
    ['judging-responses', 'Judging responses', 2, [
      'Evaluate each proposed action on its own merits. An action can help while leaving a second issue unresolved.',
      'A student corrects a mistake in a shared project but leaves the rest of the team using an earlier copy. What is missing?',
      'The correction helps. The team still needs the updated version and a clear description of the change.', practice]],
  ] },
  '64': { label: 'Module 7', title: 'The Lead Up & Test Day', topics: [
    ['the-final-week', 'The final week', 2, [
      'Use your error log to choose a short, familiar exercise. Leave room in the schedule for rest and practical arrangements.',
      'Write down two checks that would prevent a repeat of recent errors.',
      'Keep each check short enough to use during a question, such as “read the units” or “find the exception”.', errors]],
    ['test-day-checklist', 'Test day checklist', 2, [
      'Use your current booking confirmation to check the venue, time, arrival instructions and identification requirements.',
      'Work backwards from the arrival time and identify one backup travel option.',
      'Allow a buffer for delays. Check any changes against the latest instructions from the test provider.', calendar]],
  ] },
};

export const practiceReadings: Reading[] = [
  ['Choose an activity that matches your goal. Practice isolates a question type, a subtest rehearsal tests pacing and a full rehearsal helps you plan transitions.', 'You keep missing a particular type of calculation. Where would you start?', 'Begin with a short focused set and review the method before attempting a longer mixed set.', practice],
  ['Select a subtest, category and set length. Untimed work lets you test a method. Timed work shows whether you can apply it at pace.', 'Which mode would best reveal where a new method breaks down?', 'Start untimed and write down each step. Add a time limit after the steps are reliable.', practice],
  ['Use questions to learn a technique. A subtest rehearsal helps you see how it works alongside other question types.', 'You can solve one question type quickly in isolation. What should you check next?', 'Check how quickly you recognise it in a mixed set and how much time you spend switching methods.', ['View subtest rehearsals', '/ucat/qbank/subtest-mocks']],
  ['A full rehearsal gives you practice switching between sections. Plan time for the entire session and a separate review.', 'How can you tell whether fatigue affected accuracy?', 'Compare the opening and closing portions of similar sections. Check item difficulty and unanswered questions as well.', ['View full rehearsals', '/ucat/qbank/full-exam-mocks']],
  ['Use a realistic workspace and avoid interruptions during a timed set.', 'What would change if you paused after every question to read the explanation?', 'You would remove the need to manage time across the set. Save detailed feedback for the review.', practice],
  ['If a difficult question holds you up, preserve time for the others. Mark it for review and continue.', 'Which questions should you revisit first?', 'Start with items where you can name the next step. Save longer uncertain problems for any remaining time.', history],
  ['Schedule feedback before adding another full rehearsal. The aim is to apply what you learned in the first session.', 'Where would you put a targeted drill between two rehearsals?', 'After identifying a recurring error in the first review, leave time to practise it before the second rehearsal.', calendar],
  ['Pick one goal, choose a matching session, then review the first error made in each missed item.', 'What will you do differently in your next set?', 'Write down one action you can observe and check it against your next attempt.', history],
];

export const admissionsReadings: Record<keyof typeof admissionsBooks, Reading[]> = {
  introduction: [
    ['Admissions rules can vary by course, campus, pathway and year. Use this guide to organise your own checks.', 'What should you record alongside a deadline?', 'Keep the exact course, entry year, source and date you checked it. Confirm details again before submitting.'],
    ['Build a shortlist around what you want to learn and how you want to study.', 'Name three things that could distinguish two courses with similar titles.', 'Compare teaching format, placement locations and opportunities to explore your interests.'],
    ['Aptitude tasks sample reasoning in a particular format. Each program decides how it uses those results.', 'What is the difference between an eligibility requirement and a ranking factor?', 'Eligibility determines whether you can be considered. Ranking compares applicants who are eligible.'],
    ['Several organisations may handle testing, applications and interviews. Each can have its own deadline.', 'How could you avoid missing a separate application step?', 'Give each task its own checklist entry, due date and confirmation field.'],
    ['Begin with the exact entry pathway that applies to you.', 'List what you need to confirm before shortlisting a program.', 'Check prerequisites, entry pathway, test requirements, course duration, costs and location.'],
    ['Treat personal accounts from past students as prompts for questions. Rules can change between application cycles.', 'How could you test advice from a recent applicant?', 'Identify the exact claim and compare it with current course instructions for your pathway.'],
    ['Build a dental school shortlist using current course handbooks. Separate direct entry and graduate entry programs.', 'What columns would help you compare two programs?', 'Record the university, campus, degree, pathway, prerequisites, clinical training locations and closing date.'],
    ['A blog can help you explore student experience. Check the byline, dates and sources before relying on a claim.', 'A post lists a minimum score from a past year. How useful is it?', 'It describes a past cohort. Confirm current requirements in the course handbook.'],
    ['Review your shortlist and identify missing evidence.', 'Which task is both time-sensitive and outside your control?', 'Request documents or references early. Put a follow-up date on your calendar.', calendar],
  ],
  written: [
    ['Read the exact prompt and mark each action it asks you to take.', 'What changes when a prompt asks you to reflect rather than describe?', 'Include the effect of the experience on your thinking and what changed afterwards.'],
    ['A written application gives assessors a concrete account of your motivations and decisions.', 'How could you support the claim that you work well with others?', 'Describe a specific disagreement, how you listened and what the team changed as a result.'],
    ['Match each requested quality to an experience you can explain accurately.', 'How could you show initiative without overstating your role?', 'Identify what you noticed, the action you personally took and the help you needed. Credit collaborators.'],
    ['Draft with a clear structure. Give enough context to understand the problem, then describe your actions and learning.', 'Which sentence might you cut first in a short response?', 'Remove background detail that does not change the reader’s understanding of the decision.'],
    ['For a motivation question, connect one real experience to a particular aspect of the course.', 'What would make a statement about enjoying science more specific?', 'Explain one question you investigated and how the process shaped what you want to learn next.'],
    ['Respect privacy and proofread against the actual limit. Remove unnecessary names and identifying details.', 'What checks should come before submission?', 'Confirm the course, prompt, word or character count, file format and final version.'],
    ['Compare “I became more organised” with “After missing a handover, I started sharing a written task list before each meeting.”', 'Why is the second account easier to assess?', 'It connects a problem to a visible change in behaviour. Use an experience of your own in your application.'],
    ['Read your final answer aloud. Check that it sounds like you and directly answers the question.', 'Can you explain each example if asked about it in an interview?', 'Replace vague claims with details you can discuss honestly. Leave time to check the submission receipt.'],
  ],
};

type Saved = { note: string; bookmarked: boolean; updated: number };
const prefix = 'ucat.guide.v1:';
function readSaved(path: string): Saved {
  try {
    const value = JSON.parse(localStorage.getItem(prefix + path) ?? 'null');
    if (typeof value?.note === 'string' && typeof value.bookmarked === 'boolean' && Number.isFinite(value.updated)) return value;
  } catch { /* Storage can be unavailable on a shared browser. */ }
  return { note: '', bookmarked: false, updated: 0 };
}

export function savedGuides() {
  const items: { path: string; title: string; value: Saved }[] = [];
  // Resolve paths from the in-app catalogue only, never from saved content.
  const add = (path: string, title: string) => {
    const value = readSaved(path);
    if (value.note || value.bookmarked) items.push({ path, title, value });
  };
  for (const book of Object.values(admissionsBooks)) {
    book.lessons.forEach(([, title], i) => add(book.path + (i + 1), book.title + ' / ' + title));
  }
  add('/ucat/learn/introduction/1', 'Learning Curriculum Introduction');
  practiceLessons.forEach(([, title], i) => add(guidePath + (i + 1), guideTitle + ' / ' + title));
  for (const course of Object.values(courses)) {
    for (const [slug, title] of course.topics) {
      if (slug !== guideSlug) add('/ucat/learn/' + slug + '/1', course.label + ' / ' + title);
    }
  }
  return items.sort((a, b) => b.value.updated - a.value.updated);
}

export function LocalReading({ reading, path, previous, next, video }: {
  reading: Reading; path: string; previous?: string; next?: string; video: boolean;
}) {
  const [idea, exercise, takeaway, activity] = reading;
  const [saved, setSaved] = useState(() => readSaved(path));
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === prefix + path || !event.key) setSaved(readSaved(path));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [path]);
  const update = (change: Partial<Saved>) => {
    const fresh = readSaved(path);
    const value = { ...fresh, ...change, updated: Date.now() };
    try {
      if (!value.bookmarked && !value.note) localStorage.removeItem(prefix + path);
      else localStorage.setItem(prefix + path, JSON.stringify(value));
      setSaved(value);
      if (change.note !== undefined) setDraft(null);
      setStatus(change.note === undefined ? value.bookmarked ? 'Bookmark saved' : 'Bookmark removed' : value.note ? 'Note saved' : 'Note removed');
      window.dispatchEvent(new Event('ucat:library-change'));
    } catch { setStatus('Could not save on this device. Check your browser storage settings.'); }
  };
  return <>
    <article className="lesson-access local-reading">
      <small>{video ? 'Video topic · Study notes' : 'Reading'}</small>
      <p>{idea}</p>
      <strong>Try it</strong>
      <p>{exercise}</p>
      <details><summary>Show explanation</summary><p>{takeaway}</p></details>
      {activity && <Link to={activity[1]}>{activity[0]} <ChevronRight size={15} /></Link>}
    </article>
    <div className="lesson-actions">
      <button type="button" aria-label="Bookmark guide" aria-pressed={saved.bookmarked} onClick={() => update({ bookmarked: !saved.bookmarked })}>
        <Bookmark size={16} fill={saved.bookmarked ? 'currentColor' : 'none'} />Bookmark
      </button>
      <button type="button" aria-expanded={draft !== null} onClick={() => { setDraft(draft === null ? saved.note : null); setStatus(''); }}>
        <NotebookPen size={16} />{saved.note ? 'Edit note' : 'Add note'}
      </button>
      <Link to="/library/bookmarks?type=guide">My Library</Link>
    </div>
    {draft !== null && <div className="lesson-note">
      <textarea aria-label="Guide note" value={draft} rows={3} maxLength={3000} onChange={e => setDraft(e.target.value)} />
      <button type="button" disabled={!draft.trim() && !saved.note} onClick={() => update({ note: draft.trim() })}>
        <Check size={15} />{!draft.trim() && saved.note ? 'Remove note' : 'Save note'}</button>
      <button type="button" onClick={() => setDraft(null)}>Cancel</button>
    </div>}
    {status && <p className="lesson-status" role="status">{status}</p>}
    <nav className="lesson-actions lesson-pages" aria-label="Lesson navigation">
      {previous && <Link to={previous}><ChevronLeft size={15} />Previous lesson</Link>}
      {next && <Link to={next}>Next lesson<ChevronRight size={15} /></Link>}
    </nav>
  </>;
}
