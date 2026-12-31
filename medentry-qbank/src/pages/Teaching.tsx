import { useState } from 'react';
import { Archive, BookOpen, CalendarPlus, ChevronRight, CircleHelp, Frown, GraduationCap,
  Info, MessagesSquare, Play, UsersRound, type LucideIcon } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Shell } from '../components/Shell';
import '../styles/teaching.css';
import '../styles/local-admissions.css';

const bank = '/interviews/interview-practice-bank';
const curriculum = '/interviews/interview-curriculum';
const lessonPath = '/ucat/interviews/module/';
const liveEvents = '/interviews/live-events';
const home = [
  [BookOpen, 'Learn', 'Interview Curriculum', 'interview-curriculum', 'Find out what interviewers listen for in an answer and practise responding to different types of questions.'],
  [Archive, 'Practice', 'Interview Practice Bank', 'interview-practice-bank', 'Choose your themes and timing, practise answering aloud and review your responses.'],
  [CalendarPlus, 'Develop', 'Live Teaching', 'live-events', 'Explore interview strategy sessions, university mock interviews, Bond training and Casper webinars.'],
  [UsersRound, 'Calibrate', 'Interview Tutoring', 'interview-tutoring', 'Prepare a session plan and decide which parts of your answers you want a tutor to review.'],
] as const;
const modules = [
  [81, 'How to Prepare for Your Interview'], [82, 'What Interviewers Are Looking For'],
  [83, 'Interview Technique'], [84, 'Characteristics of Effective Responses'], [85, 'Types of Interview'],
  [86, 'How to Approach Specific Questions & Themes'], [87, 'The Lead Up and Interview Day'],
  [38, 'Additional Resources'], [39, 'Casper Guide'], [88, 'Bond Psychometric Test (Updated)'],
] as const;
const lessons = [
  ['Getting started', 'Practise one question aloud. Listen to your opening sentence and decide whether it answers the question directly.', 'Write down a point where you hesitated. Revisit that point in your next practice session.'],
  ['Build a small set of examples', 'Choose moments when you helped a team, resolved a disagreement and recovered from a mistake. Include a detail that someone else in the room would remember.', 'Retell one example in ninety seconds. What did you personally change?'],
  ['Use observable evidence', 'Replace a general claim about your strengths with one decision, an action and the effect it had on someone else.', 'What would a teammate have seen you do?'],
  ['Spend your reading time wisely', 'Identify who you are in the scenario. Separate the facts you have from assumptions, then pick the first thing you need to ask.', 'Open your answer with a short explanation of your priorities.'],
  ['Make your reasoning easy to follow', 'State a position. Explain one reason, acknowledge a drawback and identify what evidence might lead you to revise the decision.', 'Could someone summarise your answer in one sentence?'],
  ['Adapt to the format', 'For a panel question, leave space for follow-up questions. In a role play, give the other person time to speak. At a new station, start with the information in front of you.', 'Try the same scenario as a discussion and then as a conversation.'],
  ['Change the focus', 'An ethics question can also test communication. Name each person affected and consider how you would explain your decision to each of them.', 'Which person would find your decision hardest to accept?'],
  ['Prepare for the day', 'Check the invitation for the start time, time zone, identification requirements and venue or video link. Rehearse your travel or device setup.', 'Make a backup plan for one realistic disruption.'],
  ['Review with a partner', 'Ask someone to note your first clear point and one phrase that was difficult to follow. Repeat the response after changing just that phrase.', 'What changed between the two answers?'],
  ['Practise a written judgement scenario', 'Write a short, conditional response to an ambiguous conflict. Say what you would clarify privately and how your response would change if someone were at immediate risk.', 'Which missing fact matters most to your decision?'],
  ['Reflect on work habits', 'Think of a time when your preferred way of working helped a group and another when it got in the way. Describe the difference between the two settings.', 'How could you recognise the need to adapt earlier?'],
] as const;
const progressKey = 'ucat.interview.lessons.v1';

function progress() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(progressKey) || '[]');
    return Array.isArray(saved) ? lessons.flatMap((_, index) => saved.includes(index) ? [index] : []) : [];
  } catch { return []; }
}
const events = [
  [CalendarPlus, "Dr Ray's Interview Strategy Session", 'events'],
  [MessagesSquare, 'University-Specific Live Mock Interviews', 'live-mock-interviews'],
  [UsersRound, 'Interview Tutoring', 'interview-tutoring'],
  [BookOpen, 'Bond Psychometric Test Training', 'psychometric-bookings'],
  [CircleHelp, 'University Specific Information', 'university-specific-information'],
  [BookOpen, 'Casper Webinar', 'casper'],
] as const;
const eventTopics = [
  'Prepare a short answer about your motivation and ask a practice partner to challenge one assumption. Revise the opening before trying it again.',
  'Use the interview invitation to check your format. Ask a partner to read a question, keep time and give feedback about one decision you explained.',
  '',
  'Reflect on teamwork, decision making and your response to change. Identify a concrete example of each.',
  'Compare the selection steps and interview instructions in each of your university invitations. Make a separate checklist for each course.',
  'Practise writing a response to a dilemma under a time limit. Consider other perspectives and leave time to reread your reasoning.',
];

function Badge({ icon: Icon, locked }: { icon: LucideIcon; locked?: boolean }) {
  return <span className={'teach-badge' + (locked ? ' is-locked' : '')}><Icon size={20} strokeWidth={1.5} aria-hidden /></span>;
}

function InterviewHome() {
  const [completed] = useState(progress);
  return <>
    <h1>Interviews</h1>
    <div className="interview-destination-grid">
      {home.map(([icon, category, title, slug, description]) => {
        const path = '/interviews/' + slug;
        const content = <>
          <div className="teach-row"><Badge icon={icon} />
            <div><span>{category}</span><h3>{title}</h3></div>
            <ChevronRight size={16} aria-hidden />
          </div>
          <p>{description}</p>
          {slug === 'interview-curriculum' &&
            <div className="teach-resource">
              <span>{completed.length} of {lessons.length} complete</span>
            </div>}
          {slug === 'live-events' && <small>View sessions</small>}
        </>;
        return <Link className="teach-card" key={slug} to={path}>{content}</Link>;
      })}
    </div>
  </>;
}

function Curriculum() {
  const [completed] = useState(progress);
  return <>
    <div className="teach-crumb"><Link to="/interviews">Interviews</Link> / Interview Curriculum</div>
    <h1>Interview Curriculum</h1>
    <p className="teach-access"><Info size={14} aria-hidden /> Original study exercises. Your progress stays in this browser.</p>
    <div className="teach-modules">
      <Link className="teach-card" to={lessonPath + 'intro'}>
        <div className="teach-row"><Badge icon={Play} /><div>Introduction<h3>Interview Curriculum</h3><span>{completed.includes(0) ? 'Complete' : '2 minutes'}</span></div></div>
      </Link>
      {modules.map(([id, title], i) => <Link key={id} className="teach-card" to={lessonPath + id}>
        <div className="teach-row"><Badge icon={GraduationCap} />
          <div>Module {i + 1}<h3>{title}</h3></div></div>
        <div className="teach-resource">{completed.includes(i + 1) ? 'Complete' : <ChevronRight size={14} />}</div>
      </Link>)}
    </div>
  </>;
}

function Lesson({ slug }: { slug: string }) {
  const [done, setDone] = useState(progress);
  const [error, setError] = useState(false);
  const ids = ['intro', ...modules.map(([id]) => String(id))];
  const index = ids.indexOf(slug);
  if (index < 0) return <Link to={curriculum}>Return to Interview Curriculum</Link>;
  const complete = done.includes(index);
  function toggle() {
    const next = complete ? done.filter(i => i !== index) : [...done, index];
    try {
      localStorage.setItem(progressKey, JSON.stringify(next));
      setDone(next);
      setError(false);
    } catch { setError(true); }
  }
  return <div className="admission-study">
    <div className="teach-crumb"><Link to={curriculum}>Interview Curriculum</Link> / {index ? 'Module ' + index : 'Introduction'}</div>
    <h1>{index ? modules[index - 1][1] : 'Interview Curriculum'}</h1>
    <article>
      <h2>{lessons[index][0]}</h2><p>{lessons[index][1]}</p>
      <h3>Try it yourself</h3><p>{lessons[index][2]}</p>
      <Link to={bank}>Open Interview Practice Bank</Link>
    </article>
    <div className="admission-actions">
      {index > 0 && <Link className="button" to={lessonPath + ids[index - 1]}>Previous</Link>}
      <button className="button" aria-pressed={complete} onClick={toggle}>{complete ? 'Mark incomplete' : 'Mark complete'}</button>
      <Link className="button primary" to={ids[index + 1] ? lessonPath + ids[index + 1] : curriculum}>{ids[index + 1] ? 'Next' : 'Back to curriculum'}</Link>
    </div>
    {error && <p role="alert">This browser could not save the change.</p>}
  </div>;
}

function InterviewEvents() {
  return <>
    <h1>Live Teaching</h1>
    <div className="teach-events">
      {events.map(([icon, title, slug]) => {
        const content = <><Badge icon={icon} /><h3>{title}</h3></>;
        const path = '/interviews/' + slug;
        return slug === 'interview-tutoring'
          ? <Link className="teach-card" key={slug} to={path}>{content}</Link>
          : <Link className="teach-card" key={slug} to={'/interviews/events/' + slug}>{content}</Link>;
      })}
    </div>
  </>;
}

function Plan({ title }: { title: string }) {
  const key = 'ucat.study-plan.' + title;
  const [saved, setSaved] = useState(() => {
    try { return localStorage.getItem(key) || ''; } catch { return ''; }
  });
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);
  function save(when: string) {
    try {
      if (when) localStorage.setItem(key, when);
      else localStorage.removeItem(key);
      setSaved(when);
      setError(false);
      setEditing(false);
    } catch { setError(true); }
  }
  return <div className="admission-plan">
    <p>Plan your own study time on this device. This does not reserve a place or enrol you.</p>
    {saved && <p role="status">Study session planned for <time dateTime={saved}>{new Date(saved).toLocaleString()}</time></p>}
    {editing ? <form className="admission-actions" onSubmit={e => {
      e.preventDefault();
      save(String(new FormData(e.currentTarget).get('when')));
    }}>
      <label>Session date and time<input type="datetime-local" name="when" required defaultValue={saved} /></label>
      <button className="button primary">Save plan</button>
      <button className="button" type="button" onClick={() => setEditing(false)}>Cancel</button>
    </form> : <div className="admission-actions">
      <button className="button primary" onClick={() => setEditing(true)}>{saved ? 'Edit plan' : 'Plan a session'}</button>
      {saved && <button className="button" onClick={() => save('')}>Remove plan</button>}
    </div>}
    {error && <p role="alert">This browser could not save your plan.</p>}
  </div>;
}

function Event({ slug }: { slug: string }) {
  const index = events.findIndex(item => item[2] === slug);
  if (index < 0 || !eventTopics[index]) return <Link to={liveEvents}>Return to Live Teaching</Link>;
  const title = events[index][1];
  return <div className="admission-study">
    <div className="teach-crumb"><Link to={liveEvents}>Live Teaching</Link> / Interview preparation</div>
    <h1>{title}</h1><article><h2>Prepare independently</h2><p>{eventTopics[index]}</p>
      <Link to={index === 4 ? '/university-admission/new-guide' : bank}>{index === 4 ? 'Open Admissions Guide' : 'Practise an interview'}</Link>
    </article><Plan title={title} />
  </div>;
}

function Tutoring({ interview }: { interview: boolean }) {
  const [more, setMore] = useState(false);
  const [plan, setPlan] = useState(false);
  return <>
    {interview && <><div className="teach-crumb"><Link to="/interviews/live-events">Live Teaching</Link> / Interview Tutoring</div>
      <h1>Interview Tutoring</h1></>}
    <div className="teach-tutors">
      <div className="teach-directory">
        {interview ? <h2>Find Your Perfect Tutor</h2> : <h1>Find Your Perfect Tutor</h1>}
        <Link to={interview ? bank : '/ucat/qbank/practice/subtest'}>Practise independently <ChevronRight size={14} /></Link>
      </div>
      <section className="teach-unlock">
        <Badge icon={UsersRound} />
        <h2>One-on-One Tutoring</h2>
        <p>Prepare for your session here. Live tutor availability and purchases are not connected.</p>
        <div>
          <button className="button outline" aria-expanded={more} onClick={() => setMore(!more)}>Learn More</button>
          <button className="button primary" aria-expanded={plan} onClick={() => setPlan(!plan)}>Plan study</button>
        </div>
        {more && <p>{interview ? 'Bring one example you find hard to explain. Ask for feedback on clarity, empathy and your next step.' :
          'Choose a recent practice set. Identify a question you found slow and one you answered incorrectly. Explain how you approached each.'}</p>}
      </section>
      {plan && <Plan title={interview ? 'Interview tutoring' : 'UCAT tutoring'} />}
    </div>
  </>;
}

function SimulatedExam() {
  const [more, setMore] = useState(false);
  return <>
    <h1>Simulated UCAT Exam</h1>
    <div className="teach-bookings">
      <Badge icon={Frown} locked />
      <h2>No simulated exam bookings are linked here</h2>
      <p>Use the planner below to schedule independent study.</p>
    </div>
    <div className="teach-exam">
      <Badge icon={BookOpen} />
      <div><h3>Simulated UCAT Exam</h3>
        <p>Practise under timed exam conditions at an in-person UCAT testing centre.</p>
        <div>
          <button className="button" aria-expanded={more} onClick={() => setMore(!more)}>Learn More</button>
        </div>
        {more && <p>For practice at home, silence notifications, clear your desk and choose a timed set in <Link to="/ucat/qbank/practice/subtest">QBank Practice</Link>. Afterwards, review any questions where you ran out of time.</p>}
      </div>
    </div>
    <Plan title="Simulated UCAT Exam" />
  </>;
}

export default function Teaching() {
  const path = useLocation().pathname.replace(/\/$/, '');
  const params = useParams();
  return <Shell><section className="page-card teach-page">
    {params.module ? <Lesson key={params.module} slug={params.module} />
      : params.event ? <Event key={params.event} slug={params.event} />
      : path === '/interviews' ? <InterviewHome />
      : path === '/interviews/interview-curriculum' ? <Curriculum />
      : path === '/interviews/live-events' ? <InterviewEvents />
      : path === '/teaching/simulated-exam' ? <SimulatedExam />
      : <Tutoring interview={path !== '/tutoring'} />}
  </section></Shell>;
}
