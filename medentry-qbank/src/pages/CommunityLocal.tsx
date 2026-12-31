import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, Heart, MessageCircle, MessagesSquare, UserRound, X } from 'lucide-react';
import { Shell } from '../components/Shell';
import '../styles/community-local.css';

// Original study prompts have no invented author, date or engagement metrics.
const prompts = [
  ['Verbal Reasoning', 'How do you handle a long passage?', 'Try reading the first question before scanning the passage. What would make you switch to reading the whole passage first?'],
  ['Decision Making', 'When should you sketch a diagram?', 'Think of a time a diagram helped you resolve a statement. Which details did you leave out?'],
  ['Quantitative Reasoning', 'Estimation or calculator?', 'Which numbers would you round before comparing two percentage changes? When could rounding change your choice?'],
  ['Situational Judgement', 'What would you do first?', 'How would you distinguish an action that protects someone immediately from a useful follow-up conversation?'],
  ['Study habits', 'Making a second attempt count', 'Before retrying a set, write down the reason for each error. Which mistake keeps coming back?'],
  ['Study habits', 'What belongs in a short practice session?', 'If you had fifteen minutes before school, how would you divide them between practice and review?'],
];
const jokes = [
  ['Timing', 'Me after saving 12 seconds', 'Rechecking my answer for 45 seconds.'],
  ['Mental maths', 'The calculator watching me', 'Type 100 ÷ 10 just to be sure.'],
  ['Reading', 'Found the exact keyword', 'It appears in all six paragraphs.'],
];
type Message = { id: string; body: string; date: number };
type Post = Message & { title: string };
type Thread = Post & { topic: string };
type Board = { posts: Post[]; replies: (Message & { parent: string })[]; likes: string[] };
const storageKey = 'ucat.community.v1';
const starters: Thread[] = prompts.map(([topic, title, body], i) => ({ id: 'topic-' + i, title, body, topic, date: 0 }));
const filters = [
  ['All discussions', MessagesSquare], ['My discussions', UserRound], ['Liked', Heart], ['Replied to', MessageCircle],
] as const;

function load(): Board | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return { posts: [], replies: [], likes: [] };
    const board: Board = JSON.parse(raw);
    const validText = (s: unknown, limit: number) => typeof s === 'string' && !!s.trim() && s.length <= limit;
    const validMessage = (m: Message) => typeof m.id === 'string' && /^[a-f0-9-]{36}$/.test(m.id)
      && validText(m.body, 3000) && Number.isSafeInteger(m.date) && m.date > 0 && m.date < 8.64e15;
    if (!Array.isArray(board.posts) || !Array.isArray(board.replies) || !Array.isArray(board.likes)
      || !board.posts.every(p => validMessage(p) && validText(p.title, 120))) return null;
    const ids = new Set([...board.posts, ...starters].map(t => t.id));
    if (ids.size !== board.posts.length + starters.length
      || !board.replies.every(r => validMessage(r) && ids.has(r.parent))
      || new Set(board.replies.map(r => r.id)).size !== board.replies.length
      || !board.likes.every(id => ids.has(id)) || new Set(board.likes).size !== board.likes.length) return null;
    return board;
  } catch { return null; }
}

export function libraryDiscussions() {
  return (load()?.posts ?? []).map(({ id, title }) => ({ title, path: '/community?discussion=' + id }));
}

function StudyExtras() {
  const [joke, setJoke] = useState(0);
  const [topic, line, punch] = jokes[joke];
  const [week] = useState(() => Math.floor((Date.now() + 3 * 86400000) / 604800000));
  const price = 40 + (week % 7) * 10;
  return <>
    <article className="community-extra-card">
      <h2>Meme of the Month</h2>
      <span>Topic</span><strong>{topic}</strong>
      <div className="community-media-boundary" aria-live="polite"><strong>{line}</strong><span>{punch}</span></div>
      <button className="community-extra-action" onClick={() => setJoke((joke + 1) % jokes.length)}>View more</button>
    </article>
    <article className="community-extra-card weekly">
      <h2>Weekly Question</h2>
      <p>A ${price} jacket is discounted by 20%. The new price rises by 25%. What does the jacket cost now?</p>
      <details><summary className="community-extra-action">Read more</summary>
        <p>The discount brings the price to ${price * 0.8}. Multiply that by 1.25 to get back to ${price}.</p>
      </details>
    </article>
  </>;
}

export default function CommunityLocal() {
  const [board, setBoard] = useState(load);
  const [filter, setFilter] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const active = params.get('discussion') ?? '';
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const open = (id: string) => {
    setTitle(''); setBody(''); setError(''); setConfirm('');
    if (!id && location.state?.fromBoard === true) navigate(-1);
    else setParams(id ? { discussion: id } : {}, { replace: !!active, state: id ? { fromBoard: true } : null });
  };
  useEffect(() => {
    if (active && !dialog.current?.open) dialog.current?.showModal();
    if (!active) dialog.current?.close();
    setTitle(''); setBody(''); setError(''); setConfirm('');
  }, [active]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key === storageKey) setBoard(load());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const save = (next: Board) => {
    const latest = load();
    if (!latest || JSON.stringify(latest) !== JSON.stringify(board)) {
      setBoard(latest);
      setError('The saved discussions changed. Check the latest version before trying again.');
      return false;
    }
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { setError('Could not save. Check browser storage and try again.'); return false; }
    setBoard(next); setError(''); setConfirm('');
    return true;
  };
  const threads = [...(board?.posts ?? []).map(p => ({ ...p, topic: 'You' })), ...starters];
  const selected = threads.find(t => t.id === active);
  const replies = (id: string) => board?.replies.filter(r => r.parent === id) ?? [];
  const visible = filter === null ? threads.slice(0, 4) : threads.filter(t =>
    (filter === 0 || (filter === 1 && t.date) || (filter === 2 && board?.likes.includes(t.id)) || (filter === 3 && replies(t.id).length))
    && [t.title, t.body, t.topic, ...replies(t.id).map(r => r.body)].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  const like = (id: string) => {
    const liked = !!board?.likes.includes(id);
    return <button type="button" disabled={!board} aria-label="Like" aria-pressed={liked}
      onClick={() => board && save({ ...board, likes: liked ? board.likes.filter(k => k !== id) : [...board.likes, id] })}>
      <Heart size={15} aria-hidden fill={liked ? 'currentColor' : 'none'} />{liked ? 1 : 0}
    </button>;
  };
  const remove = (id: string) => confirm === id ? <>
    <button type="button" onClick={() => {
      if (!board) return;
      if (id === active) {
        if (save({ posts: board.posts.filter(p => p.id !== id), likes: board.likes.filter(k => k !== id),
          replies: board.replies.filter(r => r.parent !== id) })) open('');
      } else save({ ...board, replies: board.replies.filter(r => r.id !== id) });
    }}>{id === active ? 'Delete discussion and replies' : 'Delete reply'}</button>
    <button type="button" onClick={() => setConfirm('')}>Keep</button>
  </> : <button type="button" onClick={() => setConfirm(id)}>Delete</button>;
  const alert = (!board || error) && <p role="alert">{error || 'Saved discussions could not be read. The original data has been left in place.'}</p>;

  return <Shell>
    <section className="page-card sidebar-destination-page community-page local-community" data-reference-status="functional-partial">
      <h1>Community</h1>
      <div className="community-layout">
        <section className="community-primary" aria-labelledby="community-discussions-title">
          <header className="community-overview">
            <div id="community-discussions-title" className="community-count"><strong>Discussions</strong><span>{threads.length} in this browser</span></div>
            <button className="community-view-boundary" onClick={() => { setFilter(filter === null ? 0 : null); setSearch(''); }}>
              {filter === null ? 'View all' : 'Latest'}</button>
            <button className="community-create-boundary" disabled={!board} onClick={() => open('create')}>CREATE DISCUSSION</button>
          </header>
          {!active && alert}
          {filter !== null && <div className="community-query">
            <strong>{filters[filter][0]}</strong>
            <input type="search" aria-label="Search discussions" placeholder="Search discussions" value={search} onChange={e => setSearch(e.target.value)} />
          </div>}
          <div className="community-discussion-list">
            {!visible.length && <p role="status">No discussions match these filters. <button onClick={() => { setFilter(0); setSearch(''); }}>Show all</button></p>}
            {visible.map(thread => {
              const count = replies(thread.id).length;
              return <article className="community-discussion" key={thread.id} aria-labelledby={'title-' + thread.id}>
                <span className="community-discussion-icon" aria-hidden><BookOpen size={19} /></span>
                <div className="community-discussion-copy">
                  <h2 id={'title-' + thread.id}><button onClick={() => open(thread.id)}>{thread.title}</button></h2>
                  <p>{thread.body}</p>
                  <div className="community-discussion-meta">
                    <span>{thread.date ? 'You · ' + new Date(thread.date).toLocaleString() : 'Study prompt · ' + thread.topic}</span>
                    {like(thread.id)}
                    <button onClick={() => open(thread.id)}><MessageCircle size={15} aria-hidden />{count} {count === 1 ? 'reply' : 'replies'}</button>
                  </div>
                </div>
              </article>;
            })}
          </div>
        </section>
        <aside className="community-rail" aria-label="Community extras">
          <div className="community-social-boundary" role="group" aria-label="Discussion filters">
            {filters.map(([name, Icon], i) => <button key={name} aria-label={name} title={name} aria-pressed={filter === i}
              onClick={() => { setFilter(i === filter ? null : i); setSearch(''); }}><Icon size={19} aria-hidden /></button>)}
          </div>
          <StudyExtras />
        </aside>
      </div>
      <dialog className="community-editor" ref={dialog} aria-labelledby="community-editor-title"
        onCancel={e => { e.preventDefault(); open(''); }}>
        <header>
          <h2 id="community-editor-title">{active === 'create' ? 'Create discussion' : selected?.title ?? 'Discussion removed'}</h2>
          <button aria-label="Close discussion" onClick={() => open('')}><X size={20} aria-hidden /></button>
        </header>
        <p>Only people using this browser can read your discussions and replies. Nothing is posted online.</p>
        {selected && <>
          <p className="community-full-text">{selected.body}</p>
          <div className="community-tools">{like(active)}{selected.date > 0 && remove(active)}</div>
          <h3>Replies ({replies(active).length})</h3>
          {replies(active).map(r => <article key={r.id}>
            <p className="community-full-text">{r.body}</p>
            <div className="community-tools">You · {new Date(r.date).toLocaleString()}{remove(r.id)}</div>
          </article>)}
        </>}
        {active && alert}
        {board && (active === 'create' || selected) && <form onSubmit={e => {
          e.preventDefault();
          if (!body.trim() || (!selected && !title.trim())) return;
          const message = { id: crypto.randomUUID(), body: body.trim(), date: Date.now() };
          if (selected) {
            if (save({ ...board, replies: [...board.replies, { ...message, parent: active }] })) setBody('');
          } else if (save({ ...board, posts: [{ ...message, title: title.trim() }, ...board.posts] })) {
            setSearch(''); setFilter(null); open('');
          }
        }}>
          {!selected && <label>Title<input required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} /></label>}
          <label>{selected ? 'Your reply' : 'Discussion'}<textarea required rows={4} maxLength={3000} value={body} onChange={e => setBody(e.target.value)} /></label>
          <div className="community-tools">
            <button type="button" onClick={() => open('')}>Cancel</button>
            <button className="button primary" disabled={!body.trim() || (!selected && !title.trim())}>{selected ? 'Add reply' : 'Save discussion'}</button>
          </div>
        </form>}
      </dialog>
    </section>
  </Shell>;
}
