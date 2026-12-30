import { useEffect, useState } from 'react';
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
  SlidersHorizontal,
  Timer,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Shell, activityNames, sectionNames } from '../components/Shell';
import { WorkHeatMap, workCounts } from '../components/WorkHeatMap';
import { useAppState } from '../context';
import type { HistoryItem } from '../types';
import { historySearch } from '../../server/history';
import { trainerIds } from '../trainers/model';
import { displayLevel } from '../trainers/levels';
import { loadProgress } from '../trainers/progress';

export type SidebarPageId = 'home' | 'calendar' | 'chatbot' | 'live-classes' | 'live-class-recordings' | 'live-workshop' | 'live-workshop-resources' | 'learn' | 'analytics' | 'analytics-errors' | 'skill-trainers' | 'interviews' | 'community';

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
  interviews: {
    id: 'interviews',
    title: 'Interviews',
    route: '/interviews',
    icon: MessageCircle,
    boundary: 'Interview trials, curriculum, practice sessions and personal progress are unavailable locally.',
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
  if (page === 'calendar') return <CalendarPage />;
  if (page === 'live-classes') return <LiveTeachingPage kind="classes" tab="bookings" />;
  if (page === 'live-class-recordings') return <LiveTeachingPage kind="classes" tab="resources" />;
  if (page === 'live-workshop') return <LiveTeachingPage kind="workshop" tab="bookings" />;
  if (page === 'live-workshop-resources') return <LiveTeachingPage kind="workshop" tab="resources" />;
  if (page === 'learn') return <LearnPage />;
  if (page === 'analytics') return <AnalyticsPage />;
  if (page === 'analytics-errors') return <AnalyticsErrorsPage />;
  if (page === 'skill-trainers') return <SkillTrainersPage />;
  if (page === 'interviews') return <InterviewsPage />;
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
        <div><h1>Home</h1><p>Chat with Mai is unavailable in this local workspace.</p></div>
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

const interviewDestinations = [
  { title: 'Home', route: '/interviews' },
  { title: 'Curriculum', route: '/interviews/interview-curriculum' },
  { title: 'Interview Practice Bank', route: '/interviews/interview-practice-bank' },
  { title: 'Live Teaching', route: '/interviews/live-events' },
  { title: 'Interview Tutoring', route: '/interviews/interview-tutoring' },
] as const;

function InterviewsPage() {
  return <Shell>
    <section className="page-card sidebar-destination-page interviews-page" data-reference-status="shell-observed">
      <header className="interviews-heading"><div><span>FREE TRIAL</span><h1>Interviews</h1></div></header>
      <div id="interviews-access-boundary" className="interviews-boundary" role="status">
        <Info size={25} aria-hidden="true" />
        <div><h2>Interview content is unavailable locally</h2><p>The authorised Home destination did not expose a usable content body. No trial, session, video or personal progress is reproduced in this isolated evaluation.</p></div>
      </div>
      <section aria-labelledby="interview-destinations-title">
        <h2 id="interview-destinations-title">Interview destinations</h2>
        <div className="interview-destination-grid">
          {interviewDestinations.map((destination, index) => <article aria-labelledby={`interview-destination-${index}-title`} aria-describedby="interviews-access-boundary" key={destination.route} className="interview-destination-card" data-route={destination.route}>
            <span className="sidebar-catalogue-icon" aria-hidden="true"><MessageCircle size={22} /></span>
            <div><h3 id={`interview-destination-${index}-title`}>{destination.title}</h3><p>Connected destination unavailable locally</p></div>
          </article>)}
        </div>
      </section>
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
          return <Link aria-labelledby={`skill-trainer-${index}-title`} to={'/ucat/skill-trainers/' + id + '-trainer'} className="skill-trainer-card" key={trainer.title}>
            <span className="sidebar-catalogue-icon" aria-hidden="true"><Icon size={25} /></span>
            <div className="sidebar-catalogue-copy">
              <span className="sidebar-catalogue-eyebrow">{trainer.section}</span>
              <h2 id={`skill-trainer-${index}-title`}>{trainer.title}</h2>
              <p>{trainer.detail}</p>
              <span className="skill-level-boundary">Level: <strong>{progress.history.length || progress.draft || !progress.automatic || progress.level !== 1 ? displayLevel(progress.level) : 'N/A'}</strong>{progress.draft && ' · Resume'}</span>
            </div>
          </Link>;
        })}
      </div>
    </section>
  </Shell>;
}

const analyticsSections = ['Overall', 'VR', 'DM', 'QR', 'SJ'] as const;
const mockSections = ['Full Mocks', 'Verbal Reasoning', 'Decision Making', 'Quantitative Reasoning', 'Situational Judgement'] as const;
const questionTypeSections = ['Verbal Reasoning', 'Decision Making', 'Quantitative Reasoning', 'Situational Judgement'] as const;
const analyticsRangeDescriptions = {
  '7 D': 'the last 7 days',
  '30 D': 'the last 30 days',
  '90 D': 'the last 90 days',
  '1 Y': 'the last year',
} as const;

function analyticsTabId(prefix: 'performance' | 'mock', value: string) {
  return `analytics-${prefix}-tab-${value.toLowerCase().replaceAll(' ', '-')}`;
}

function moveAnalyticsTab<T extends string>(
  event: ReactKeyboardEvent<HTMLButtonElement>,
  tabs: readonly T[],
  current: T,
  select: (value: T) => void,
  prefix: 'performance' | 'mock',
) {
  const currentIndex = tabs.indexOf(current);
  let nextIndex: number | undefined;

  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
  if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  if (event.key === 'Home') nextIndex = 0;
  if (event.key === 'End') nextIndex = tabs.length - 1;
  if (nextIndex === undefined) return;

  event.preventDefault();
  const next = tabs[nextIndex];
  select(next);
  document.getElementById(analyticsTabId(prefix, next))?.focus();
}

function AnalyticsPage() {
  const [performanceSection, setPerformanceSection] = useState<(typeof analyticsSections)[number]>('Overall');
  const [timeRange, setTimeRange] = useState<'7 D' | '30 D' | '90 D' | '1 Y'>('1 Y');
  const [mockSection, setMockSection] = useState<(typeof mockSections)[number]>('Full Mocks');

  return <Shell>
    <section className="page-card sidebar-destination-page analytics-page" data-reference-status="functional-partial">
      <header className="analytics-heading">
        <h1>Performance</h1>
        <button type="button" className="analytics-export" disabled>EXPORT RESULTS</button>
      </header>

      <div className="analytics-mai-boundary">
        <span className="sidebar-catalogue-icon" aria-hidden="true"><MessageCircle size={24} /></span>
        <strong>Ask Mai about my performance and recommended next steps</strong>
        <button type="button" className="button primary" disabled>ASK MAI</button>
      </div>

      <section className="analytics-section" aria-labelledby="performance-over-time-title">
        <h2 id="performance-over-time-title">Performance Over Time</h2>
        <div className="analytics-tabs" role="tablist" aria-label="Performance section">
          {analyticsSections.map((value) => <button
            type="button"
            role="tab"
            id={analyticsTabId('performance', value)}
            aria-controls="analytics-performance-panel"
            aria-selected={performanceSection === value}
            tabIndex={performanceSection === value ? 0 : -1}
            key={value}
            onClick={() => setPerformanceSection(value)}
            onKeyDown={(event) => moveAnalyticsTab(event, analyticsSections, performanceSection, setPerformanceSection, 'performance')}
          >{value}</button>)}
        </div>
        <div className="analytics-summary-grid">
          {['Questions', 'Active Days', 'Overall Accuracy'].map((label) => <div key={label}><span>{label}</span><strong>Unavailable locally</strong></div>)}
          <div className="analytics-range" role="group" aria-label="Performance time range">{(['7 D', '30 D', '90 D', '1 Y'] as const).map((value) => <button type="button" aria-pressed={timeRange === value} key={value} onClick={() => setTimeRange(value)}>{value}</button>)}</div>
        </div>
        <AnalyticsUnavailable
          id="analytics-performance-panel"
          labelledBy={analyticsTabId('performance', performanceSection)}
          detail={`${performanceSection} performance history for ${analyticsRangeDescriptions[timeRange]} is not loaded in this isolated evaluation.`}
        />
      </section>

      <section className="analytics-section" aria-labelledby="mock-performance-title">
        <div className="analytics-section-heading"><h2 id="mock-performance-title">Mock Performance</h2><button type="button" disabled>Scaled Score</button></div>
        <div className="analytics-tabs wide" role="tablist" aria-label="Mock performance section">
          {mockSections.map((value) => <button
            type="button"
            role="tab"
            id={analyticsTabId('mock', value)}
            aria-controls="analytics-mock-panel"
            aria-selected={mockSection === value}
            tabIndex={mockSection === value ? 0 : -1}
            key={value}
            onClick={() => setMockSection(value)}
            onKeyDown={(event) => moveAnalyticsTab(event, mockSections, mockSection, setMockSection, 'mock')}
          >{value}</button>)}
        </div>
        <AnalyticsUnavailable
          id="analytics-mock-panel"
          labelledBy={analyticsTabId('mock', mockSection)}
          detail={`${mockSection} analytics are unavailable until local verified results exist.`}
        />
      </section>

      <AnalyticsQuestionTypeSection title="Performance by Question Type" />
      <AnalyticsQuestionTypeSection title="Timing by Question Type" />
    </section>
  </Shell>;
}

function AnalyticsQuestionTypeSection({ title }: { title: 'Performance by Question Type' | 'Timing by Question Type' }) {
  return <section className="analytics-section analytics-question-types" aria-labelledby={`${title.replaceAll(' ', '-').toLowerCase()}-title`}>
    <div className="analytics-section-heading"><h2 id={`${title.replaceAll(' ', '-').toLowerCase()}-title`}>{title}</h2><button type="button" disabled>Most recent 50% of attempts</button></div>
    <div className="analytics-legend"><span>My Performance</span><span>Average</span></div>
    <div className="analytics-type-grid">
      {questionTypeSections.map((section) => <article key={section}><span>{section}</span><strong>Unavailable locally</strong></article>)}
    </div>
  </section>;
}

function AnalyticsUnavailable({ id, labelledBy, detail }: { id: string; labelledBy: string; detail: string }) {
  return <div className="analytics-unavailable" id={id} role="tabpanel" aria-labelledby={labelledBy} aria-live="polite" aria-atomic="true" tabIndex={0}><Info size={20} aria-hidden="true" /><div><strong>Analytics data is unavailable</strong><p>{detail}</p></div></div>;
}

const errorSections = ['Verbal Reasoning', 'Decision Making', 'Quantitative Reasoning', 'Situational Judgement'] as const;
const errorRanges = ['All Time', 'Last 7 Days', 'Last 30 Days', 'Last 12 Months'] as const;
const errorReasons = [
  "Didn't read fast enough",
  "Didn't understand vocabulary",
  'Fell for a wrong answer trap',
  'Made a logical reasoning error',
  'Misread the question stem',
  'Ran out of time',
  'Used prior knowledge',
  'Not specified',
] as const;

function AnalyticsErrorsPage() {
  const [section, setSection] = useState<(typeof errorSections)[number]>('Verbal Reasoning');
  const [range, setRange] = useState<(typeof errorRanges)[number]>('All Time');
  const [reason, setReason] = useState<(typeof errorReasons)[number]>(errorReasons[0]);

  return <Shell>
    <section className="page-card sidebar-destination-page analytics-errors-page" data-reference-status="functional-partial">
      <header className="error-log-heading">
        <h1>Errors</h1>
        <div className="error-log-filters" role="group" aria-label="Error log filters">
          <label><select aria-label="UCAT section" value={section} onChange={(event) => setSection(event.target.value as (typeof errorSections)[number])}>{errorSections.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label><select aria-label="Time period" value={range} onChange={(event) => setRange(event.target.value as (typeof errorRanges)[number])}>{errorRanges.map((value) => <option key={value}>{value}</option>)}</select></label>
        </div>
      </header>

      <div className="error-log-notice" role="status"><Info size={19} aria-hidden="true" /><p>Error-response counts are unavailable locally. Selecting error reasons during question review provides more meaningful feedback in the connected service.</p></div>

      <section className="error-log-section" aria-labelledby="error-statistics-title">
        <h2 id="error-statistics-title">Statistics</h2>
        <div className="error-statistics-table-wrap">
          <table className="error-statistics-table">
            <thead><tr><th scope="col">Reason</th><th scope="col">Questions</th><th scope="col">Frequency</th><th scope="col">Favourites</th><th scope="col">Actions</th></tr></thead>
            <tbody>{errorReasons.map((value) => <tr key={value}><th scope="row">{value}</th><td>Unavailable locally</td><td>Unavailable locally</td><td>Unavailable locally</td><td><button type="button" disabled>{value === 'Not specified' ? 'REVIEW' : 'ADVICE ON HOW TO FIX?'}</button></td></tr>)}</tbody>
          </table>
        </div>
        <button type="button" className="error-add-reason" disabled><span aria-hidden="true">＋</span> Add Custom Reason</button>
      </section>

      <ErrorLogUnavailable title="Errors per Question Type" detail={`${section} error rates for ${range.toLowerCase()} are unavailable in this isolated evaluation.`} />

      <section className="error-log-section error-over-time" aria-labelledby="errors-over-time-title">
        <div className="error-log-section-heading">
          <h2 id="errors-over-time-title">Errors Over Time</h2>
          <label><select aria-label="Error reason" value={reason} onChange={(event) => setReason(event.target.value as (typeof errorReasons)[number])}>{errorReasons.map((value) => <option key={value}>{value}</option>)}</select></label>
        </div>
        <div className="error-log-chart-unavailable" role="status"><Info size={22} aria-hidden="true" /><strong>No data available</strong><p>{reason} history is unavailable locally.</p></div>
      </section>
    </section>
  </Shell>;
}

function ErrorLogUnavailable({ title, detail }: { title: string; detail: string }) {
  return <section className="error-log-section" aria-labelledby={`${title.replaceAll(' ', '-').toLowerCase()}-title`}>
    <h2 id={`${title.replaceAll(' ', '-').toLowerCase()}-title`}>{title}</h2>
    <div className="error-log-empty" role="status"><BarChart3 size={30} aria-hidden="true" /><strong>No Error log data available</strong><p>{detail}</p></div>
  </section>;
}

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
        {days.map((day) => <td key={day.getTime()} />)}
      </tr>;
    })}</tbody>
  </table>;
}

function CalendarPage() {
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
            <tbody>{Array.from({ length: 6 }, (_, row) => <tr key={row}>{days.slice(row * 7, row * 7 + 7).map((day) => <td key={day.getTime()} aria-label={dateFormatter.format(day)} className={sameMonth(day, anchor) ? '' : 'outside-month'}>
              <span aria-current={sameDate(day, today) ? 'date' : undefined}>{day.getDate()}</span>
            </td>)}</tr>)}</tbody>
          </table>}
        </div>
        <p className="calendar-data-boundary" role="status">No personal events are loaded in this isolated evaluation. Creating, moving and editing events is unavailable.</p>
      </div>

      <section className="calendar-resources" aria-labelledby="calendar-resources-title">
        <div className="calendar-resources-heading">
          <h2 id="calendar-resources-title">Resources</h2>
          <select aria-label="Resource type" disabled><option>All Resource Types</option></select>
          <div className="calendar-resource-search"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Search resources" placeholder="Search" disabled /></div>
        </div>
        <div className="calendar-resource-empty" role="status">
          <Info size={20} aria-hidden="true" />
          <div><h3>Resource data is unavailable</h3><p>Connected course, QBank and mock resources are not copied into this local evaluation.</p></div>
        </div>
      </section>
    </section>
  </Shell>;
}
