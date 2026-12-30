import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Calculator,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GitBranch,
  Glasses,
  Info,
  Keyboard,
  Lightbulb,
  ListChecks,
  MessageCircle,
  Network,
  Play,
  Search,
  Scale,
  ScanSearch,
  Send,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Shell, activityNames, sectionNames } from '../components/Shell';
import { WorkHeatMap, workCounts } from '../components/WorkHeatMap';
import { useAppState } from '../context';
import { calendarResources, filterResources, resourceTypes, type CalendarResource } from '../calendarResources';
import { PlanButton, StudyCell, StudyPlanner } from '../components/StudyPlanner';
import type { HistoryItem } from '../types';
import { historySearch } from '../../server/history';
import { trainerIds } from '../trainers/model';
import { displayLevel } from '../trainers/levels';
import { loadProgress } from '../trainers/progress';
import { studyPrompts, studyReply } from '../studyGuide';

export type SidebarPageId = 'home' | 'calendar' | 'chatbot' | 'live-classes' | 'live-class-recordings' | 'live-workshop' | 'live-workshop-resources' | 'learn' | 'analytics' | 'analytics-errors' | 'skill-trainers' | 'community';

type SidebarDestination = {
  id: SidebarPageId;
  title: string;
  route: string;
  icon: LucideIcon;
  boundary: string;
};

export const sidebarDestinations: Record<SidebarPageId, SidebarDestination> = {
  home: {
    id: 'home',
    title: 'Home',
    route: '/',
    icon: Archive,
    boundary: 'The connected account dashboard and personal study summary are not reproduced in this isolated QBank evaluation.',
  },
  calendar: {
    id: 'calendar',
    title: 'Calendar',
    route: '/ucat/calendar',
    icon: CalendarDays,
    boundary: 'Teaching schedules and personal calendar data are not part of the isolated QBank evaluation.',
  },
  chatbot: {
    id: 'chatbot',
    title: 'Chat with Mai',
    route: '/ucat/chatbot',
    icon: MessageCircle,
    boundary: 'The connected Mai service is not called from this isolated local application.',
  },
  'live-classes': {
    id: 'live-classes',
    title: 'Classes',
    route: '/teaching/classes/bookings',
    icon: Users,
    boundary: 'Class schedules, bookings and entitlements are not copied into the local QBank evaluation.',
  },
  'live-class-recordings': {
    id: 'live-class-recordings',
    title: 'Classes',
    route: '/teaching/classes/weekly-classes',
    icon: Play,
    boundary: 'Connected class recordings and entitlements are unavailable locally.',
  },
  'live-workshop': {
    id: 'live-workshop',
    title: "Dr. Ray's Workshop",
    route: '/teaching/workshop/bookings',
    icon: Users,
    boundary: 'Workshop schedules, bookings and entitlements are not copied into the local QBank evaluation.',
  },
  'live-workshop-resources': {
    id: 'live-workshop-resources',
    title: "Dr. Ray's Workshop",
    route: '/teaching/workshop/resources',
    icon: BookOpen,
    boundary: 'Connected workshop resources and entitlements are unavailable locally.',
  },
  learn: {
    id: 'learn',
    title: 'Learn',
    route: '/ucat/learn',
    icon: BookOpen,
    boundary: 'Course content and lesson progress are not copied into the local QBank evaluation.',
  },
  analytics: {
    id: 'analytics',
    title: 'Performance',
    route: '/ucat/analytics/performance',
    icon: BarChart3,
    boundary: 'Personal performance history and connected analytics are not copied into the local QBank evaluation.',
  },
  'analytics-errors': {
    id: 'analytics-errors',
    title: 'Errors',
    route: '/ucat/analytics/error-log',
    icon: BarChart3,
    boundary: 'Personal error history and connected error analytics are not copied into the local QBank evaluation.',
  },
  'skill-trainers': {
    id: 'skill-trainers',
    title: 'Skill Trainers',
    route: '/ucat/skill-trainers',
    icon: SlidersHorizontal,
    boundary: 'Skill Trainer progress is saved in this browser.',
  },
  community: {
    id: 'community',
    title: 'Community',
    route: '/community',
    icon: Users,
    boundary: 'Community posts, profiles and interactions are not reproduced in this local evaluation.',
  },
};

export function SidebarPage({ page }: { page: SidebarPageId }) {
  const destination = sidebarDestinations[page];
  const Icon = destination.icon;

  if (page === 'home') return <HomePage />;
  if (page === 'chatbot') return <StudyChat />;
  if (page === 'calendar') return <CalendarPage />;
  if (page === 'live-classes') return <LiveTeachingPage kind="classes" tab="bookings" />;
  if (page === 'live-class-recordings') return <LiveTeachingPage kind="classes" tab="resources" />;
  if (page === 'live-workshop') return <LiveTeachingPage kind="workshop" tab="bookings" />;
  if (page === 'live-workshop-resources') return <LiveTeachingPage kind="workshop" tab="resources" />;
  if (page === 'learn') return <LearnPage />;
  if (page === 'skill-trainers') return <SkillTrainersPage />;
  if (page === 'community') return <CommunityPage />;

  return <Shell>
    <section className="page-card sidebar-destination-page" data-reference-status="unverified">
      <header className="sidebar-page-heading">
        <span className="sidebar-page-icon" aria-hidden="true"><Icon size={25} /></span>
        <div><span>UCAT ANZ</span><h1>{destination.title}</h1></div>
      </header>

      <div className="sidebar-boundary-card" role="status">
        <Info size={21} aria-hidden="true" />
        <div>
          <h2>{destination.title} is not enabled in this local evaluation</h2>
          <p>{destination.boundary}</p>
          <p>This route preserves the signed-in MedEntry shell while keeping unverified or connected-service behaviour explicitly unavailable.</p>
        </div>
      </div>

      <section className="sidebar-qbank-return" aria-labelledby={`${page}-qbank-title`}>
        <span className="sidebar-page-icon qbank" aria-hidden="true"><Archive size={25} /></span>
        <div>
          <h2 id={`${page}-qbank-title`}>Continue in QBank</h2>
          <p>Practice and the isolated test workflows remain available without using external services or official mock attempts.</p>
        </div>
        <Link className="button primary" to="/ucat/qbank/practice/subtest">OPEN PRACTICE</Link>
      </section>
    </section>
  </Shell>;
}

type StudyTurn = {
  question: string;
  reply: ReturnType<typeof studyReply>;
  helpful?: boolean;
};

function StudyChat() {
  const [turns, setTurns] = useState<StudyTurn[]>([]);
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = log.current;
    if (list) list.scrollTop = turns.length ? list.scrollHeight : 0;
  }, [turns.length]);

  const send = (value: string) => {
    const question = value.trim();
    if (!question) return;
    setTurns(previous => [...previous, { question, reply: studyReply(question, previous.at(-1)?.question) }]);
    setDraft('');
    input.current?.focus({ preventScroll: true });
  };
  const rate = (index: number, helpful: boolean) => {
    setTurns(previous => previous.map((turn, i) => i === index
      ? { ...turn, helpful: turn.helpful === helpful ? undefined : helpful } : turn));
  };

  return <Shell>
    <section className="sidebar-destination-page study-chat" data-reference-status="functional-partial">
      <header>
        <h1 aria-label="Chat with Mai">Chat</h1>
        <a href="https://masterucat.medentry.edu.au/ucat/chatbot" target="_blank" rel="noopener noreferrer"
          aria-label="Open Mai on MedEntry" title="Open Mai on MedEntry in a new tab">Open Mai <ExternalLink size={15} /></a>
        <button type="button" aria-label="Clear chat" title="Clear chat" disabled={!turns.length && !draft}
          onClick={() => { setTurns([]); setDraft(''); input.current?.focus(); }}><Trash2 size={17} /></button>
      </header>
      <div ref={log} className="study-log" role="log" aria-label="Study guide conversation" tabIndex={0}>
        {!turns.length && <div className="study-reply">
          <span className="study-avatar"><BookOpen size={20} aria-hidden="true" /></span>
          <div className="study-bubble">
            <strong>Local UCAT study guide</strong>
            <p>Ask about practice, trainers or calculations. Messages stay in this tab and clear when you leave.</p>
            <div className="study-suggestions">
              {studyPrompts.map(prompt => <button key={prompt} type="button" onClick={() => send(prompt)}>{prompt}</button>)}
            </div>
            <Link to="/ucat/qbank/practice/subtest">Open Practice</Link>
          </div>
        </div>}
        {turns.map(({ question, reply, helpful }, index) => <div key={index} className="study-turn">
          <p className="study-question" dir="auto">{question}</p>
          <div className="study-reply">
            <span className="study-avatar"><BookOpen size={20} aria-hidden="true" /></span>
            <div>
              <div className="study-bubble">
                <p>{reply.text}</p>
                {reply.links.map(link => <Link key={link.to} to={link.to}>{link.label}</Link>)}
              </div>
              <div className="study-feedback" role="group" aria-label={'Rate reply ' + (index + 1)}>
                <span>{helpful === undefined ? 'Was this helpful?' : helpful ? 'Helpful' : 'Not helpful'}</span>
                <button type="button" aria-label="Helpful" aria-pressed={helpful === true}
                  onClick={() => rate(index, true)}><ThumbsUp size={16} /></button>
                <button type="button" aria-label="Not helpful" aria-pressed={helpful === false}
                  onClick={() => rate(index, false)}><ThumbsDown size={16} /></button>
              </div>
            </div>
          </div>
        </div>)}
      </div>
      <form autoComplete="off" onSubmit={event => { event.preventDefault(); send(draft); }}>
        <div>
          <textarea ref={input} rows={1} maxLength={1000} autoComplete="off" spellCheck={false}
            value={draft} aria-label="Message" placeholder="How can I help?" aria-describedby="study-disclaimer"
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
              event.preventDefault();
              if (!event.repeat) send(draft);
            }} />
          <button type="submit" aria-label="Send" disabled={!draft.trim()}><Send size={14} /></button>
        </div>
        <p id="study-disclaimer">Local guide · Check important details.</p>
      </form>
    </section>
  </Shell>;
}

const homeActivities = [
  ['practice', '/ucat/qbank/history', ListChecks],
  ['subtest', '/ucat/qbank/history/subtest', Timer],
  ['full', '/ucat/qbank/history/full-exam', BookOpen],
] as const;

type HomeFilter = (typeof analyticsSections)[number];

function moveHomeFocus(event: ReactKeyboardEvent<HTMLButtonElement>, current: HomeFilter) {
  const index = analyticsSections.indexOf(current);
  const count = analyticsSections.length;
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
    : event.key === 'ArrowRight' ? (index + 1) % count
      : event.key === 'ArrowLeft' ? (index + count - 1) % count : null;
  if (target === null) return;
  event.preventDefault();
  // On Home the arrow keys move focus independently of the selected section.
  document.getElementById('home-filter-' + analyticsSections[target])?.focus();
}

function HomeAttempts({ attempts, filter }: { attempts: HistoryItem[]; filter: HomeFilter }) {
  const section = filter === 'Overall' ? '' : filter === 'SJ' ? 'SJT' : filter;
  const entries = attempts.filter(row =>
    row.status === 'submitted'
    && (!section || row.section === section || row.activityType === 'full'));
  const query = historySearch(section, '', 'submitted');
  return <div className="home-attempts">
    <p>{section ? sectionNames[section] : 'Local QBank'}</p>
    <strong>{entries.length} {entries.length === 1 ? 'attempt' : 'attempts'} completed</strong>
    {homeActivities.map(([kind, path, Icon]) =>
      <Link key={kind} to={path + '?' + query}>
        <Icon aria-hidden="true" size={20} />
        <span>{activityNames[kind]}</span>
        <strong>{entries.filter(row => row.activityType === kind).length}</strong>
        <ChevronRight aria-hidden="true" size={16} />
      </Link>)}
    <p>Open a history list to review completed attempts.</p>
  </div>;
}

const workMonth = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });

function HomeWork({ attempts, pending }: { attempts: HistoryItem[] | null; pending: boolean }) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const start = (month.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const counts = workCounts(attempts, month);
  const changeMonth = (step: number) => setMonth(old => new Date(old.getFullYear(), old.getMonth() + step, 1));
  return <section className="home-work" aria-labelledby="home-work-title">
    <h2 id="home-work-title" aria-label="Work">Work<WorkHeatMap attempts={attempts} pending={pending} /></h2>
    <div className="home-work-month">
      <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}><ArrowLeft size={12} /></button>
      <h3 aria-live="polite">{workMonth.format(month)}</h3>
      <button type="button" aria-label="Next month" onClick={() => changeMonth(1)}><ArrowRight size={12} /></button>
    </div>
    <table aria-label={workMonth.format(month) + ' local QBank completions'} aria-busy={pending}>
      <thead><tr>{['Mo','Tu','We','Th','Fr','Sa','Su'].map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>{Array.from({ length: Math.ceil((start + days) / 7) }, (_, week) =>
        <tr key={week}>{Array.from({ length: 7 }, (_, column) => {
          const day = week * 7 + column + 1 - start;
          if (day < 1 || day > days) return <td key={column} />;
          const total = counts.get(day);
          return <td key={column} className={total ? 'has-work' : undefined}>
            {day}{total && <span className="visually-hidden">, {total} {total === 1 ? 'attempt' : 'attempts'} submitted</span>}
          </td>;
        })}</tr>)}</tbody>
    </table>
    <p>{attempts ? 'Highlighted days show when you submitted local QBank attempts.'
      : pending ? 'Loading activity…' : 'Local activity is unavailable.'}</p>
  </section>;
}

function HomePage() {
  const { data, error, loading, refresh } = useAppState();
  const [filter, setFilter] = useState<HomeFilter>('Overall');
  // The provider owns the first request. Re-entering Home from another page
  // must refresh the history snapshot before displaying counts.
  const [revisit] = useState(() => Boolean(data || error));
  const [checking, setChecking] = useState(revisit);
  useEffect(() => {
    if (!revisit) return;
    let current = true;
    void refresh().catch(() => undefined).finally(() => { if (current) setChecking(false); });
    return () => { current = false; };
  }, [refresh, revisit]);
  const pending = checking || loading;
  const attempts = !pending && !error && Array.isArray(data?.attempts) ? data.attempts : null;
  return <Shell>
    <div className="sidebar-destination-page home-dashboard" data-reference-status="functional-partial">
      <div className="home-ask">
        <MessageCircle size={36} aria-hidden="true" />
        <div><h1>Home</h1><p>Try the local study guide or open Mai on MedEntry.</p></div>
        <Link to="/ucat/chatbot">ASK MAI</Link>
      </div>
      <div className="home-columns">
        <div className="home-column">
          <section className="home-progress" aria-labelledby="home-progress-title">
            <h2 id="home-progress-title" aria-label="Progress">Progress<Link aria-label="Open performance analytics" to="/ucat/analytics/performance"><ExternalLink size={20} /></Link></h2>
            <div role="tablist" aria-label="Progress by subtest">
              {analyticsSections.map(name => <button key={name} role="tab" type="button" id={'home-filter-' + name}
                aria-selected={filter === name} tabIndex={filter === name ? 0 : -1} aria-controls="home-progress-panel"
                onClick={() => setFilter(name)} onKeyDown={event => moveHomeFocus(event, name)}>{name}</button>)}
            </div>
            <div role="tabpanel" id="home-progress-panel" aria-labelledby={'home-filter-' + filter} aria-busy={pending}>
              {attempts ? <HomeAttempts filter={filter} attempts={attempts} />
                : pending ? <p role="status">Loading local activity…</p>
                  : <div role="alert">Local activity could not be loaded.
                    <button type="button" className="button primary" onClick={() => {
                      setChecking(true);
                      void refresh().catch(() => undefined).finally(() => setChecking(false));
                    }}>TRY AGAIN</button>
                  </div>}
            </div>
          </section>
          <section className="home-continue" aria-labelledby="home-continue-title">
            <h2 id="home-continue-title">Continue</h2>
            <div>
              <Link to="/ucat/learn" aria-label="Open Learn"><BookOpen size={24} aria-hidden="true" />LEARN</Link>
              <span>or</span>
              <Link to="/ucat/qbank/practice/subtest" aria-label="OPEN PRACTICE"><ListChecks size={20} aria-hidden="true" />PRACTICE</Link>
            </div>
          </section>
          <section className="home-achievements">
            <h2>Achievements</h2>
            <a href="https://masterucat.medentry.edu.au/profile/badges" target="_blank" rel="noopener noreferrer">
              View badges on MedEntry <ExternalLink size={16} aria-hidden="true" />
            </a>
          </section>
        </div>
        <div className="home-column">
          <HomeWork attempts={attempts} pending={pending} />
          <section className="home-journey">
            <h2>Journey</h2>
            <Link to="/ucat/qbank/full-exam-mocks">Diagnostic Exam <ChevronRight size={16} aria-hidden="true" /></Link>
            <a href="https://masterucat.medentry.edu.au/home/my-journey" target="_blank" rel="noopener noreferrer">
              View your journey on MedEntry <ExternalLink size={16} aria-hidden="true" />
            </a>
          </section>
          <section className="home-tasks">
            <h2>Tasks</h2>
            <Link to="/ucat/calendar">Open Calendar <ChevronRight size={16} aria-hidden="true" /></Link>
          </section>
        </div>
      </div>
    </div>
  </Shell>;
}

const communityPlaceholders = [
  'Discussion unavailable · 1',
  'Discussion unavailable · 2',
  'Discussion unavailable · 3',
  'Discussion unavailable · 4',
] as const;

function CommunityPage() {
  return <Shell>
    <section className="page-card sidebar-destination-page community-page" data-reference-status="functional-partial">
      <h1>Community</h1>
      <div className="community-layout">
        <section className="community-primary" aria-labelledby="community-discussions-title">
          <header className="community-overview">
            <div id="community-discussions-title" className="community-count"><strong>Discussions</strong><span>Unavailable locally</span></div>
            <span className="community-view-boundary">View all</span>
            <span className="community-create-boundary" aria-label="Create discussion unavailable locally">CREATE DISCUSSION</span>
          </header>
          <p id="community-access-boundary" className="visually-hidden" role="status">Connected Community posts, profiles, counts, media and interactions are unavailable in this isolated local evaluation.</p>
          <div className="community-discussion-list">
            {communityPlaceholders.map((title, index) => <article className="community-discussion" aria-labelledby={`community-discussion-${index}-title`} aria-describedby="community-access-boundary" key={title}>
              <span className="community-discussion-icon" aria-hidden="true"><BookOpen size={19} /></span>
              <div className="community-discussion-copy">
                <h2 id={`community-discussion-${index}-title`}>{title}</h2>
                <p>Connected discussion content is not copied into this local evaluation.</p>
                <div className="community-discussion-meta"><span>Connected forum · unavailable locally</span><span>Reactions unavailable</span><span>Replies unavailable</span></div>
              </div>
            </article>)}
          </div>
        </section>

        <aside className="community-rail" aria-label="Community extras">
          <section className="community-social-boundary" aria-labelledby="community-social-title">
            <h2 id="community-social-title" className="visually-hidden">Community social channels</h2>
            {['Facebook', 'Instagram', 'Discord', 'TikTok'].map((channel) => <span aria-label={`${channel} unavailable locally`} key={channel}><Users size={17} aria-hidden="true" /></span>)}
          </section>
          <article className="community-extra-card" aria-labelledby="community-meme-title" aria-describedby="community-access-boundary">
            <h2 id="community-meme-title">Meme of the Month</h2>
            <span>Topic:</span>
            <strong>Community media unavailable locally</strong>
            <div className="community-media-boundary" aria-hidden="true"><MessageCircle size={28} /></div>
            <span className="community-extra-action">View more</span>
          </article>
          <article className="community-extra-card weekly" aria-labelledby="community-weekly-title" aria-describedby="community-access-boundary">
            <h2 id="community-weekly-title">Weekly Question</h2>
            <p>Connected weekly question content is unavailable locally.</p>
            <span className="community-extra-action">Read more</span>
          </article>
        </aside>
      </div>
    </section>
  </Shell>;
}

const liveTeachingCatalogues = {
  classes: {
    title: 'Classes',
    bookingsRoute: '/teaching/classes/bookings',
    resourcesRoute: '/teaching/classes/weekly-classes',
    resourcesLabel: 'Classes Recordings',
    bookingBoundary: 'Class booking and entitlement data are unavailable in this isolated evaluation.',
    resourceBoundary: 'Connected class recordings are unavailable in this isolated evaluation.',
    offerings: [
      { title: 'Weekly UCAT Preparation Classes', detail: 'Progressively improve your skills during 10 weeks of regular group UCAT classes.' },
      { title: 'Intensive UCAT Preparation Classes', detail: 'These longer group sessions pack the entire MedEntry curriculum into four intensive classes.' },
    ],
  },
  workshop: {
    title: "Dr. Ray's Workshop",
    bookingsRoute: '/teaching/workshop/bookings',
    resourcesRoute: '/teaching/workshop/resources',
    resourcesLabel: 'Workshop Resources',
    bookingBoundary: 'Workshop booking and entitlement data are unavailable in this isolated evaluation.',
    resourceBoundary: 'Connected workshop resources are unavailable in this isolated evaluation.',
    offerings: [
      { title: "Dr Ray's 2 Day UCAT Workshop", detail: 'Study smarter, not harder! Boost your UCAT score with this workshop run by leading UCAT expert, Dr Ray.' },
    ],
  },
} as const;

function LiveTeachingPage({ kind, tab }: { kind: keyof typeof liveTeachingCatalogues; tab: 'bookings' | 'resources' }) {
  const catalogue = liveTeachingCatalogues[kind];
  return <Shell>
    <section className="page-card sidebar-destination-page live-teaching-page" data-reference-status="functional-partial">
      <h1>{catalogue.title}</h1>
      <nav className="live-teaching-tabs" aria-label={`${catalogue.title} views`}>
        <Link aria-current={tab === 'bookings' ? 'page' : undefined} to={catalogue.bookingsRoute}>Bookings</Link>
        <Link aria-current={tab === 'resources' ? 'page' : undefined} to={catalogue.resourcesRoute}>{catalogue.resourcesLabel}</Link>
      </nav>

      {tab === 'resources' ? <div className="live-teaching-unavailable" role="status">
        <Info size={30} aria-hidden="true" />
        <h2>This area is unavailable</h2>
        <p>{catalogue.resourceBoundary}</p>
      </div> : <>
        <div className="live-teaching-booking-boundary" role="status">
          <Info size={30} aria-hidden="true" />
          <h2>Current bookings are unavailable locally</h2>
          <p>{catalogue.bookingBoundary}</p>
        </div>
        <div className="live-teaching-offerings">
          {catalogue.offerings.map((offering) => <article className="live-teaching-card" key={offering.title}>
            <span className="live-teaching-card-icon" aria-hidden="true"><BookOpen size={24} /></span>
            <div><h2>{offering.title}</h2><p>{offering.detail}</p></div>
            <div className="live-teaching-card-actions"><button type="button" disabled>Learn More</button><button type="button" className="button primary" disabled>ENROL</button></div>
          </article>)}
        </div>
      </>}
    </section>
  </Shell>;
}

const learnModules: Array<{ id: number | null; eyebrow: string; title: string; duration: string; icon: LucideIcon }> = [
  { id: null, eyebrow: 'Introduction', title: 'Learning Curriculum Introduction Video', duration: '2 minutes', icon: Play },
  { id: 57, eyebrow: 'Module 1', title: 'Introduction & How to Prepare', duration: '5 hours, 51 mins', icon: Glasses },
  { id: 58, eyebrow: 'Module 2', title: 'Essential Strategies', duration: '4 hours, 25 mins', icon: ListChecks },
  { id: 59, eyebrow: 'Module 3', title: 'Verbal Reasoning', duration: '9 hours, 24 mins', icon: BookOpen },
  { id: 60, eyebrow: 'Module 4', title: 'Decision Making', duration: '13 hours, 24 mins', icon: GitBranch },
  { id: 61, eyebrow: 'Module 5', title: 'Quantitative Reasoning', duration: '14 hours, 52 mins', icon: Calculator },
  { id: 63, eyebrow: 'Module 6', title: 'Situational Judgement', duration: '6 hours, 52 mins', icon: Scale },
  { id: 64, eyebrow: 'Module 7', title: 'The Lead Up & Test Day', duration: '2 hours, 41 mins', icon: Lightbulb },
];

function LearnPage() {
  return <Shell>
    <section className="page-card sidebar-destination-page learn-page" data-reference-status="functional-partial">
      <h1>Learn</h1>
      <div className="learn-grid">
        {learnModules.map((module, index) => {
          const Icon = module.icon;
          const local = module.id === 57;
          // The introductory video is launched from Learn, without a separate public URL.
          const path = module.id === null ? '/ucat/learn' : '/ucat/learn/module/' + module.id;
          return <article aria-labelledby={`learn-module-${index}-title`} aria-describedby="learn-access-boundary" className="learn-card" key={module.eyebrow}>
            <span className="sidebar-catalogue-icon" aria-hidden="true"><Icon size={25} /></span>
            <div className="sidebar-catalogue-copy">
              <span className="sidebar-catalogue-eyebrow">{module.eyebrow}</span>
              <h2 id={`learn-module-${index}-title`} title={module.title}>{local
                ? <Link className="learn-module-link" to={path}>{module.title}</Link>
                : <a className="learn-module-link" href={'https://masterucat.medentry.edu.au' + path}
                    aria-describedby="learn-access-boundary" target="_blank" rel="noopener noreferrer">{module.title}</a>}</h2>
              <span className="sidebar-catalogue-duration">{module.duration}</span>
            </div>
            {module.id !== null && <span className="module-source">{local ? 'Practice guide' : 'MedEntry'}{!local && <ExternalLink size={13} aria-hidden="true" />}</span>}
            {module.id === null && <ExternalLink className="learn-intro-icon" size={13} aria-hidden="true" />}
          </article>;
        })}
      </div>
      <p id="learn-access-boundary" className="sidebar-data-boundary" role="status">Module 1 includes the practice guide. Other cards open MedEntry in a new tab and may require sign-in. Select the introduction video on the Learn page to play it.</p>
    </section>
  </Shell>;
}

const skillTrainers: Array<{ section: string; title: string; detail: string; icon: LucideIcon }> = [
  { section: 'Verbal Reasoning', title: 'Inference Trainer', detail: 'Practice evaluating whether statements follow logically from short passages in UCAT Verbal Reasoning.', icon: Lightbulb },
  { section: 'Verbal Reasoning', title: 'Keyword Scanning Trainer', detail: 'Develop your keyword identification skills by finding keywords in passages.', icon: ScanSearch },
  { section: 'Verbal Reasoning', title: 'Speed Reading Trainer', detail: 'Read passages under timed conditions to increase your reading speed.', icon: Timer },
  { section: 'Decision Making', title: 'Syllogisms Trainer', detail: 'Analyse sets of premises and answer the questions that follow.', icon: Network },
  { section: 'Decision Making', title: 'Venn Diagram Trainer', detail: 'Master your Venn diagram interpretation and analysis skills.', icon: GitBranch },
  { section: 'Quantitative Reasoning', title: 'Arithmetic Trainer', detail: 'Practice your mental arithmetic with our interactive, time-pressured puzzles.', icon: Calculator },
  { section: 'Quantitative Reasoning', title: 'Graph / Table Trainer', detail: 'Develop table and graph interpretation skills and practice QR operations.', icon: BarChart3 },
  { section: 'Quantitative Reasoning', title: 'Numeric Keypad Trainer', detail: 'Practice using the number pad to operate the UCAT calculator quickly.', icon: Keyboard },
];

function SkillTrainersPage() {
  return <Shell>
    <section className="page-card sidebar-destination-page skill-trainers-page" data-reference-status="functional-partial">
      <h1>Skill Trainers</h1>
      <div className="skill-trainers-grid">
        {skillTrainers.map((trainer, index) => {
          const Icon = trainer.icon;
          const id = trainerIds[index];
          const progress = loadProgress(id);
          return <Link aria-labelledby={`skill-trainer-${index}-title`} aria-describedby={`skill-trainer-${index}-level`}
            to={'/ucat/skill-trainers/' + id + '-trainer'} className="skill-trainer-card" key={trainer.title}>
            <span className="sidebar-catalogue-icon" aria-hidden="true"><Icon size={25} /></span>
            <div className="sidebar-catalogue-copy">
              <span className="sidebar-catalogue-eyebrow">{trainer.section}</span>
              <h2 id={`skill-trainer-${index}-title`}>{trainer.title}</h2>
              <p>{trainer.detail}</p>
              <span className="skill-level-boundary" id={`skill-trainer-${index}-level`}>Level: <strong>{progress.history.length || progress.draft || !progress.automatic || progress.level !== 1 ? displayLevel(progress.level) : 'N/A'}</strong>{progress.draft && ' · Resume'}</span>
            </div>
          </Link>;
        })}
      </div>
    </section>
  </Shell>;
}

const analyticsSections = ['Overall', 'VR', 'DM', 'QR', 'SJ'] as const;

const dayHeadings = [
  ['Sunday', 'Sun'],
  ['Monday', 'Mon'],
  ['Tuesday', 'Tue'],
  ['Wednesday', 'Wed'],
  ['Thursday', 'Thu'],
  ['Friday', 'Fri'],
  ['Saturday', 'Sat'],
] as const;

const monthFormatter = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

function sameMonth(left: Date, right: Date) {
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth();
}

function sameDate(left: Date, right: Date) {
  return sameMonth(left, right) && left.getDate() === right.getDate();
}

const weekFormatter = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

function dateOffset(day: Date, offset: number) {
  // Calendar days, rather than fixed millisecond intervals, span daylight-saving changes.
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset);
}

function calendarDays(anchor: Date, view: 'month' | 'week') {
  const first = view === 'month' ? new Date(anchor.getFullYear(), anchor.getMonth(), 1) : anchor;
  return Array.from({ length: view === 'month' ? 42 : 7 }, (_, i) => dateOffset(first, i - first.getDay()));
}

function CalendarWeek({ days, today, label }: { days: Date[]; today: Date; label: string }) {
  return <table className="calendar-week-grid" aria-label={label}>
    <colgroup><col className="calendar-time-axis" /><col span={7} /></colgroup>
    <thead><tr>
      <th scope="col"><span className="visually-hidden">Time</span></th>
      {days.map((day, index) => <th scope="col" key={day.getTime()} aria-label={dateFormatter.format(day)} aria-current={sameDate(day, today) ? 'date' : undefined}>
        {dayHeadings[index][1]} <br />{day.getDate()}/{day.getMonth() + 1}
      </th>)}
    </tr></thead>
    <tbody>{Array.from({ length: 48 }, (_, index) => {
      const hour = Math.floor(index / 2);
      const minute = index % 2 ? '30' : '00';
      const time = `${String(hour).padStart(2, '0')}:${minute}`;
      return <tr key={time} data-time={time}>
        <th scope="row" aria-label={time}>{minute === '00' && `${hour % 12 || 12}${hour < 12 ? 'am' : 'pm'}`}</th>
        {days.map(day => <StudyCell key={day.getTime()} day={day} time={time} />)}
      </tr>;
    })}</tbody>
  </table>;
}

const resourceIcons: Record<string, LucideIcon> = {
  Modules: BookOpen, 'QBank Attempts': ListChecks, 'Full Mocks': Timer, 'Subtest Mocks': Timer,
  'Official UCAT Practice Exams': Archive, 'Skills Trainers': Lightbulb,
};

function CalendarResourceGroup({ name, items, limit }: { name: string; items: CalendarResource[]; limit: number }) {
  const [count, setCount] = useState(limit);
  const group = useRef<HTMLElement>(null);
  const Icon = resourceIcons[name];
  if (!items.length) return null;
  return <section ref={group} className="calendar-resource-group" aria-label={name}>
    <h3>{name}</h3>
    {items.slice(0, count).map(item => <div className="calendar-resource-row" key={item.id}>
      <Link to={item.path}><Icon size={16} aria-hidden="true" />{item.title}</Link>
      <PlanButton item={item} />
    </div>)}
    {items.length > count && <button type="button" className="calendar-load-more" aria-label={'Load More ' + name}
      onClick={() => {
        setCount(count + limit);
        requestAnimationFrame(() => group.current?.querySelectorAll<HTMLAnchorElement>('.calendar-resource-row > a')[count]?.focus());
      }}>Load More</button>}
  </section>;
}

function CalendarResources({ items }: { items: CalendarResource[] }) {
  const [expanded, setExpanded] = useState(false);
  const [type, setType] = useState('');
  const [query, setQuery] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const matches = filterResources(items, type, query);
  const searching = Boolean(query.trim());
  const clearQuery = () => {
    setQuery('');
    search.current?.focus();
  };

  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [type, query]);

  return <>
    <button className="calendar-resource-trigger" type="button" ref={trigger}
      aria-expanded={expanded} aria-controls="calendar-resources" onClick={() => setExpanded(!expanded)}>
      <BookOpen size={15} aria-hidden="true" /> Resources
    </button>
    <section className="calendar-resources" id="calendar-resources" data-expanded={expanded}
      aria-labelledby="calendar-resources-title" onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        if (event.target === search.current && query) { event.preventDefault(); clearQuery(); }
        else if (trigger.current?.offsetWidth) { setExpanded(false); trigger.current.focus(); }
      }}>
      <div className="calendar-resources-heading">
        <h2 id="calendar-resources-title">Resources</h2>
        <select aria-label="Resource type" value={type} onChange={event => setType(event.target.value)}>
          <option value="">All Resource Types</option>
          {resourceTypes.map(name => <option key={name}>{name}</option>)}
        </select>
        <div className="calendar-resource-search">
          <Search size={18} aria-hidden="true" />
          <input ref={search} type="search" aria-label="Search resources" placeholder="Search" value={query}
            onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" aria-label="Clear search" onClick={clearQuery}><X size={16} aria-hidden="true" /></button>}
        </div>
      </div>
      <div ref={list} className="calendar-resource-results">
        {matches.length ? <>
          <p role="status" className="visually-hidden">{matches.length} {matches.length === 1 ? 'resource' : 'resources'}</p>
          {resourceTypes.map(name => <CalendarResourceGroup key={name + ':' + type + ':' + query} name={name}
            items={matches.filter(item => item.type === name)} limit={type || searching ? 20 : 3} />)}
        </> : <div className="calendar-resource-empty" role="status">
          <Info size={20} aria-hidden="true" />
          <div><h3>{searching ? 'No matches' : 'No resources available'}</h3>
            <p>{searching ? 'Try another search or resource type.' : type === 'QBank Attempts'
              ? 'Your practice attempts will appear here.' : 'This resource type is unavailable locally.'}</p>
          </div>
        </div>}
      </div>
    </section>
  </>;
}

function CalendarPage() {
  const { data } = useAppState();
  const resources = calendarResources(data);
  const [today, setToday] = useState(() => new Date());
  const [anchor, setAnchor] = useState(today);
  const [view, setView] = useState<'month' | 'week'>('month');
  const days = calendarDays(anchor, view);
  const label = view === 'month' ? monthFormatter.format(anchor) : weekFormatter.formatRange(days[0], days[6]).replace(/\s+/g, ' ');
  const current = view === 'month' ? sameMonth(anchor, today) : days.some((day) => sameDate(day, today));

  useEffect(() => {
    // A fresh Calendar opens on this month, even when Chrome restores a
    // scroll position from the much taller weekly timetable on reload.
    let frame: number | undefined;
    const revealMonth = () => {
      frame = window.requestAnimationFrame(() => window.scrollTo(0, 0));
    };
    if (document.readyState === 'complete') revealMonth();
    else window.addEventListener('load', revealMonth, { once: true });
    return () => {
      window.removeEventListener('load', revealMonth);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setToday(new Date()), dateOffset(today, 1).getTime() - Date.now() + 1);
    return () => window.clearTimeout(timer);
  }, [today]);

  function move(offset: number) {
    setAnchor((day) => view === 'week'
      ? dateOffset(day, offset * 7)
      : new Date(day.getFullYear(), day.getMonth() + offset, 1));
  }

  return <Shell>
    <section className="page-card sidebar-destination-page calendar-page" data-reference-status="functional-partial">
      <h1>Calendar</h1>
      <StudyPlanner items={resources} anchor={anchor} onSave={setAnchor}>
      <CalendarResources items={resources} />
      <div className="calendar-primary">
        <div className="calendar-month-navigation" role="group" aria-label={`Calendar ${view} navigation`} data-view={view}>
          <div className="calendar-arrows">
            <button type="button" className="calendar-icon-button" aria-label={`Previous ${view}`} title={`Previous ${view}`} onClick={() => move(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
            <button type="button" className="calendar-icon-button" aria-label={`Next ${view}`} title={`Next ${view}`} onClick={() => move(1)}><ChevronRight size={16} aria-hidden="true" /></button>
          </div>
          <h2 aria-live="polite">{label}</h2>
          <button type="button" className="calendar-today" disabled={current} title={`This ${view}`} onClick={() => setAnchor(today)}>TODAY</button>
          <div className="calendar-view-controls" role="group" aria-label="Calendar view">
            <button type="button" aria-pressed={view === 'month'} onClick={() => setView('month')}>MONTH</button>
            <button type="button" aria-pressed={view === 'week'} onClick={() => setView('week')}>WEEK</button>
          </div>
        </div>
        <div className="calendar-grid-wrap" role="region" aria-label={`Calendar ${view} dates`} tabIndex={0}>
          {view === 'week' ? <CalendarWeek days={days} today={today} label={label} /> : <table className="calendar-grid" aria-label={label}>
            <thead><tr>{dayHeadings.map(([full, short]) => <th scope="col" key={full}><abbr title={full}>{short}</abbr></th>)}</tr></thead>
            <tbody>{Array.from({ length: 6 }, (_, row) => <tr key={row}>{days.slice(row * 7, row * 7 + 7).map((day) => <StudyCell key={day.getTime()} day={day} label={dateFormatter.format(day)} outside={!sameMonth(day, anchor)}>
              <span aria-current={sameDate(day, today) ? 'date' : undefined}>{day.getDate()}</span>
            </StudyCell>)}</tr>)}</tbody>
          </table>}
        </div>
        <p className="calendar-data-boundary" role="status">No personal events are loaded from MedEntry. Use the calendar icon beside a resource to plan a session in this browser.</p>
      </div>
      </StudyPlanner>

    </section>
  </Shell>;
}
