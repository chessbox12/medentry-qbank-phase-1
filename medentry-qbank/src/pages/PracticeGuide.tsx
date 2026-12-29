import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BookOpen, ChevronLeft, ExternalLink, List, Video } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { admissionsBooks } from '../admissions';
import '../styles/guide.css';

const modulePath = '/ucat/learn/module/57';
const moduleTitle = 'Module 1: Introduction & How to Prepare';
const guideSlug = 'using-the-practice-section';
const guideTitle = 'Using the Practice Section';
const guidePath = '/ucat/learn/' + guideSlug + '/';
const resourceHost = 'https://masterucat.medentry.edu.au';

// Catalogue labels only. No lesson content, signed media URLs or account state.
const topics = [
  ['introduction-welcome', 'Introduction & Welcome', 16],
  ['ucat-what-why-how', 'UCAT: What, Why and How', 26],
  ['ucat-structure-timing-scoring', 'UCAT Structure, Timing and Scoring', 36],
  ['how-the-ucat-is-different', 'How the UCAT is different', 22],
  ['why-some-people-dont-test-well', 'Why some people don’t "test well"', 12],
  ['what-it-takes-to-beat-the-ucat', 'What it takes to beat the UCAT', 16],
  ['ucat-preparation-strategies', 'UCAT Preparation Strategies', 13],
  ['how-to-use-the-learn-section', 'How to use the Learn Section', 14],
  [guideSlug, guideTitle, 24],
  ['how-to-gain-the-most-from-your-practice-attempts', 'How to gain the most from your practice attempts', 35],
  ['ucat-preparation-pitfalls', 'UCAT Preparation Pitfalls', 12],
  ['creating-a-ucat-preparation-plan', 'Creating a UCAT Preparation Plan', 38],
  ['stress-management-5-2', 'Stress Management', 26],
  ['managing-lack-of-motivation-and-procrastination', 'Managing Lack of Motivation and Procrastination', 30],
  ['dealing-with-disappointing-scores-and-score-plateaus', 'Dealing With Disappointing Scores and Score Plateaus', 31],
] as const;

const practiceLessons = [
  ['Video', 'Learning objectives', 1],
  ['Video', 'Practice section overview', 1],
  ['Video', 'How to use questions and subtest mocks', 4],
  ['Video', 'How to use full mocks', 4],
  ['Reading', '‘Train like you fight’', 2],
  ['Video', 'Do not be intimidated', 4],
  ['Reading', 'Tips for scheduling full mocks', 7],
  ['Video', 'Summary', 1],
] as const;

export function PreparationModule() {
  return <Shell><section className="page-card preparation-module">
    <div className="guide-path"><Link to="/ucat/learn">Learn</Link><span>/</span>{moduleTitle}</div>
    <h1>Introduction &amp; How to Prepare</h1>
    <p className="module-notice">The practice guide is available here. Other lessons open on MedEntry in a new tab and may require sign-in.</p>
    <div className="module-topics">
      {topics.map(([slug, title, minutes]) => {
        const path = '/ucat/learn/' + slug + '/1';
        const contents = <><strong>{title}</strong><span>{minutes} mins</span></>;
        return slug === guideSlug ? <Link key={slug} to={path}>{contents}</Link> :
          <a key={slug} href={resourceHost + path} target="_blank" rel="noopener noreferrer">{contents}
            <span className="module-external">MedEntry <ExternalLink size={14} aria-hidden="true" /></span>
          </a>;
      })}
    </div>
  </section></Shell>;
}

type Guide = {
  title: string;
  path: string;
  lessons: readonly (readonly ['Video' | 'Reading', string, number])[];
};
const practiceBook: Guide = { title: guideTitle, path: guidePath, lessons: practiceLessons };

export function PracticeGuide({ book }: { book?: keyof typeof admissionsBooks }) {
  const guide = book ? admissionsBooks[book] : practiceBook;
  const { lessons, path, title } = guide;
  const { lesson } = useParams();
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [book]);
  const index = lessons.findIndex((_, i) => String(i + 1) === lesson);
  if (index < 0) return <Navigate to={path + '1'} replace />;
  return <Shell><section className="page-card practice-guide">
    {!book && <div className="guide-path">
      <Link className="guide-learn" to="/ucat/learn">Learn</Link><span>/</span>
      <Link className="guide-module" to={modulePath}><ChevronLeft aria-hidden="true" size={12} />{moduleTitle}</Link>
    </div>}
    <h2>{title}</h2>
    <div className="lesson-layout">
      <LessonTabs key={path} index={index} guide={guide} />
      <section role="tabpanel" className="lesson-body" id="practice-lesson" aria-labelledby="lesson-name">
        <h3 id="lesson-name">{lessons[index][1]}</h3>
        <div className="lesson-access">
          {lessons[index][0] === 'Video' ? <Video aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
          <p>This {lessons[index][0].toLowerCase()} is unavailable locally. Sign in to MedEntry to access it.</p>
          <a href={resourceHost + path + (index + 1)} target="_blank" rel="noopener noreferrer">
            Open on MedEntry <ExternalLink size={14} aria-hidden="true" />
          </a>
        </div>
      </section>
    </div>
  </section></Shell>;
}

function LessonTabs({ index, guide }: { index: number; guide: Guide }) {
  const { lessons, title, path } = guide;
  const navigate = useNavigate();
  const { key } = useLocation();
  const tabs = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = openKey === key;
  if (openKey && !open) setOpenKey(null);
  const close = () => {
    setOpenKey(null);
    trigger.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia('(min-width: 769px)');
    const dismiss = () => setOpenKey(null);
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('.lesson-index')) dismiss();
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    tabs.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus({ preventScroll: true });
    desktop.addEventListener('change', dismiss);
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => {
      desktop.removeEventListener('change', dismiss);
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
    };
  }, [open]);
  // Arrow keys change the highlighted tab. Activation loads the lesson URL.
  const [cursor, setCursor] = useState({ key, index });
  if (cursor.key !== key) setCursor({ key, index });
  const selected = cursor.index;
  useLayoutEffect(() => {
    const rail = tabs.current;
    const tab = rail?.querySelectorAll('button')[selected];
    if (!rail || !tab) return;
    const reveal = () => {
      const area = rail.getBoundingClientRect();
      if (!area.height) return;
      const row = tab.getBoundingClientRect();
      if (row.top < area.top) rail.scrollTop += row.top - area.top;
      else if (row.bottom > area.bottom) rail.scrollTop += row.bottom - area.bottom;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    observer.observe(tab);
    return () => observer.disconnect();
  }, [selected]);
  function move(event: KeyboardEvent<HTMLButtonElement>, position: number) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const count = lessons.length;
    const destination = { ArrowRight: (position + 1) % count, ArrowLeft: (position + count - 1) % count,
      Home: 0, End: count - 1 }[event.key];
    if (typeof destination !== 'number') return;
    event.preventDefault();
    setCursor({ key, index: destination });
    event.currentTarget.parentElement?.querySelectorAll('button')[destination]?.focus();
  }
  function keepIndexFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!open || event.key !== 'Tab') return;
    event.preventDefault();
    const target = event.target === trigger.current
      ? tabs.current?.querySelector<HTMLElement>('[aria-selected=true]') : trigger.current;
    target?.focus({ preventScroll: true });
  }
  return <div className={'lesson-index' + (open ? ' is-open' : '')} onKeyDown={keepIndexFocus}>
    <button ref={trigger} className="lesson-toggle" type="button" aria-controls="practice-lesson-tabs"
      aria-expanded={open} aria-label={open ? 'Close lesson index' : 'Open lesson index'}
      onClick={() => setOpenKey(open ? null : key)}><List size={14} strokeWidth={1.5} aria-hidden="true" /></button>
    {open && <div className="lesson-dimmer" aria-hidden="true" onClick={close} />}
    <div ref={tabs} id="practice-lesson-tabs" role="tablist" className="lesson-tabs" aria-label={title}>
      <strong className="lesson-index-title" aria-hidden="true">{title}</strong>
      {lessons.map(([type, name, minutes], i) => {
        const Icon = type === 'Video' ? Video : BookOpen;
        return <button key={name} role="tab" type="button" aria-selected={i === selected} tabIndex={i === selected ? 0 : -1}
          aria-controls="practice-lesson" onKeyDown={event => move(event, i)} onClick={() => {
            setCursor({ key, index: i });
            if (open) close();
            if (i !== index) navigate(path + (i + 1));
          }}>
          <Icon aria-hidden="true" size={20} strokeWidth={1.5} />
          <span><span>{type}:</span>{name}<small>{minutes} {minutes === 1 ? 'min' : 'mins'}</small></span>
        </button>;
      })}
    </div>
  </div>;
}
