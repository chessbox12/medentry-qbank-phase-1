import { Archive, BookOpen, CalendarPlus, ChevronRight, CircleHelp, ExternalLink, Frown, GraduationCap,
  Info, LockKeyhole, MessagesSquare, Play, UsersRound, type LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Shell } from '../components/Shell';
import '../styles/teaching.css';

const platform = 'https://masterucat.medentry.edu.au';
const packages = 'https://www.medentry.edu.au/interviews';
const external = { target: '_blank', rel: 'noopener noreferrer', title: 'Open on MedEntry in a new tab' };
const home = [
  [BookOpen, 'Learn', 'Interview Curriculum', 'interview-curriculum', 'Find out what interviewers listen for in an answer and practise responding to different types of questions.'],
  [Archive, 'Practice', 'Interview Practice Bank', 'interview-practice-bank', 'Choose themes and timing, record a mock interview and review your responses on MedEntry.'],
  [CalendarPlus, 'Develop', 'Live Teaching', 'live-events', 'Explore interview strategy sessions, university mock interviews, Bond training and Casper webinars.'],
  [UsersRound, 'Calibrate', 'Interview Tutoring', 'interview-tutoring', 'Work through your responses and get individual feedback from an interview tutor.'],
] as const;
const modules = [
  [81, 'How to Prepare for Your Interview'], [82, 'What Interviewers Are Looking For'],
  [83, 'Interview Technique'], [84, 'Characteristics of Effective Responses'], [85, 'Types of Interview'],
  [86, 'How to Approach Specific Questions & Themes'], [87, 'The Lead Up and Interview Day'],
  [38, 'Additional Resources'], [39, 'Casper Guide'], [88, 'Bond Psychometric Test (Updated)'],
] as const;
const events = [
  [CalendarPlus, "Dr Ray's Interview Strategy Session", 'events'],
  [MessagesSquare, 'University-Specific Live Mock Interviews', 'live-mock-interviews'],
  [UsersRound, 'Interview Tutoring', 'interview-tutoring'],
  [BookOpen, 'Bond Psychometric Test Training', 'psychometric-bookings'],
  [CircleHelp, 'University Specific Information', 'university-specific-information'],
  [BookOpen, 'Casper Webinar', 'casper/booking'],
] as const;

function Badge({ icon: Icon, locked }: { icon: LucideIcon; locked?: boolean }) {
  return <span className={'teach-badge' + (locked ? ' is-locked' : '')}><Icon size={20} strokeWidth={1.5} aria-hidden /></span>;
}

function InterviewHome() {
  return <>
    <h1>Interviews</h1>
    <div className="interview-destination-grid">
      {home.map(([icon, category, title, slug, description]) => {
        const path = '/interviews/' + slug;
        const connected = slug === 'interview-practice-bank';
        const content = <>
          <div className="teach-row"><Badge icon={icon} />
            <div><span>{category}</span><h3>{title}</h3></div>
            {connected ? <ExternalLink size={14} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
          </div>
          <p>{description}</p>
          {(connected || slug === 'interview-curriculum') &&
            <div className="teach-resource" title="Progress is available on MedEntry">
              <span aria-label="Progress unavailable">—</span>
            </div>}
          {slug === 'live-events' && <small>View sessions</small>}
        </>;
        return connected ? <a className="teach-card" key={slug} href={platform + path} {...external}>{content}</a>
          : <Link className="teach-card" key={slug} to={path}>{content}</Link>;
      })}
    </div>
  </>;
}

function Curriculum() {
  return <>
    <div className="teach-crumb"><Link to="/interviews">Interviews</Link> / Interview Curriculum</div>
    <h1>Interview Curriculum</h1>
    <p className="teach-access"><Info size={14} aria-hidden /> Modules open on MedEntry. Some require
      {' '}<a href={packages} {...external}>an interview package</a>.</p>
    <div className="teach-modules">
      <a className="teach-card" href={platform + '/interviews/interview-curriculum'} {...external}>
        <div className="teach-row"><Badge icon={Play} /><div>Introduction<h3>Interview Curriculum</h3><span>2 minutes</span></div></div>
      </a>
      {modules.map(([id, title], i) => <a key={id} className="teach-card" href={platform + '/ucat/interviews/module/' + id} {...external}>
        <div className="teach-row"><Badge icon={i ? LockKeyhole : GraduationCap} locked={i > 0} />
          <div>Module {i + 1}<h3>{title}</h3></div></div>
        <div className="teach-resource"><ExternalLink size={13} aria-label="Open on MedEntry" /></div>
      </a>)}
    </div>
  </>;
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
          : <a className="teach-card" key={slug} href={platform + path} {...external}>{content}</a>;
      })}
    </div>
  </>;
}

function Tutoring({ interview }: { interview: boolean }) {
  return <>
    {interview && <><div className="teach-crumb"><Link to="/interviews/live-events">Live Teaching</Link> / Interview Tutoring</div>
      <h1>Interview Tutoring</h1></>}
    <div className="teach-tutors">
      <div className="teach-directory">
        {interview ? <h2>Find Your Perfect Tutor</h2> : <h1>Find Your Perfect Tutor</h1>}
        <a href={platform + (interview ? '/interviews/interview-tutoring' : '/tutoring')} {...external}>
          Open tutor directory <ExternalLink size={14} aria-hidden />
        </a>
      </div>
      <section className="teach-unlock">
        <Badge icon={LockKeyhole} locked />
        <h2>Unlock One-on-One Tutoring</h2>
        <p>Sign in to MedEntry with a tutoring package to view tutor profiles and availability.</p>
        <div>
          <a className="button outline" href={packages} {...external}>Learn More</a>
          <a className="button primary" href="https://www.medentry.edu.au/pricing#interviews" {...external}>Buy Now</a>
        </div>
      </section>
    </div>
  </>;
}

function SimulatedExam() {
  return <>
    <h1>Simulated UCAT Exam</h1>
    <div className="teach-bookings">
      <Badge icon={Frown} locked />
      <h2>No simulated exam bookings are linked here</h2>
      <p>Check your bookings or <a href={platform + '/teaching/simulated-exam'} {...external}>view available exam sessions on MedEntry</a>.</p>
    </div>
    <div className="teach-exam">
      <Badge icon={BookOpen} />
      <div><h3>Simulated UCAT Exam</h3>
        <p>Practise under timed exam conditions at an in-person UCAT testing centre.</p>
        <div>
          <a {...external} href="https://www.medentry.edu.au/products/simulated-ucat-exam">Learn More</a>
          <a {...external} className="button primary" href={platform + '/profile/my-purchases'}>Enrol</a>
        </div>
      </div>
    </div>
  </>;
}

export default function Teaching() {
  const path = useLocation().pathname.replace(/\/$/, '');
  return <Shell><section className="page-card teach-page">
    {path === '/interviews' ? <InterviewHome />
      : path === '/interviews/interview-curriculum' ? <Curriculum />
      : path === '/interviews/live-events' ? <InterviewEvents />
      : path === '/teaching/simulated-exam' ? <SimulatedExam />
      : <Tutoring interview={path !== '/tutoring'} />}
  </section></Shell>;
}
