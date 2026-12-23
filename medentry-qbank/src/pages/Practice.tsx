import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, Info, RotateCcw, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAppState } from '../context';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import type { Section } from '../types';

type Step = 'subtest' | 'category' | 'time';
const categories: Record<Section, string[]> = {
  VR: ['Reading Comprehension', 'T/F/CT'],
  DM: ['Syllogisms', 'Logical Puzzles', 'Probability', 'Venn Diagrams'],
  QR: ['Tables', 'Percentages', 'Charts', 'Ratios'],
  SJT: ['Appropriateness', 'Importance'],
};

export function Practice() {
  const { data, loading, error, refresh } = useAppState();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('subtest');
  const [section, setSection] = useState<Section | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [mode, setMode] = useState<'timed' | 'untimed'>('timed');
  const [count, setCount] = useState(4);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const incomplete = useMemo(() => data?.attempts.filter((attempt) => attempt.activityType === 'practice' && attempt.status !== 'submitted') ?? [], [data]);

  const chooseSection = (value: Section) => {
    setSection(value); setSelectedCategories([]); setCount(Math.min(4, data?.fixtureCounts[value] ?? 4)); setStep('category');
  };
  const toggleCategory = (value: string) => setSelectedCategories((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  const start = async () => {
    if (!section) return;
    setBusy(true);
    try {
      const attempt = await api.start({ activityType: 'practice', section, questionCount: count, mode });
      await refresh(); navigate(`/attempt/${attempt.id}`);
    } finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true);
    try { await Promise.all(incomplete.map((attempt) => api.remove(attempt.id))); await refresh(); setDialog(false); }
    finally { setBusy(false); }
  };

  return (
    <Shell>
      <div className="page-card practice-page">
        <div className="practice-heading"><h1>Practice</h1></div>
        {incomplete.length > 0 && <div className="incomplete-banner"><span>You have {incomplete.length} incomplete QBank practice {incomplete.length === 1 ? 'attempt' : 'attempts'}.</span><div><button className="button primary" onClick={() => navigate(`/attempt/${incomplete[0].id}`)}>CONTINUE</button><button className="button outline" onClick={() => setDialog(true)}>CLEAR</button></div></div>}
        <div className="practice-layout">
          <aside className="setup-rail">
            <div className={`setup-step ${step === 'subtest' ? 'current' : ''} ${section ? 'done' : ''}`} onClick={() => setStep('subtest')}><span>1</span><div><small>{section && step !== 'subtest' ? 'Subtest' : ''}</small>{section && step !== 'subtest' ? sectionNames[section] : 'Subtest'}</div></div>
            <div className={`setup-step ${step === 'category' ? 'current' : ''} ${selectedCategories.length ? 'done' : ''}`}><span>2</span><div>Category</div></div>
            <div className={`setup-step ${step === 'time' ? 'current' : ''}`}><span>3</span><div>Time</div></div>
            <label className="switch-row"><input type="checkbox" /><i /><span><Sparkles size={16} />Power Up with AI</span><Info size={14} /></label>
            <label className="switch-row"><input type="checkbox" /><i /><span><RotateCcw size={16} />Retry incorrect</span><Info size={14} /></label>
          </aside>
          <section className="setup-content">
            {loading && <p>Loading QBank…</p>}{error && <p className="error-text">{error}</p>}
            {step === 'subtest' && data && <>
              <div className="setup-title-row"><div><h2>Subtest</h2><p>Which subtest would you like to practice?</p></div><button className="text-button" onClick={() => navigate('/ucat/qbank/history')}>View previous attempts</button></div>
              <div className="subtest-grid">
                {(['VR', 'DM', 'QR', 'SJT'] as Section[]).map((value, index) => <button key={value} className={`subtest-card ${section === value ? 'selected' : ''}`} onClick={() => chooseSection(value)}>
                  <div className="subtest-card-top"><span className="section-bubble"><SectionIcon section={value} size={25} /></span><strong>{sectionNames[value]}</strong></div>
                  <div className="progress-line"><i style={{ width: `${index === 3 ? 0 : [98, 97, 100][index]}%` }} /><span>{index === 3 ? 0 : [98, 97, 100][index]}%</span></div>
                </button>)}
              </div>
            </>}
            {step === 'category' && section && <>
              <h2>Category</h2>
              <button className={`category-card all ${selectedCategories.length === categories[section].length ? 'selected' : ''}`} onClick={() => setSelectedCategories(selectedCategories.length === categories[section].length ? [] : categories[section])}>All {sectionNames[section]} Question Types</button>
              {categories[section].map((category) => <button key={category} className={`category-card ${selectedCategories.includes(category) ? 'selected' : ''}`} onClick={() => toggleCategory(category)}>{category}<AlertTriangle size={15} /></button>)}
              <div className="setup-actions"><button className="button outline" onClick={() => setStep('subtest')}><ChevronLeft size={15} />BACK</button><button className="button primary" disabled={!selectedCategories.length} onClick={() => setStep('time')}>CONTINUE</button></div>
            </>}
            {step === 'time' && section && data && <>
              <h2>Time</h2><p>How would you like to practise?</p>
              <div className="choice-row"><button className={`choice-card ${mode === 'timed' ? 'selected' : ''}`} onClick={() => setMode('timed')}><strong>Timed</strong><span>Work against an exam-style countdown.</span></button><button className={`choice-card ${mode === 'untimed' ? 'selected' : ''}`} onClick={() => setMode('untimed')}><strong>Untimed</strong><span>Track elapsed time without a deadline.</span></button></div>
              <h3 className="minor-heading">Number of questions</h3>
              <div className="size-grid">{Array.from(new Set([Math.min(4, data.fixtureCounts[section]), data.fixtureCounts[section]])).map((size) => <button key={size} className={count === size ? 'selected' : ''} onClick={() => setCount(size)}><strong>{size}</strong><span>{mode === 'timed' ? `${Math.max(1, Math.round(size / 2))} mins` : 'No time limit'}</span></button>)}</div>
              <p className="fixture-note"><Info size={15} />Phase 1 uses {data.fixtureCounts[section]} isolated temporary {section} questions. The complete bank will be integrated in Phase 2.</p>
              <div className="setup-actions"><button className="button outline" onClick={() => setStep('category')}><ChevronLeft size={15} />BACK</button><button className="button primary" disabled={busy} onClick={start}>START PRACTICE</button></div>
            </>}
          </section>
        </div>
      </div>
      {dialog && <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><h2>Clear unfinished attempts?</h2><p>This removes {incomplete.length} local Phase 1 attempt{incomplete.length === 1 ? '' : 's'}. Completed results are not affected.</p><div className="modal-actions"><button className="button outline" onClick={() => setDialog(false)}>CANCEL</button><button className="button primary" disabled={busy} onClick={clear}>CLEAR</button></div></div></div>}
    </Shell>
  );
}
