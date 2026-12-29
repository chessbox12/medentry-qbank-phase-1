import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppStateProvider } from './context';
import { Practice } from './pages/Practice';
import { Mocks } from './pages/Mocks';
import { History } from './pages/History';
import { Exam } from './pages/Exam';
import { Results } from './pages/Results';
import { Review } from './pages/Review';
import { SidebarPage } from './pages/SidebarPages';

const SavedReview = import.meta.env.DEV && import.meta.env.VITE_SAVED_REVIEW === 'true'
  ? lazy(() => import('./pages/SavedReview')) : null;

export default function App() {
  return (
    <AppStateProvider>
      <Routes>
        <Route path="/" element={<SidebarPage page="home" />} />
        <Route path="/ucat/qbank/practice/*" element={<Practice />} />
        {SavedReview && <Route path="/ucat/qbank/saved" element={<Suspense fallback="Opening saved questions…"><SavedReview /></Suspense>} />}
        <Route path="/ucat/qbank/subtest-mocks" element={<Mocks kind="subtest" />} />
        <Route path="/ucat/qbank/full-exam-mocks" element={<Mocks kind="full" />} />
        <Route path="/ucat/qbank/history/*" element={<History />} />
        <Route path="/attempt/:id" element={<Exam />} />
        <Route path="/results/:id" element={<Results />} />
        <Route path="/review/:id/:questionNumber?" element={<Review />} />
        <Route path="/ucat/calendar" element={<SidebarPage page="calendar" />} />
        <Route path="/ucat/chatbot" element={<SidebarPage page="chatbot" />} />
        <Route path="/teaching/classes/bookings" element={<SidebarPage page="live-classes" />} />
        <Route path="/teaching/classes/weekly-classes" element={<SidebarPage page="live-class-recordings" />} />
        <Route path="/teaching/workshop/bookings" element={<SidebarPage page="live-workshop" />} />
        <Route path="/teaching/workshop/resources" element={<SidebarPage page="live-workshop-resources" />} />
        <Route path="/ucat/learn" element={<SidebarPage page="learn" />} />
        <Route path="/ucat/analytics/performance" element={<SidebarPage page="analytics" />} />
        <Route path="/ucat/analytics/error-log" element={<SidebarPage page="analytics-errors" />} />
        <Route path="/ucat/skill-trainers" element={<SidebarPage page="skill-trainers" />} />
        <Route path="/interviews" element={<SidebarPage page="interviews" />} />
        <Route path="/community" element={<SidebarPage page="community" />} />
        <Route path="*" element={<Navigate to="/ucat/qbank/practice/subtest" replace />} />
      </Routes>
    </AppStateProvider>
  );
}
