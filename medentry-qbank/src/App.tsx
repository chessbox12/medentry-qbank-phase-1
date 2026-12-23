import { Navigate, Route, Routes } from 'react-router-dom';
import { AppStateProvider } from './context';
import { Practice } from './pages/Practice';
import { Mocks } from './pages/Mocks';
import { History } from './pages/History';
import { Exam } from './pages/Exam';
import { Results } from './pages/Results';
import { Review } from './pages/Review';

export default function App() {
  return (
    <AppStateProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/ucat/qbank/practice/subtest" replace />} />
        <Route path="/ucat/qbank/practice/*" element={<Practice />} />
        <Route path="/ucat/qbank/subtest-mocks" element={<Mocks kind="subtest" />} />
        <Route path="/ucat/qbank/full-exam-mocks" element={<Mocks kind="full" />} />
        <Route path="/ucat/qbank/history" element={<History />} />
        <Route path="/attempt/:id" element={<Exam />} />
        <Route path="/results/:id" element={<Results />} />
        <Route path="/review/:id/:questionNumber?" element={<Review />} />
        <Route path="*" element={<Navigate to="/ucat/qbank/practice/subtest" replace />} />
      </Routes>
    </AppStateProvider>
  );
}
