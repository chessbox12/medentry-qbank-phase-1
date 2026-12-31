import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, CalendarDays, ChevronDown, Download, X } from 'lucide-react';
import { Shell } from '../components/Shell';
import { calendarResources, dayKey, parsePlan, planDate, planKey, planTimes, updatePlan, type StudySlot } from '../calendarResources';
import '../styles/study-planner.css';
import '../styles/teaching-local.css';

const courses = {
  weekly: {
    detail: 'Plan ten weekly classes. Alternate short exercises with review sessions to find out which strategies work for you.',
    heading: 'Reading for evidence',
    steps: [
      'Read one short passage without a timer. Pick a claim, then underline the smallest phrase that establishes it.',
      'Change one qualifier such as “some” to “all”. Check whether the same sentence still supports the claim.',
      'Practise inference, then note the exact words that changed your decision. Revisit them in your next session.',
    ],
    activity: 'Practise inference', path: '/ucat/skill-trainers/inference-trainer',
  },
  intensive: {
    detail: 'Split your revision across four longer classes. Set a focus for each session and leave time to check your mistakes.',
    heading: 'Comparing changes',
    steps: [
      'Identify the starting value. The same increase of 15 represents 25% of 60, but only 10% of 150.',
      'Estimate the result, then calculate the change divided by the starting value. Multiply by 100 for a percentage.',
      'Practise mental calculations. Record one example where your estimate helped you catch a misplaced decimal.',
    ],
    activity: 'Practise arithmetic', path: '/ucat/skill-trainers/arithmetic-trainer',
  },
  workshop: {
    detail: 'Plan two workshop days to try new strategies, apply them under time pressure and review your decisions.',
    heading: 'Two-day study plan',
    steps: [
      'Day one. Choose a difficult question type from your previous work. Describe how you usually approach it and try a second method.',
      'Day two. Use the new method on a fresh set. Record which steps saved time and which introduced errors.',
      'Review both sessions and choose one specific technique to repeat in your next practice set.',
    ],
    activity: 'Review performance', path: '/ucat/analytics/performance',
  },
};

type Course = keyof typeof courses;
const sections: Record<string, Course[]> = { classes: ['weekly', 'intensive'], workshop: ['workshop'] };
const resources = calendarResources(null);
const item = (course: Course) => resources.find(r => r.id === 'teaching-' + course)!;
const dates = new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
type Draft = { course: Course; date: string; time: string; previous: StudySlot | null };

function readPlan() {
  try { return parsePlan(localStorage.getItem(planKey)); }
  catch { return null; }
}

function SessionPlanner({ list }: { list: Course[] }) {
  const [slots, setSlots] = useState(readPlan);
  const [expanded, setExpanded] = useState<Course | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const planned = slots?.filter(s => list.some(course => item(course).id === s.resource)) ?? [];
  const open = (course: Course, previous: StudySlot | null = null) => {
    setError('');
    setDraft({ course, date: previous?.date ?? dayKey(new Date()), time: previous?.time ?? '09:00', previous });
  };
  const close = () => { dialog.current?.close(); setDraft(null); };
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === planKey || event.key === null) setSlots(readPlan());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  useEffect(() => {
    if (draft && !dialog.current?.open) dialog.current?.showModal();
  }, [draft]);
  const save = (remove = false) => {
    if (!draft) return;
    const latest = readPlan();
    if (!latest) { setError('Your calendar could not be read. No changes were saved.'); return; }
    const { course, date, time, previous } = draft;
    if (!remove && (!planDate(date) || date < dayKey(new Date()))) {
      setError('Choose today or a future date.');
      return;
    }
    let next: StudySlot[];
    try {
      next = updatePlan(latest, previous, remove ? null : {
        id: previous?.id ?? crypto.randomUUID(), resource: item(course).id, date, time,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check the session time.');
      return;
    }
    try { localStorage.setItem(planKey, JSON.stringify(next)); }
    catch { setError('Could not save to this browser. Check the available storage.'); return; }
    setSlots(next);
    close();
  };
  return <>
    <div className="live-teaching-booking-boundary" role="status">
      <CalendarDays aria-hidden size={28} />
      <h2>{planned.length ? 'Your study sessions' : 'No sessions planned'}</h2>
      <p>Enrol adds a study session to your <Link to="/ucat/calendar">Calendar</Link> in this browser. Live seats are not booked.</p>
      {!slots && <p role="alert">Your saved calendar could not be read. The original data has been left in place.</p>}
      {planned.map(s => {
        const course = list.find(c => item(c).id === s.resource)!;
        return <div className="local-session" key={s.id}>
          <div><Link to={item(course).path}>{item(course).title}</Link>
            <time dateTime={s.date + 'T' + s.time}>{dates.format(planDate(s.date)!)} · {s.time}</time></div>
          <button type="button" className="text-button" onClick={() => open(course, s)}>Edit</button>
        </div>;
      })}
    </div>
    <div className="live-teaching-offerings">
      {list.map(course => <article className="live-teaching-card" key={course}>
        <span className="live-teaching-card-icon" aria-hidden><BookOpen size={24} /></span>
        <div><h2>{item(course).title}</h2><p>{courses[course].detail}</p></div>
        <div className="live-teaching-card-actions">
          <button type="button" aria-expanded={expanded === course} aria-controls={'outline-' + course}
            onClick={() => setExpanded(expanded === course ? null : course)}>Learn More <ChevronDown aria-hidden size={14} /></button>
          <button type="button" className="button primary" disabled={!slots} onClick={() => open(course)}>ENROL</button>
        </div>
        <section id={'outline-' + course} className="local-outline" hidden={expanded !== course}>
          <h3>{courses[course].heading}</h3>
          <p>{courses[course].steps[0]}</p>
          <Link to={item(course).path}>Open study guide</Link>
        </section>
      </article>)}
    </div>
    {draft && <dialog ref={dialog} className="study-plan-dialog" aria-labelledby="local-enrol-heading" onCancel={close}>
      <form onSubmit={e => { e.preventDefault(); save(); }}>
        <div className="study-plan-heading">
          <h2 id="local-enrol-heading">{draft.previous ? 'Edit session' : 'Plan a session'}</h2>
          <button type="button" className="icon-button" onClick={close} aria-label="Close session"><X size={18} /></button>
        </div>
        <strong>{item(draft.course).title}</strong>
        <div className="study-plan-fields">
          <label>Date<input type="date" min={dayKey(new Date())} value={draft.date} required
            onChange={e => { setError(''); setDraft({ ...draft, date: e.target.value }); }} /></label>
          <label>Time<select value={draft.time}
            onChange={e => { setError(''); setDraft({ ...draft, time: e.target.value }); }}>
            {planTimes.map(time => <option key={time}>{time}</option>)}
          </select></label>
        </div>
        <p>Use your local time. This saves one private study session. No payment or live enrolment is made.</p>
        {error && <p role="alert" className="error-text">{error}</p>}
        <div className="study-plan-actions">
          {draft.previous && <button type="button" className="text-button" onClick={() => save(true)}>Remove</button>}
          <button type="button" className="text-button" onClick={close}>Cancel</button>
          <button className="button primary">Save</button>
        </div>
      </form>
    </dialog>}
  </>;
}

function Guide({ course }: { course: Course }) {
  const content = courses[course];
  const key = 'ucat.teaching.progress.v1.' + course;
  const read = () => {
    try {
      const stored = localStorage.getItem(key);
      if (stored === null) return '000';
      return /^[01]{3}$/.test(stored) ? stored : null;
    } catch { return null; }
  };
  const [checked, setChecked] = useState(read);
  const [error, setError] = useState('');
  const notes = [item(course).title, content.heading, ...content.steps.map((s, i) => (i + 1) + '. ' + s)].join('\n\n');
  return <article className="local-guide">
    <h2>{content.heading}</h2>
    <p>Use the checklist to track your progress in this browser.</p>
    {content.steps.map((step, i) => <label key={step}>
      <input type="checkbox" checked={checked?.[i] === '1'} disabled={!checked} onChange={e => {
        const current = read();
        if (!current) { setChecked(null); return; }
        const next = current.slice(0, i) + (e.target.checked ? '1' : '0') + current.slice(i + 1);
        try { localStorage.setItem(key, next); setChecked(next); setError(''); }
        catch { setError('Could not save progress. Check browser storage.'); }
      }} />
      <span>{step}</span>
    </label>)}
    {(!checked || error) && <p role="alert">{error || 'Saved progress could not be read. No changes were made.'}</p>}
    <div>
      <Link to={content.path} className="button primary">{content.activity}</Link>
      <a href={'data:text/plain;charset=utf-8,' + encodeURIComponent(notes)} download={'study-guide-' + course + '.txt'}>
        <Download size={16} aria-hidden />Download notes
      </a>
    </div>
  </article>;
}

export default function TeachingLocal({ kind, tab }: { kind: 'classes' | 'workshop'; tab: 'bookings' | 'resources' }) {
  const [params] = useSearchParams();
  const list = sections[kind];
  const course = list.find(c => c === params.get('course')) ?? list[0];
  const classes = kind === 'classes';
  const title = classes ? 'Classes' : "Dr. Ray's Workshop";
  return <Shell>
    <section className="page-card sidebar-destination-page live-teaching-page local-teaching" data-reference-status="functional-partial">
      <h1>{title}</h1>
      <nav className="live-teaching-tabs" aria-label={title + ' views'}>
        <Link aria-current={tab === 'bookings' ? 'page' : undefined} to={'/teaching/' + kind + '/bookings'}>Bookings</Link>
        <Link aria-current={tab === 'resources' ? 'page' : undefined} to={classes ? '/teaching/classes/weekly-classes' : '/teaching/workshop/resources'}>
          {classes ? 'Classes Recordings' : 'Workshop Resources'}
        </Link>
      </nav>
      {tab === 'bookings' ? <SessionPlanner list={list} key={kind} /> : <>
        <p className="local-guide-intro" role="status">{classes ? 'Connected class recordings' : 'Connected workshop resources'} are unavailable. These original study guides work locally.</p>
        {classes && <nav className="local-courses" aria-label="Study guides">{list.map(c =>
          <Link key={c} aria-current={course === c ? 'page' : undefined} to={item(c).path}>{item(c).title}</Link>)}</nav>}
        <Guide key={course} course={course} />
      </>}
    </section>
  </Shell>;
}
