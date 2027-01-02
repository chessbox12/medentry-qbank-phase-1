import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Bookmark, ChevronRight, Search, X } from 'lucide-react';
import { Shell, sectionNames } from '../components/Shell';
import { api } from '../api';
import { libraryEntries, libraryMatches, type LibraryEntry } from '../libraryEntries';
import { submittedQuestions } from '../reviewSnapshot';
import { savedGuides } from './LocalLessons';
import { libraryDiscussions } from './CommunityLocal';
import { studyReply } from '../studyGuide';
import '../styles/library.css';

const tabs = [
  ['bookmarks', 'Bookmarks'], ['notes', 'Notes'], ['online-queries', 'Online Queries'], ['discussions', 'Discussions'],
] as const;
const sections = { ...sectionNames, AR: 'Abstract Reasoning' };
type Filters = { type: 'all' | 'guide' | 'question'; section: string };
const all: Filters = { type: 'all', section: '' };
const dateFormat = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium' });

function useLibrary() {
  const [items, setItems] = useState<LibraryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState('');
  const [revision, setRevision] = useState(0);
  const retry = () => setRevision(value => value + 1);
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      setLoading(true);
      setFailure('');
      try {
        // The app shell can predate the most recent Review save. Read fresh
        // summaries and load only attempts that actually have library items.
        const { attempts } = await api.bootstrap();
        if (cancelled) return;
        const saved = attempts.filter(a => a.status === 'submitted' && Object.values(a.reviewMeta ?? {}).some(
          meta => meta?.bookmarked === true || (typeof meta?.note === 'string' && meta.note.trim())));
        const entries: LibraryEntry[] = [];
        let failed = false;
        for (let i = 0; i < saved.length && !cancelled; i += 4) {
          const batch = await Promise.allSettled(saved.slice(i, i + 4).map(async summary => {
            const attempt = await api.attempt(summary.id);
            if (attempt.id !== summary.id || attempt.status !== 'submitted' || !submittedQuestions(attempt).length) {
              throw new Error('Missing review');
            }
            return libraryEntries(attempt);
          }));
          for (const result of batch) {
            if (result.status === 'fulfilled') entries.push(...result.value);
            else failed = true;
          }
        }
        if (cancelled) return;
        entries.sort((a, b) => a.date && b.date ? Date.parse(b.date) - Date.parse(a.date)
          : Number(Boolean(b.date)) - Number(Boolean(a.date)));
        setItems(entries);
        if (failed) setFailure('Some saved questions could not be opened.');
      } catch {
        if (!cancelled) setFailure('Your saved items could not be loaded.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void refresh();
    window.addEventListener('ucat:library-change', retry);
    window.addEventListener('storage', retry);
    return () => {
      cancelled = true;
      window.removeEventListener('ucat:library-change', retry);
      window.removeEventListener('storage', retry);
    };
  }, [revision]);
  return { items, loading, failure, retry };
}

function Controls({ filters, change }: { filters: Filters; change: (next: Filters) => void }) {
  return <>
    <label>Type<select value={filters.type} onChange={e => change({ type: e.target.value as Filters['type'], section: '' })}>
      <option value="all">All Types</option><option value="guide">Guide</option><option value="question">Question</option>
    </select></label>
    {filters.type === 'question' && <label>Subtest<select value={filters.section}
      onChange={e => change({ ...filters, section: e.target.value })}>
      <option value="">All Subtests</option>
      {Object.entries(sections).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>}
  </>;
}

function FilterDialog({ filters, change }: Parameters<typeof Controls>[0]) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(filters);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 769px)');
    const close = () => dialog.current?.close();
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);
  return <>
    <button className="library-filter-trigger button" onClick={() => {
      setDraft(filters);
      dialog.current?.showModal();
    }}>Filter</button>
    <dialog className="library-dialog" ref={dialog} aria-labelledby="library-filter-heading">
      <header><h3 id="library-filter-heading">Filter</h3>
        <button aria-label="Close filter" onClick={() => dialog.current?.close()}><X size={16} /></button>
      </header>
      <Controls filters={draft} change={setDraft} />
      <button className="button primary" onClick={() => { change(draft); dialog.current?.close(); }}>Apply</button>
    </dialog>
  </>;
}

const queriesKey = 'ucat.library.queries.v1';

function readQueries(): string[] | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(queriesKey) || '[]');
    return Array.isArray(data) && data.every(q => typeof q === 'string' && q.trim() && q.length <= 1000)
      ? [...new Set<string>(data)] : null;
  } catch { return null; }
}

function Queries() {
  const [queries, setQueries] = useState(readQueries);
  const [draft, setDraft] = useState('');
  const [failure, setFailure] = useState(false);
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === queriesKey || !event.key) setQueries(readQueries());
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  function change(query: string, remove = false) {
    const recent = readQueries();
    if (!recent) return setFailure(true);
    const next = recent.filter(value => value !== query);
    if (!remove) next.unshift(query);
    try {
      localStorage.setItem(queriesKey, JSON.stringify(next));
      setQueries(next);
      setFailure(false);
      if (!remove) setDraft('');
    } catch { setFailure(true); }
  }
  return <section className="library-queries">
    <h2>Online Queries</h2>
    <p>Save a study question and see a local guide response. Questions stay in this browser. <Link to="/ucat/chatbot">Chat with Mai</Link></p>
    <form onSubmit={event => { event.preventDefault(); if (draft.trim()) change(draft.trim()); }}>
      <textarea aria-label="Study question" placeholder="Ask about a study skill" maxLength={1000} rows={2}
        autoComplete="off" spellCheck={false} value={draft} onChange={event => setDraft(event.target.value)} />
      <button className="button primary" disabled={!draft.trim() || !queries}>Save query</button>
    </form>
    {(failure || !queries) && <p role="alert">Your queries could not be saved or loaded. Check browser storage.</p>}
    {queries?.map(query => {
      const reply = studyReply(query);
      return <article key={query}>
        <strong>{query}</strong>
        <p>{reply.text}</p>
        {reply.links.map(link => <Link key={link.to} to={link.to}>{link.label}</Link>)}
        <button type="button" className="text-button" onClick={() => change(query, true)}>Remove query</button>
      </article>;
    })}
  </section>;
}

function Discussions() {
  const discussions = libraryDiscussions();
  return <>
    {discussions.map(d => <Link key={d.path} className="library-entry" to={d.path}>
      <div><small>My discussions</small><strong>{d.title}</strong></div><ChevronRight size={18} />
    </Link>)}
    <div className="library-empty">
      {!discussions.length && <strong>0 Discussions</strong>}
      <Link to="/community">Open Community <ChevronRight size={15} /></Link>
    </div>
  </>;
}

export default function Library() {
  const { tab } = useParams();
  const { items, loading, failure, retry } = useLibrary();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const index = tabs.findIndex(([key]) => key === tab);
  const tabList = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = tabList.current;
    const selected = list?.querySelector<HTMLAnchorElement>('[aria-selected="true"]');
    if (!list || !selected) return;
    // Back and Forward can change the active link while focus is on an old
    // tab. Keep keyboard navigation in sync without stealing focus on load.
    if (list.contains(document.activeElement)) selected.focus({ preventScroll: true });
    const reveal = () => {
      const bounds = list.getBoundingClientRect();
      const item = selected.getBoundingClientRect();
      if (item.left < bounds.left) list.scrollLeft -= Math.ceil(bounds.left - item.left);
      else if (item.right > bounds.right) list.scrollLeft += Math.ceil(item.right - bounds.right);
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    for (const link of list.children) observer.observe(link);
    return () => observer.disconnect();
  }, [tab]);
  if (index === -1) return <Navigate to="/library/bookmarks" replace />;
  const queries = tab === 'online-queries';
  const social = queries || tab === 'discussions';
  const notes = tab === 'notes';
  const type = params.get('type');
  const section = params.get('section') ?? '';
  const filters: Filters = {
    type: type === 'question' || type === 'guide' ? type : 'all',
    section: type === 'question' && Object.hasOwn(sections, section) ? section : '',
  };
  const change = (next: Filters) => {
    const query = new URLSearchParams();
    if (next.type !== 'all') query.set('type', next.type);
    if (next.section) query.set('section', next.section);
    setParams(query, { replace: true });
  };
  const match = items.filter(entry => libraryMatches(entry, notes ? 'notes' : 'bookmarks',
    filters.type, filters.section, notes ? search : ''));
  const guides = filters.type === 'question' || social ? [] : savedGuides().filter(({ title, value }) =>
    notes ? value.note && [title, value.note].some(text => text.toLowerCase().includes(search.trim().toLowerCase())) : value.bookmarked);
  const path = (key: string) => ({ pathname: '/library/' + key, search: params.toString() });
  const onTabKey = (event: KeyboardEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
      || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const next = event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length :
      event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    if (next === index) return;
    navigate(path(tabs[next][0]));
  };
  return <Shell><section className="page-card library-page">
    <h1>My Library</h1>
    <div ref={tabList} role="tablist" aria-label="My Library" className="library-tabs">
      {tabs.map(([key, title]) => <Link key={key} id={'library-' + key} to={path(key)} onKeyDown={onTabKey}
        role="tab" aria-controls="library-panel" aria-selected={tab === key} tabIndex={key === tab ? 0 : -1}>{title}</Link>)}
    </div>
    <div role="tabpanel" id="library-panel" aria-labelledby={'library-' + tab} className={'library-panel' + (social ? ' single' : '')}>
      <div>
        {notes && <label className="library-search"><Search size={24} aria-hidden="true" />
          <input type="search" aria-label="Search notes" placeholder="Search" value={search} onChange={e => setSearch(e.target.value)} />
        </label>}
        {!social && <FilterDialog filters={filters} change={change} />}
        {queries ? <Queries /> : social ? <Discussions /> : <>
          {guides.map(({ path, title, value }) => <Link key={path} to={path} className="library-entry">
            <div><small>Guide</small><strong>{title}</strong>{notes && <p>{value.note}</p>}</div>
            {value.bookmarked && <Bookmark size={16} fill="currentColor" />}<ChevronRight size={18} />
          </Link>)}
          {failure && <p role="alert">{failure} <button className="text-button" onClick={retry}>Retry</button></p>}
          {loading ? <p role="status">Loading…</p> : !match.length && !guides.length && !failure ?
            <div className="library-empty" role="status"><span><Search size={24} /></span><strong>0 {notes ? 'Notes' : 'Bookmarks'}</strong></div> :
            match.map(item => <Link key={item.attemptId + '/' + item.number} className="library-entry"
              to={'/review/' + encodeURIComponent(item.attemptId) + '/' + item.number} aria-label={'Review question ' + item.number}>
              <div>
                <small>{[sectionNames[item.section], item.category, item.date && dateFormat.format(new Date(item.date))].filter(Boolean).join(' / ')}</small>
                <strong>{item.title}</strong>
                {notes && <p>{item.note}</p>}
                <small>{item.label} · Question {item.number}</small>
              </div>
              {item.bookmarked && <Bookmark size={16} fill="currentColor" />}<ChevronRight size={18} />
            </Link>)}
        </>}
      </div>
      {!social && <aside className="library-filter"><h3>Filter</h3>
        <Controls filters={filters} change={change} />
        <button disabled={filters.type === 'all' && !filters.section}
          onClick={() => change(all)}>Clear</button>
      </aside>}
    </div>
  </section></Shell>;
}
