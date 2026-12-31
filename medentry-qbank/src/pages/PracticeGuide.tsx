import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BookOpen, ChevronLeft, List, Video } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { admissionsBooks } from '../admissions';
import { admissionsReadings, courses, foundation, guidePath, guideSlug, guideTitle, LocalReading, practiceLessons, practiceReadings } from './LocalLessons';

export function PreparationModule() {
  const { moduleId = '57' } = useParams();
  if (!Object.hasOwn(courses, moduleId)) return <Navigate to="/ucat/learn" replace />;
  const course = courses[moduleId];
  return <Shell><section className="page-card preparation-module">
    <div className="guide-path"><Link to="/ucat/learn">Learn</Link><span>/</span>{course.label}: {course.title}</div>
    <h1>{course.title}</h1>
    <p className="module-notice">Each topic includes a short reading and a practice activity.{moduleId === '57' && ' Durations refer to the full course.'}</p>
    <div className="module-topics">
      {course.topics.map(([slug, title, minutes]) =>
        <Link key={slug} to={'/ucat/learn/' + slug + '/1'}><strong>{title}</strong><span>{minutes} mins</span></Link>)}
    </div>
  </section></Shell>;
}

type Guide = {
  title: string;
  path: string;
  destinations?: string[];
  lessons: readonly (readonly ['Video' | 'Reading', string, number])[];
};
const practiceBook: Guide = { title: guideTitle, path: guidePath, lessons: practiceLessons };

export function PracticeGuide({ book }: { book?: keyof typeof admissionsBooks }) {
  const { lesson, topic = guideSlug } = useParams();
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [book, topic, lesson]);
  const intro = topic === 'introduction';
  const moduleId = Object.keys(courses).find(id => courses[id].topics.some(([slug]) => slug === topic));
  const course = moduleId ? courses[moduleId] : null;
  const position = course?.topics.findIndex(([slug]) => slug === topic) ?? -1;
  const entry = course?.topics[position];
  if (!book && !entry && !intro) return <Navigate to="/ucat/learn" replace />;
  const moduleTopics = !book && topic !== guideSlug && course ? course.topics : null;
  const guide: Guide = book ? admissionsBooks[book] : topic === guideSlug ? practiceBook : {
    title: course?.title ?? 'Learn',
    path: '/ucat/learn/' + topic + '/',
    lessons: moduleTopics?.map(([, name, minutes]) => ['Reading', name, minutes] as const)
      ?? [['Reading', 'Learning Curriculum Introduction', 2]],
    destinations: moduleTopics?.map(([slug]) => '/ucat/learn/' + slug + '/1'),
  };
  const { lessons, path, title } = guide;
  const index = moduleTopics ? (lesson === '1' ? position : -1) : lessons.findIndex((_, i) => String(i + 1) === lesson);
  if (index < 0) return <Navigate to={path + '1'} replace />;
  const reading = book ? admissionsReadings[book][index] : topic === guideSlug ? practiceReadings[index] :
    entry?.[3] ?? foundation[topic];
  const adjacent = (offset: number) => {
    const target = index + offset;
    if (!moduleTopics && lessons[target]) return path + (target + 1);
    if (book) return;
    if (intro) return offset > 0 ? '/ucat/learn/module/57' : undefined;
    const sibling = course?.topics[position + offset];
    if (sibling) return '/ucat/learn/' + sibling[0] + '/' + (sibling[0] === guideSlug && offset < 0 ? practiceLessons.length : 1);
  };
  return <Shell><section className="page-card practice-guide">
    {!book && <div className="guide-path">
      {course && <><Link className="guide-learn" to="/ucat/learn">Learn</Link><span>/</span></>}
      <Link className="guide-module" to={course ? '/ucat/learn/module/' + moduleId : '/ucat/learn'}>
        <ChevronLeft aria-hidden="true" size={12} />{course ? course.label + ': ' + course.title : 'Learn'}</Link>
    </div>}
    <h2>{title}</h2>
    <div className={'lesson-layout' + (intro ? ' single-lesson' : '')}>
      {!intro && <LessonTabs key={moduleTopics ? moduleId : path} index={index} guide={guide} />}
      <section key={path + lesson} role={intro ? 'region' : 'tabpanel'} className="lesson-body" id="practice-lesson" aria-labelledby="lesson-name">
        <h3 id="lesson-name">{lessons[index][1]}</h3>
        <LocalReading path={path + lesson} reading={reading} video={lessons[index][0] === 'Video'}
          previous={adjacent(-1)} next={adjacent(1)} />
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
    const destination = { ArrowDown: (position + 1) % count, ArrowUp: (position + count - 1) % count, ArrowRight: (position + 1) % count, ArrowLeft: (position + count - 1) % count,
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
    <div ref={tabs} id="practice-lesson-tabs" role="tablist" aria-orientation="vertical" className="lesson-tabs" aria-label={title}>
      <strong className="lesson-index-title" aria-hidden="true">{title}</strong>
      {lessons.map(([type, name, minutes], i) => {
        const Icon = type === 'Video' ? Video : BookOpen;
        return <button key={name} role="tab" type="button" aria-selected={i === index} tabIndex={i === selected ? 0 : -1}
          aria-controls="practice-lesson" onKeyDown={event => move(event, i)} onClick={() => {
            setCursor({ key, index: i });
            if (open) close();
            if (i !== index) navigate(guide.destinations?.[i] ?? path + (i + 1));
          }}>
          <Icon aria-hidden="true" size={20} strokeWidth={1.5} />
          <span><span>{type}:</span>{name}<small>{minutes} {minutes === 1 ? 'min' : 'mins'}</small></span>
        </button>;
      })}
    </div>
  </div>;
}
