import { useMemo, useState } from 'react';
import { AlertTriangle, Info, Play, RotateCcw, Sparkles } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAppState } from '../context';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import type { ResponseValue, ReviewQuestion, Section } from '../types';

type Step = 'subtest' | 'category' | 'time';
const practiceRoot = '/ucat/qbank/practice';
const timedVrChoices = Array.from({ length: 11 }, (_, index) => ({ questions: (index + 1) * 4, minutes: (index + 1) * 2 }));
const questionsPerUnit: Record<Section, number> = { VR: 4, DM: 5, QR: 4, SJT: 4 };
const categories: Record<Section, string[]> = {
  VR: ['Reading Comprehension', 'T/F/CT'],
  DM: ['Syllogisms', 'Logical Puzzles', 'Probability', 'Venn Diagrams', 'Interpreting Information'],
  QR: ['Tables', 'Percentages', 'Charts', 'Ratios'],
  SJT: ['Appropriateness', 'Importance'],
};

export function Practice() {
  const { data, loading, error, refresh } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const routeStep = location.pathname.split('/').at(-1);
  const step: Step = routeStep === 'category' || routeStep === 'time' ? routeStep : 'subtest';
  const [section, setSection] = useState<Section | null>(() => sessionStorage.getItem('practice-section') as Section | null);
  const activeSection: Section = section ?? 'VR';
  const [selectedCategories, setSelectedCategories] = useState<string[]>(() => {
    try { return JSON.parse(sessionStorage.getItem('practice-categories') ?? '[]') as string[]; }
    catch { return []; }
  });
  const [mode, setMode] = useState<'timed' | 'untimed'>('timed');
  const [count, setCount] = useState(4);
  const [units, setUnits] = useState(1);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [retryIncorrect, setRetryIncorrect] = useState(false);
  const [actionError, setActionError] = useState('');
  const incomplete = useMemo(() => data?.attempts.filter((attempt) => attempt.activityType === 'practice' && attempt.status !== 'submitted') ?? [], [data]);

  const chooseSection = (value: Section) => {
    const fixtureCount = data?.fixtureCounts[value] ?? questionsPerUnit[value];
    setSection(value);
    setSelectedCategories([]);
    setMode('timed');
    setUnits(1);
    setCount(value === 'VR' ? Math.min(4, fixtureCount) : fixtureCount);
    sessionStorage.setItem('practice-section', value);
    sessionStorage.removeItem('practice-categories');
    navigate(`${practiceRoot}/category`);
  };
  const chooseCategories = (values: string[]) => {
    setSelectedCategories(values);
    sessionStorage.setItem('practice-categories', JSON.stringify(values));
    navigate(`${practiceRoot}/time`);
  };
  const start = async () => {
    if (!section) setSection(activeSection);
    setBusy(true);
    setActionError('');
    try {
      let retryQuestionIds: string[] | undefined;
      if (retryIncorrect) {
        const completed = data?.attempts.filter((attempt) => attempt.activityType === 'practice' && attempt.section === activeSection && attempt.status === 'submitted') ?? [];
        const attempts = await Promise.all(completed.map((attempt) => api.attempt(attempt.id)));
        retryQuestionIds = Array.from(new Set(attempts.flatMap((attempt) => (attempt.review ?? []).filter((question) => !isCorrect(question, attempt.responses[question.id])).map((question) => question.id))));
        if (!retryQuestionIds.length) throw new Error(`There are no incorrect ${sectionNames[activeSection]} questions to retry.`);
      }
      const attempt = await api.start({ activityType: 'practice', section: activeSection, categories: selectedCategories, questionCount: count, mode, retryQuestionIds });
      await refresh(); navigate(`/attempt/${attempt.id}`);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Practice could not be started.');
    } finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true);
    try { await Promise.all(incomplete.map((attempt) => api.remove(attempt.id))); await refresh(); setDialog(false); }
    finally { setBusy(false); }
  };
  const fixtureCount = data?.fixtureCounts[activeSection] ?? questionsPerUnit[activeSection];
  const unitSize = Math.max(1, Math.min(questionsPerUnit[activeSection], fixtureCount));
  const maxUnits = Math.max(1, Math.floor(fixtureCount / unitSize));
  const chooseMode = (value: 'timed' | 'untimed') => {
    setMode(value);
    if (value === 'untimed') {
      setUnits(1);
      setCount(unitSize);
    } else {
      setCount(activeSection === 'VR' ? Math.min(4, fixtureCount) : fixtureCount);
    }
  };
  const updateUnits = (value: number) => {
    const nextUnits = Math.max(1, Math.min(maxUnits, Number.isFinite(value) ? value : 1));
    setUnits(nextUnits);
    setCount(nextUnits * unitSize);
  };

  return (
    <Shell>
      <div className="page-card practice-page">
        <div className={`practice-heading ${incomplete.length > 0 ? 'has-incomplete' : ''}`}>
          <h1>Practice</h1>
          {incomplete.length > 0 && <div className="incomplete-banner"><span>You have {incomplete.length} incomplete QBank practice {incomplete.length === 1 ? 'attempt' : 'attempts'}.</span><div><button className="button primary" onClick={() => navigate(`/attempt/${incomplete[0].id}`)}>CONTINUE</button><button className="button outline" onClick={() => setDialog(true)}>CLEAR</button></div></div>}
        </div>
        <div className="practice-layout">
          <aside className="setup-rail">
            <div className={`setup-step ${step === 'subtest' ? 'current' : ''} ${section ? 'done' : ''}`} onClick={() => navigate(`${practiceRoot}/subtest`)}><span>1</span><div><small>{step !== 'subtest' ? 'Subtest' : ''}</small>{step !== 'subtest' ? sectionNames[activeSection] : 'Subtest'}</div></div>
            <div className={`setup-step ${step === 'category' ? 'current' : ''} ${selectedCategories.length ? 'done' : ''}`} onClick={() => step === 'time' && navigate(`${practiceRoot}/category`)}><span>2</span><div><small>{step === 'time' ? 'Category' : ''}</small>{step === 'time' ? (selectedCategories.length === categories[activeSection].length ? 'All Question Types' : selectedCategories.join(', ')) : 'Category'}</div></div>
            <div className={`setup-step ${step === 'time' ? 'current' : ''}`}><span>3</span><div>Time</div></div>
            <label className="switch-row" title="Power Up with AI is unavailable in the isolated Phase 1 build"><input type="checkbox" disabled aria-label="Power Up with AI (unavailable in Phase 1)" /><i /><span><Sparkles size={16} />Power Up with AI</span><Info size={14} /></label>
            <label className="switch-row"><input type="checkbox" checked={retryIncorrect} onChange={(event) => setRetryIncorrect(event.target.checked)} /><i /><span><RotateCcw size={16} />Retry incorrect</span><Info size={14} /></label>
          </aside>
          <section className="setup-content" key={step}>
            {loading && <p>Loading QBank…</p>}{(error || actionError) && <p className="error-text">{error || actionError}</p>}
            {step === 'subtest' && data && <>
              <div className="setup-title-row"><h2>Subtest</h2><button className="text-button" onClick={() => navigate('/ucat/qbank/history')}>View previous attempts</button></div>
              <p className="setup-prompt">Which subtest would you like to practice?</p>
              <div className="subtest-grid">
                {(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value, index) => <button key={value} className={`subtest-card ${section === value ? 'selected' : ''}`} onClick={() => chooseSection(value)}>
                  <div className="subtest-card-top"><span className="section-bubble"><SectionIcon section={value} size={24} /></span><strong>{sectionNames[value]}</strong></div>
                  <div className="progress-line"><i style={{ width: `${index === 3 ? 0 : [98, 97, 100][index]}%` }} /><span>{index === 3 ? 0 : [98, 97, 100][index]}%</span></div>
                </button>)}
              </div>
            </>}
            {step === 'category' && <>
              <h2>Category</h2>
              <button className={`category-card all ${selectedCategories.length === categories[activeSection].length ? 'selected' : ''}`} onClick={() => chooseCategories(categories[activeSection])}>All {sectionNames[activeSection]} Question Types</button>
              {categories[activeSection].map((category) => <button key={category} className={`category-card ${selectedCategories.includes(category) ? 'selected' : ''}`} onClick={() => chooseCategories([category])}>{category}<AlertTriangle size={15} /></button>)}
            </>}
            {step === 'time' && data && <>
              <h2>Time</h2>
              <p>Would you like this attempt to be timed (recommended) or untimed?</p>
              <div className="choice-row" role="tablist" aria-label="Practice timing"><button role="tab" aria-selected={mode === 'timed'} className={mode === 'timed' ? 'selected' : ''} onClick={() => chooseMode('timed')}>TIMED</button><button role="tab" aria-selected={mode === 'untimed'} className={mode === 'untimed' ? 'selected' : ''} onClick={() => chooseMode('untimed')}>UNTIMED</button></div>
              {mode === 'timed' ? <div className="mode-panel" role="tabpanel" aria-label="TIMED" key="timed">
                <p className="time-prompt">How much time would you like to spend (approximately)?</p>
                <div className="size-grid">{(activeSection === 'VR' ? timedVrChoices : [{ questions: data.fixtureCounts[activeSection], minutes: Math.max(1, Math.ceil(data.fixtureCounts[activeSection] / 2)) }]).map(({ questions, minutes }) => {
                  const unavailable = questions > data.fixtureCounts[activeSection];
                  return <button key={questions} className={count === questions ? 'selected' : ''} disabled={unavailable} aria-label={`${minutes} mins, 0 seconds — ${questions} Questions${unavailable ? ' (unavailable)' : ''}`} title={unavailable ? 'This size will be available when the complete bank is integrated.' : undefined} onClick={() => setCount(questions)}><strong>{minutes} mins, 0 seconds</strong><span>{questions} Questions</span></button>;
                })}</div>
                <p className="practice-recommendation">If you would like to do longer timed practice, we recommend you do a <button onClick={() => navigate('/ucat/qbank/subtest-mocks')}>Subtest Mock</button> or a <button onClick={() => navigate('/ucat/qbank/full-exam-mocks')}>Full Mock</button>.</p>
                <button className="button primary start-practice" disabled={busy} onClick={start}>START PRACTICE <Play size={18} /></button>
              </div> : <div className="mode-panel untimed-panel" role="tabpanel" aria-label="UNTIMED" key="untimed">
                <div className="untimed-advice"><Info size={15} /><p>We recommend that you select timed practice to simulate the live UCAT and so more accurate feedback can be provided.</p></div>
                <h3>How many questions / units would you like to practice?</h3>
                <label className="unit-input"><span>Number of units</span><input aria-label="Number of units" type="number" min={1} max={maxUnits} value={units} onChange={(event) => updateUnits(event.currentTarget.valueAsNumber)} /></label>
                <p className="untimed-question-count">{units * unitSize} Questions</p>
                <button className="button primary start-practice" disabled={busy} onClick={start}>START PRACTICE <Play size={18} /></button>
              </div>}
            </>}
          </section>
        </div>
      </div>
      {dialog && <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><h2>Clear unfinished attempts?</h2><p>This removes {incomplete.length} unfinished attempt{incomplete.length === 1 ? '' : 's'}. Completed results are not affected.</p><div className="modal-actions"><button className="button outline" onClick={() => setDialog(false)}>CANCEL</button><button className="button primary" disabled={busy} onClick={clear}>CLEAR</button></div></div></div>}
    </Shell>
  );
}

function isCorrect(question: ReviewQuestion, response: ResponseValue | undefined) {
  if (response === undefined || response === '') return false;
  const correct = question.correct;
  if (typeof correct === 'string') return response === correct;
  if (typeof response !== 'object') return false;
  return Object.keys(correct).every((key) => response[key] === correct[key]);
}
