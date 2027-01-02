import { Component, lazy, Suspense, useLayoutEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useMatch, useNavigationType } from 'react-router-dom';
import { pauseStudy, studyPaused, useProfile } from './profile';
import { AppStateProvider } from './context';
import { Practice } from './pages/Practice';
import { Exam } from './pages/Exam';
import { Results, ResultsAndReview } from './pages/Results';
import { Review } from './pages/Review';
import { SidebarPage } from './pages/SidebarPages';
import './styles/guide.css';
import { introductionPath, writtenPath } from './admissions';
const PracticeGuide = lazy(() => import('./pages/PracticeGuide').then(page => ({ default: page.PracticeGuide })));
const PreparationModule = lazy(() => import('./pages/PracticeGuide').then(page => ({ default: page.PreparationModule })));
const Trainer = lazy(() => import('./pages/Trainer'));
const Teaching = lazy(() => import('./pages/Teaching'));
const Account = lazy(() => import('./pages/LocalAccount'));
const InterviewPractice = lazy(() => import('./pages/InterviewPractice'));
const LocalAdmissions = lazy(() => import('./pages/LocalAdmissions'));
const Library = lazy(() => import('./pages/Library'));
const Analytics = lazy(() => import('./pages/Analytics'));
const AnalyticsErrors = lazy(() => import('./pages/AnalyticsErrors'));
const LocalExam = lazy(() => import('./fullMock/LocalExam'));
const Mocks = lazy(() => import('./pages/Mocks').then(page => ({ default: page.Mocks })));
const History = lazy(() => import('./pages/History').then(page => ({ default: page.History })));

// Keep the timed player in the initial bundle. A slow or interrupted page
// download must never run down an exam clock or leave a blank route.
class DeferredPage extends Component<{ children: ReactNode; name: string }> {
  state = { failed: false };
  private recovery?: AbortController;
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    if (!import.meta.env.PROD || import.meta.env.VITE_STATIC_DEMO !== 'true' ||
        import.meta.env.VITE_OFFLINE_PREVIEW === 'true' || !(error instanceof Error) ||
        !/dynamically imported module|importing a module script failed|unable to preload css/i.test(error.message)) return;
    this.recovery = new AbortController();
    void recoverStalePage(this.recovery.signal);
  }
  componentWillUnmount() { this.recovery?.abort(); }
  render() {
    const { name, children } = this.props;
    if (this.state.failed) return <main className="page-card" role="alert">
      <h1>Could not open {name}</h1>
      <p>Check your connection and reload this page.</p>
      <button className="button primary" onClick={() => window.location.reload()}>Reload</button>
    </main>;
    return <Suspense fallback={<p role="status">Opening {name}…</p>}>{children}</Suspense>;
  }
}

// Publishing replaces Vite's hashed route files. Only refresh a failed route
// when the host actually offers a different entry, once per outdated build.
async function recoverStalePage(signal: AbortSignal) {
  const route = window.location.href;
  const base = import.meta.env.BASE_URL;
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src');
  if (!entry?.startsWith(base + 'assets/index-')) return;
  const key = base + 'recovered-entry';
  try {
    if (sessionStorage.getItem(key) === entry) return;
    const response = await fetch(base, { cache: 'no-store', signal });
    if (!response.ok) return;
    const html = await response.text();
    const next = html.match(/<script\b[^>]*\bsrc="([^"]+\/assets\/index-[\w-]+\.js)"/i)?.[1];
    if (!next?.startsWith(base + 'assets/index-') || entry === next ||
        signal.aborted || location.href !== route) return;
    sessionStorage.setItem(key, entry);
    window.location.reload();
  } catch {
    // Offline, storage disabled or already left this page. Keep manual Reload.
  }
}

const SavedReview = import.meta.env.DEV && import.meta.env.VITE_SAVED_REVIEW === 'true'
  ? lazy(() => import('./pages/SavedReview')) : null;

export default function App() {
  const { accessible } = useProfile();
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-high-contrast', accessible);
  }, [accessible]);
  const resultsId = useMatch('/results/:id')?.params.id;
  const practiceStep = useMatch('/ucat/qbank/practice/:step')?.params.step;
  const navigation = useNavigationType();
  const exited = Boolean(useMatch('/signed-out'));
  useLayoutEffect(()=>{ if(exited)pauseStudy(true); },[exited]);
  useLayoutEffect(() => {
    // History rows can be far down the page. A new Results visit starts at
    // the summary. Preserve native Back/Forward restoration from Review.
    if ((resultsId || practiceStep) && navigation !== 'POP') window.scrollTo(0, 0);
  }, [resultsId, practiceStep, navigation]);

  if(!exited && studyPaused())return <Navigate to="/signed-out" replace/>;
  return (
    <AppStateProvider>
      <Routes>
        <Route path="/" element={<SidebarPage page="home" />} />
        <Route path="/library" element={<Navigate to="/library/bookmarks" replace />} />
        <Route path="/library/:tab" element={<DeferredPage key="library" name="My Library"><Library /></DeferredPage>} />
        <Route path="/ucat/qbank/practice/*" element={<Practice />} />
        {SavedReview && <Route path="/ucat/qbank/saved" element={<DeferredPage key="saved" name="saved questions"><SavedReview /></DeferredPage>} />}
        <Route path="/ucat/qbank/subtest-mocks/:sectionId?" element={<DeferredPage key="subtest" name="Subtest Mocks"><Mocks kind="subtest" /></DeferredPage>} />
        <Route path="/private/full-1/:attempt" element={<DeferredPage key="local" name="Full Mock 1"><LocalExam /></DeferredPage>} />
        <Route path="/ucat/qbank/full-exam-mocks" element={<DeferredPage key="full" name="Full Mocks"><Mocks kind="full" /></DeferredPage>} />
        <Route path="/ucat/qbank/history/*" element={<DeferredPage key="history" name="History"><History /></DeferredPage>} />
        <Route path="/attempt/:id" element={<Exam />} />
        <Route element={<ResultsAndReview />}>
          <Route path="/results/:id" element={<Results />} />
          <Route path="/review/:id/:questionNumber?" element={<Review />} />
        </Route>
        <Route path="/ucat/calendar" element={<SidebarPage page="calendar" />} />
        <Route path="/ucat/chatbot" element={<SidebarPage page="chatbot" />} />
        <Route path="/teaching/classes/bookings" element={<SidebarPage page="live-classes" />} />
        <Route path="/teaching/classes/weekly-classes" element={<SidebarPage page="live-class-recordings" />} />
        <Route path="/teaching/workshop/bookings" element={<SidebarPage page="live-workshop" />} />
        <Route path="/teaching/workshop/resources" element={<SidebarPage page="live-workshop-resources" />} />
        <Route path="/ucat/learn" element={<SidebarPage page="learn" />} />
        <Route path="/ucat/learn/module/:moduleId" element={<DeferredPage key="module" name="module"><PreparationModule /></DeferredPage>} />
        <Route path="/ucat/learn/:topic/:lesson" element={<DeferredPage key="guide" name="practice guide"><PracticeGuide /></DeferredPage>} />
        <Route path={introductionPath + ':lesson'} element={<DeferredPage key="introduction" name="introduction"><PracticeGuide book="introduction" /></DeferredPage>} />
        <Route path={writtenPath + ':lesson'} element={<DeferredPage key="written" name="written guide"><PracticeGuide book="written" /></DeferredPage>} />
        <Route path="/ucat/analytics/performance" element={<DeferredPage key="performance" name="Performance"><Analytics /></DeferredPage>} />
        <Route path="/ucat/analytics/error-log" element={<DeferredPage key="errors" name="Errors"><AnalyticsErrors /></DeferredPage>} />
        <Route path="/ucat/skill-trainers" element={<SidebarPage page="skill-trainers" />} />
        <Route path="/ucat/skill-trainers/:trainer" element={<DeferredPage key="trainer" name="trainer"><Trainer /></DeferredPage>} />
        <Route path="/interviews/interview-practice-bank/*" element={<DeferredPage key="interview" name="Interview Practice"><InterviewPractice /></DeferredPage>} />
        <Route path="/university-admission/:resource" element={<DeferredPage key="admissions" name="Admissions"><LocalAdmissions /></DeferredPage>} />
        {['/profile/:section', '/orientation', '/walkthrough-videos', '/platform-updates', '/contact-us', '/signed-out'].map(path =>
          <Route key={path} path={path} element={<DeferredPage key={path} name="Account"><Account /></DeferredPage>} />)}
        {['/ucat/interviews/module/:module', '/interviews/events/:event', '/interviews', '/interviews/interview-curriculum', '/interviews/live-events',
          '/interviews/interview-tutoring', '/teaching/simulated-exam', '/tutoring'].map(path =>
          <Route key={path} path={path} element={<DeferredPage key={path} name="resources"><Teaching /></DeferredPage>} />)}
        <Route path="/community" element={<SidebarPage page="community" />} />
        <Route path="*" element={<Navigate to="/ucat/qbank/practice/subtest" replace />} />
      </Routes>
    </AppStateProvider>
  );
}
