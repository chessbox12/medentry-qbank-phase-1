import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { admissionsBase, introductionPath, writtenPath } from '../admissions';
import '../styles/teaching.css';
import '../styles/local-admissions.css';

const guide = admissionsBase + 'new-guide';
const journal = admissionsBase + 'extra-experiences';
const placement = admissionsBase + 'work-experience';

// Local planning categories only. No cut-offs, dates or eligibility decisions.
const courses = [
  ['Monash University', 'Medicine', 'VIC', 'School leaver', 'BMedSc/MD'],
  ['Adelaide University', 'Medicine', 'SA', 'School leaver', 'MD'],
  ['Adelaide University', 'Dentistry', 'SA', 'School leaver', 'BDS'],
  ['Griffith University', 'Medicine', 'QLD', 'School leaver', 'BMedSci/MD'],
  ['Griffith University', 'Dentistry', 'QLD', 'School leaver', 'BDentSci'],
  ['University of Melbourne', 'Medicine', 'VIC', 'Graduate', 'MD'],
  ['University of Melbourne', 'Dentistry', 'VIC', 'Graduate', 'DDS'],
];
const courseIds = courses.map(c => c.join('|'));
const selectionKey = 'ucat.admissions.selected.v1';
const filters = ['All Courses', 'All States', 'All Entries'];

// Missing storage starts empty. A failed read must never permit a replacement
// write over an existing shortlist or a set of reflections.
function readStrings(key: string, missing: string[] = []): string[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return missing;
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value) && value.every(item => typeof item === 'string')) return value;
  } catch { /* Keep the current screen usable without overwriting storage. */ }
  return null;
}

function selectedCourses(saved: string[], edits: Map<string, boolean>) {
  const next = new Set(saved);
  for (const [id, checked] of edits) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return [...next];
}

function Guide() {
  const [query, setQuery] = useState('');
  const [criteria, setCriteria] = useState(['', '', '']);
  const [onlySaved, setOnlySaved] = useState(false);
  const [saved, setSaved] = useState(() => readStrings(selectionKey));
  const [error, setError] = useState(saved === null);
  const edits = useRef(new Map<string, boolean>());
  const selection = courseIds.filter(id => saved?.includes(id));
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key !== null && event.key !== selectionKey) return;
      const latest = readStrings(selectionKey);
      if (latest) setSaved(selectedCourses(latest, edits.current));
      setError(!latest || edits.current.size > 0);
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  const displayed = courses.filter(c => (!onlySaved || selection.includes(c.join('|')))
    && criteria.every((filter, i) => !filter || c[i + 1] === filter)
    && query.toLowerCase().trim().split(/\s+/).every(term => c.join(' ').toLowerCase().includes(term)));
  function toggle(id: string, checked: boolean) {
    edits.current.set(id, checked);
    const latest = readStrings(selectionKey);
    const next = selectedCourses(latest ?? saved ?? [], edits.current);
    setSaved(next);
    if (!latest) return setError(true);
    try {
      localStorage.setItem(selectionKey, JSON.stringify(next));
      edits.current.clear();
      setError(false);
    } catch { setError(true); }
  }
  return <>
    <h1 className="admission-guide-title">University Admissions Guide</h1>
    <div className="admission-study admission-guide">
      <p>Build a shortlist from these planning examples. Check current entry pathways, dates and requirements with each university.</p>
      <label className="admission-search"><Search size={24} aria-hidden="true" />
        <input type="search" aria-label="Search" placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <p className="admission-filter-label">Filter by:</p>
      <div className="admission-grid admission-filter">
        {filters.map((name, i) => <label key={name}><span className="visually-hidden">{name}</span>
          <select value={criteria[i]} onChange={e => setCriteria(criteria.map((x, j) => j === i ? e.target.value : x))}>
            <option value="">{name}</option>
            {[...new Set(courses.map(c => c[i + 1]))].sort().map(option => <option key={option}>{option}</option>)}
          </select>
        </label>)}
        <button className="text-button admission-toggle" onClick={() => setOnlySaved(value => !value)}>
          {onlySaved ? 'Show All' : 'Show Selected'}
        </button>
      </div>
      <div className="admission-actions">
        <button className="text-button" onClick={() => { setCriteria(['','','']); setQuery(''); setOnlySaved(false); }}>Reset filters</button>
        <span role="status">{displayed.length} {displayed.length===1?'result':'results'} · {selection.length} selected</span>
      </div>
      {error && <p role="alert">Your shortlist could not be read or saved. New selections are only available on this page.</p>}
      {!displayed.length && <p>No courses match these filters. Try a different search or reset the filters.</p>}
    </div>
    <div className="admission-school-grid">
      {displayed.map(course => {
        const [school, subject, state, entry, degree] = course;
        const id = course.join('|');
        return <article className="admission-log" key={id}>
          <label className="admission-school"><input type="checkbox" checked={selection.includes(id)} onChange={event => toggle(id, event.target.checked)}
            aria-label={'Select ' + course.join(' ')} /> {school} - {degree}</label>
          <p>{subject} · {state} · {entry}</p>
          <details><summary>Application checklist</summary>
            <p>Confirm the {entry.toLowerCase()} pathway for {subject.toLowerCase()}. Record the course code, prerequisite subjects, application deadline and interview dates.</p>
            <Link to={introductionPath + '1'}>Introduction</Link> · <Link to={writtenPath + '1'}>Written Application Guide</Link>
          </details>
        </article>;
      })}
    </div>
  </>;
}

const work = [
  ['Reception', 'The waiting room is crowded. Someone asks whether their neighbour has arrived for an appointment. How could you respond without sharing private information?', 'Acknowledge the request, avoid confirming attendance and offer a way for the person to leave their own contact details.'],
  ['Team meeting', 'A student suggests a change to the way appointments are scheduled. The meeting moves on before anyone responds. What could you do?', 'Ask the student to explain the problem they noticed. Suggest a small trial, check who might be affected and agree on a way to evaluate it.'],
  ['Community outreach', 'Attendance at a workshop keeps falling even though residents say they want the service. What questions should you ask before changing the programme?', 'Ask attendees and non-attendees about transport, timing, language and access. Compare their answers before selecting a change.'],
];

const reflectionsKey = 'ucat.work.notes';
const emptyNotes = work.map(() => '');
const storageWarning = 'Could not access saved reflections. Copy your notes before leaving.';

function readNotes() {
  const values = readStrings(reflectionsKey, emptyNotes);
  return values?.length === work.length && values.every(text => text.length <= 4000) ? values : null;
}

function WorkExperience() {
  const [step, setStep] = useState(-1);
  const original = useRef<string[] | null>(null);
  const [notes, setNotes] = useState(emptyNotes);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key === reflectionsKey) setSaved(false);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  function saveNotes() {
    setSaved(false);
    const base = original.current;
    const latest = readNotes();
    if (!base || !latest) return setError(storageWarning);
    // Preserve changes from other tabs to prompts the learner hasn't edited.
    if (notes.some((text, i) => text !== base[i] && latest[i] !== base[i] && text !== latest[i])) {
      return setError('Another tab changed the same reflection. Copy your edits before reloading. Nothing was overwritten.');
    }
    const next = notes.map((text, i) => text === base[i] ? latest[i] : text);
    try {
      localStorage.setItem(reflectionsKey, JSON.stringify(next));
      original.current = next;
      setNotes(next);
      setError('');
      setSaved(true);
    } catch { setError('Could not save reflections. Copy your notes before leaving.'); }
  }
  return <div className="admission-study">
    <h1>Virtual Work Experience</h1>
    <p>Explore three fictional workplace situations. These exercises are for reflection only and do not count as placement hours.</p>
    {step === -1 ? <button className="button primary" onClick={() => {
      const initial = readNotes();
      original.current = initial;
      if (initial) setNotes(initial);
      else setError(storageWarning);
      setStep(0);
    }}>Virtual work experience</button> : <>
      <div className="admission-steps">{work.map(([name], i) => <button key={name} aria-current={step === i ? 'step' : undefined}
        onClick={() => setStep(i)}>{i+1}. {name}</button>)}</div>
      <article key={step}><h2>{work[step][0]}</h2><p>{work[step][1]}</p>
        <label>Your reflection<textarea rows={4} maxLength={4000} value={notes[step]} onChange={e => {
          setNotes(notes.map((n, i) => i === step ? e.target.value : n));
          setSaved(false);
        }} /></label>
        <details><summary>Compare your approach</summary><p>{work[step][2]}</p></details>
      </article>
      <div className="admission-actions">
        {step > 0 && <button className="button" onClick={() => setStep(step - 1)}>Previous</button>}
        <button className="button primary" onClick={saveNotes}>Save reflections</button>
        {step + 1 < work.length ? <button className="button" onClick={() => setStep(step + 1)}>Next</button>
          : <Link to={journal}>Open Extra Experiences</Link>}
      </div>
      {saved && <p role="status">Reflections saved in this browser.</p>}
      {error && <p role="alert">{error}</p>}
    </>}
  </div>;
}

type Entry = { id: string; text: string; image?: File; date: number };
const newEntry = (): Entry => ({ id: crypto.randomUUID(), text: '', date: Date.now() });

// Blobs and descriptions share one transaction, so a storage quota failure
// cannot leave detached images or a partially created set of entries.
async function entries(changes: Entry[] = [], remove?: string) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ucat.experiences', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('entries', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<Entry[]>((resolve, reject) => {
      const tx = db.transaction('entries', changes.length || remove ? 'readwrite' : 'readonly');
      const store = tx.objectStore('entries');
      for (const item of changes) store.put(item);
      if (remove) store.delete(remove);
      const all = store.getAll();
      tx.oncomplete = () => resolve(all.result.sort((a: Entry, b: Entry) => b.date - a.date));
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function Preview({ file }: { file: File }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img className="admission-preview" src={src} alt={file.name} /> : null;
}

function ExperienceForm({ item, change }: { item: Entry; change: (data: Partial<Entry>) => void }) {
  const [error, setError] = useState('');
  function choose(file?: File) {
    if (!file) return;
    if (!['image/jpeg','image/png'].includes(file.type) || !file.size || file.size > 2500000) {
      setError('Choose a JPG or PNG no larger than 2.5 MB.');
      return;
    }
    change({ image: file });
    setError('');
  }
  return <fieldset>
    <label>Description<textarea required rows={4} maxLength={6000} value={item.text} onChange={e => change({ text: e.target.value })} /></label>
    <label className="admission-drop" onDragOver={e => e.preventDefault()} onDrop={e => {
      e.preventDefault();
      if (e.dataTransfer.files.length === 1) choose(e.dataTransfer.files[0]);
      else setError('Choose one image per experience.');
    }}>Attachment
      <span>Drop a JPG or PNG here or <strong>Browse</strong>. Maximum 2.5 MB.</span>
      <input type="file" accept="image/jpeg,image/png" onChange={e => { choose(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
    {error && <p role="alert">{error}</p>}
    {item.image && <><Preview file={item.image} /><button className="text-button" type="button"
      onClick={() => change({ image: undefined })}>Remove attachment</button></>}
  </fieldset>;
}

function Experiences() {
  const [list, setList] = useState<Entry[]>([]);
  const [drafts, setDrafts] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState('');
  const editing = drafts.some(d => list.some(item => item.id === d.id));
  useEffect(() => {
    let mounted = true;
    entries().then(rows => { if (mounted) setList(rows); },
      () => { if (mounted) setError('Could not load your entries. Check browser storage and reload.'); })
      .finally(() => { if (mounted) setBusy(false); });
    return () => { mounted = false; };
  }, []);
  async function save(remove?: string) {
    if (busy) return;
    setBusy(true);
    try {
      for (const { image } of drafts) if (image) {
        try { (await createImageBitmap(image)).close(); }
        catch { setError('An attachment could not be read. Choose a different image.'); return; }
      }
      setList(await entries(drafts.map(d => ({ ...d, text: d.text.trim() })), remove));
      setDrafts([]);
      setRemoving('');
      setError('');
    } catch { setError('Could not save your changes. Check that this browser allows storage and has free space.'); }
    finally { setBusy(false); }
  }
  return <div className="admission-study">
    <h1>Extra Experiences</h1>
    <p>Record what you learned outside the classroom. Entries and attachments stay in this browser. Leave out personal details about other people.</p>
    {error && <p role="alert">{error}</p>}
    {drafts.length ? <div className="admission-log"><form onSubmit={e => { e.preventDefault(); void save(); }}>
      <h2>{editing ? 'Edit experience' : 'Add experience'}</h2>
      <fieldset disabled={busy}>
        {drafts.map((d, i) => <div key={d.id}>
          <ExperienceForm item={d} change={data => setDrafts(rows => rows.map((r, j) => j === i ? { ...r, ...data } : r))} />
          {drafts.length > 1 && <button className="text-button" type="button" onClick={() => setDrafts(drafts.filter(x => x.id !== d.id))}>Remove entry {i+1}</button>}
        </div>)}
        <div className="admission-actions">
          {!editing && <button type="button" className="text-button" onClick={() => setDrafts([...drafts, newEntry()])}>ADD ONE MORE</button>}
          <button className="button" type="button" onClick={() => { setDrafts([]); setError(''); }}>CANCEL</button>
          <button className="button primary" disabled={drafts.some(d => !d.text.trim())}>{editing ? 'SAVE' : 'CREATE'}</button>
        </div>
      </fieldset>
    </form></div> : <>
      <button className="button primary" disabled={busy} onClick={() => { setDrafts([newEntry()]); setRemoving(''); }}>Add experience</button>
      {!list.length && !busy && !error && <p>No experiences saved yet.</p>}
      {list.map(item => <article key={item.id} className="admission-log">
        <time>{new Date(item.date).toLocaleDateString()}</time>
        <p>{item.text}</p>{item.image && <Preview file={item.image} />}
        <div className="admission-actions">
          {removing === item.id ? <>
            <span>Delete this entry and its attachment?</span>
            <button className="button" onClick={() => setRemoving('')} disabled={busy}>Cancel</button>
            <button className="button primary" onClick={() => void save(item.id)} disabled={busy}>Confirm delete</button>
          </> : <>
            <button className="button" onClick={() => { setDrafts([item]); setRemoving(''); }} disabled={busy}>Edit</button>
            <button className="text-button" onClick={() => setRemoving(item.id)} disabled={busy}>Delete</button>
          </>}
        </div>
      </article>)}
    </>}
  </div>;
}

export default function LocalAdmissions() {
  const { resource } = useParams();
  return <Shell><section className="page-card teach-page">
    {resource === 'new-guide' ? <Guide /> : resource === 'work-experience' ? <WorkExperience />
      : resource === 'extra-experiences' ? <Experiences />
      : <><h1>University Admissions</h1><Link to={guide}>Admissions Guide</Link> · <Link to={placement}>Virtual Work Experience</Link></>}
  </section></Shell>;
}
