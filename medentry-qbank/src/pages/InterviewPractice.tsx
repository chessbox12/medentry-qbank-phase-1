import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Shell } from '../components/Shell';
import '../styles/teaching.css';
import '../styles/local-admissions.css';

const themes = [
  'Health issues', 'Ethics & Professionalism', 'Personal qualities',
  'Decision Making & Critical Thinking', 'Communication, Teamwork & Leadership', 'Motivation',
];
// Original discussion prompts. Each theme can supply a full ten-station set.
const questions = [
  [
    'What might stop someone from attending a free clinic?', 'Who could benefit from evening appointments and who might miss out?',
    'How might a community centre help reduce social isolation?', 'What factors could explain unequal access to public transport for appointments?',
    'How could a school find out whether its wellbeing programme is effective?', 'What would you consider before moving a service online?',
    'How could a new clinic earn trust in a community?', 'How would you make a public health poster useful to more readers?',
    'Why might two neighbourhoods have different health priorities?', 'How could you involve young people in planning a local service?',
  ],
  [
    'A friend wants to see a private volunteer roster. How do you respond?', 'A colleague takes credit for another person’s idea. What would you do?',
    'You notice a mistake in a group report after it has been sent. How would you address it?', 'A teammate says an absent member has been unwell. What can you share?',
    'Someone offers you a gift for letting them skip a queue. How would you respond?', 'A classmate asks you to sign them in. What would you say?',
    'How would you respond to an unfair comment about a new volunteer?', 'A team member posts a photo without asking everyone pictured. What would you do?',
    'A close friend applies for a role you help recruit for. What should happen next?', 'A team lead asks you to ignore a minor error. What would influence your decision?',
  ],
  [
    'Tell me about feedback that changed a habit.', 'Describe a time you dealt with a setback.',
    'When did you last ask for help?', 'Describe a time when listening changed your view.',
    'Tell me about a promise you struggled to keep.', 'What is one habit you would like to change?',
    'When have you supported someone without being asked?', 'How do you respond when a plan changes suddenly?',
    'Describe a situation where you had to be patient.', 'When did you last recognise a gap in your knowledge?',
  ],
  [
    'Two teams need the same room. How would you allocate it?', 'You have funding for one of two promising projects. How would you choose?',
    'A survey contradicts what volunteers report. How would you investigate?', 'A short deadline leaves you with incomplete information. How do you respond?',
    'A popular proposal has a hidden cost. How would you evaluate it?', 'Two people describe the same disagreement differently. How would you investigate?',
    'Your group has fewer helpers than expected. What will you prioritise?', 'How would you judge whether to expand a pilot programme?',
    'A change saves time for staff but increases waiting for visitors. What matters?', 'How would you choose between two training methods with limited evidence?',
  ],
  [
    'A teammate regularly interrupts others. How would you discuss this?', 'How would you make a new volunteer feel welcome?',
    'A parent is frustrated by a last-minute cancellation. What would you say?', 'Explain a difficult idea to someone unfamiliar with the subject.',
    'Your team is divided over a decision. How do you bring the group together?', 'You have to apologise after giving someone the wrong deadline. What would you say?',
    'Tell me about a time you handed responsibility to someone else.', 'How would you encourage a quiet person to share their view?',
    'Someone rejects your feedback. How would you continue the conversation?', 'How would you lead a group with more experience than you?',
  ],
  [
    'Which experience most influenced your career choice?', 'What part of the profession are you most unsure about?',
    'Why does this course suit the way you learn?', 'How has your understanding of the profession changed?',
    'What alternative career have you considered and why?', 'Which responsibility of a clinician do you most want to understand?',
    'How will you sustain your motivation during a difficult placement?', 'What would you contribute to a university cohort?',
    'What have you learned from observing someone in a caring role?', 'What are you hoping to learn outside formal teaching?',
  ],
];
const feedback = [
  'Did you address cost, access and the views of people using the service?',
  'Did you clarify the facts, explain the competing responsibilities and propose a proportionate response?',
  'Did you describe a specific action and explain what changed afterwards?',
  'Did you compare options, identify missing information and justify a choice?',
  'Did you give the other person space to speak and check what they understood?',
  'Did you connect a particular experience to the work you hope to do?',
];
const steps = ['Format', 'Themes', 'Stations', 'Timing', 'Adjustments', 'Summary'];
const formats = ['You choose', 'University mix', 'Specific university'];
const storageKey = 'ucat.interview.sessions.v1';
type Station = { theme: number; prompt: string };
type Response = Station & { seconds: number; note: string };
type Session = { id: string; date: number; answers: Response[] };
type Options = { reading: number; answer: number; auto: boolean; hide: boolean; strict: boolean; recording: boolean };
const defaults: Options = { reading: 2, answer: 8, auto: false, hide: false, strict: true, recording: false };
const minutes = (n: number) => n < 0 ? 'Untimed' : n === 0 ? 'None' : n === 1 ? '1 minute' : n + ' minutes';
const clock = (n: number) => [Math.floor(n/60), n%60].map(v => String(v).padStart(2, '0')).join(':');
const shuffle = <T,>(items: T[]) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

type SessionHistory = { rows: Session[]; warning: string };
const unreadable = 'Unable to read interview history. Check browser storage and try again.';
function readHistory(): SessionHistory {
  try {
    return parseHistory(localStorage.getItem(storageKey));
  } catch { return { rows: [], warning: unreadable }; }
}

function parseHistory(raw: string | null): SessionHistory {
  if (raw === null) return { rows: [], warning: '' };
  const list: unknown = JSON.parse(raw);
  if (!Array.isArray(list)) return { rows: [], warning: unreadable };
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of list) {
    if (typeof item?.id !== 'string') continue;
    if (seen.has(item.id)) duplicates.add(item.id);
    seen.add(item.id);
  }
  const rows = list.filter((s: Session) => s && typeof s.id === 'string' && s.id.trim() && !duplicates.has(s.id)
    && Number.isSafeInteger(s.date) && Number.isFinite(new Date(s.date).getTime())
    && Array.isArray(s.answers) && s.answers.length && s.answers.every(a => a
      && Number.isInteger(a.theme) && a.theme >= 0 && a.theme < themes.length && typeof a.prompt === 'string'
      && typeof a.note === 'string' && Number.isSafeInteger(a.seconds) && a.seconds >= 0));
  return { rows, warning: rows.length === list.length ? ''
    : 'Some sessions could not be read. Only readable sessions are shown. The original history has been kept.' };
}

function appendSessions(pending: Session[]): SessionHistory {
  // Never let the display fallback authorise a write. Read inside the lock
  // and retain sessions finished in another tab since the last render.
  const raw = localStorage.getItem(storageKey);
  const history = parseHistory(raw);
  if (history.warning) return history;
  const saved = new Map(history.rows.map(session => [session.id, session]));
  const additions = pending.filter(session => {
    const prior = saved.get(session.id);
    if (!prior) return true;
    if (JSON.stringify(prior) !== JSON.stringify(session)) throw new Error('Conflicting session');
    return false;
  });
  if (!additions.length) return history;
  const rows = [...additions, ...history.rows].sort((a, b) => b.date - a.date);
  if (localStorage.getItem(storageKey) !== raw) throw new Error('History changed');
  localStorage.setItem(storageKey, JSON.stringify(rows));
  return { rows, warning: '' };
}

function Recorder({ onClip }: { onClip: (file: Blob) => void }) {
  const [status, setStatus] = useState<'idle' | 'waiting' | 'recording' | 'finished' | 'error'>('idle');
  const recorder = useRef<MediaRecorder | null>(null);
  const active = useRef(true);
  function stop() {
    const mic = recorder.current;
    if (mic && mic.state !== 'inactive') mic.stop();
    mic?.stream.getTracks().forEach(track => track.stop());
  }
  useEffect(() => {
    active.current = true;
    window.addEventListener('pagehide', stop);
    return () => {
      active.current = false;
      stop();
      window.removeEventListener('pagehide', stop);
    };
  }, []);
  async function record() {
    let stream: MediaStream | undefined;
    setStatus('waiting');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const mic = recorder.current = new MediaRecorder(stream);
      mic.ondataavailable = e => { if (e.data.size) onClip(e.data); };
      mic.onstop = () => { if (active.current) setStatus('finished'); };
      mic.start();
      setStatus('recording');
    } catch {
      stream?.getTracks().forEach(t => t.stop());
      if (active.current) setStatus('error');
    }
  }
  return <div className="admission-actions">
    {status === 'recording' ? <button className="button" onClick={stop}>Stop recording</button>
      : status === 'finished' ? <span role="status">Recording stopped</span>
        : <button className="button" disabled={status === 'waiting'} onClick={record}>
          {status === 'waiting' ? 'Waiting for microphone' : 'Record audio'}
        </button>}
    {status === 'error' && <span role="alert">Microphone unavailable. Continue with written notes or try again.</span>}
  </div>;
}

function Playback({ clip }: { clip: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(clip);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [clip]);
  return url ? <div className="admission-actions"><audio controls src={url} />
    <a download={'response.' + (clip.type.includes('mp4') ? 'm4a' : 'webm')} href={url}>Download audio</a>
  </div> : null;
}

function StationPractice({ options, stations, finish, clip, leave }: {
  options: Options; stations: Station[]; finish: (answers: Response[]) => void;
  clip: (index: number, file: Blob) => void; leave: () => void;
}) {
  const [answers, setAnswers] = useState<Response[]>([]);
  const [phase, setPhase] = useState<'reading' | 'answer' | 'between'>(options.reading ? 'reading' : 'answer');
  const [note, setNote] = useState('');
  const [started, setStarted] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  const [confirm, setConfirm] = useState(false);
  const index = answers.length;
  const current = stations[index];
  const reading = phase === 'reading';
  const duration = (reading ? options.reading : options.answer) * 60;
  const elapsed = Math.max(0, Math.floor((now - started) / 1000));
  const expired = duration > 0 && elapsed >= duration;
  useEffect(() => {
    if (phase === 'between') return;
    const tick = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, [phase]);
  function advance() {
    const time = Date.now();
    setStarted(time);
    setNow(time);
    setConfirm(false);
    if (reading) { setPhase('answer'); return; }
    if (phase === 'answer') {
      const seconds = Math.max(0, Math.floor((time - started) / 1000));
      const result = [...answers, { ...current, note, seconds: options.strict && duration > 0 ? Math.min(seconds, duration) : seconds }];
      if (result.length === stations.length) { finish(result); return; }
      setAnswers(result);
      setNote('');
      if (!options.auto) { setPhase('between'); return; }
    }
    setPhase(options.reading ? 'reading' : 'answer');
  }
  useEffect(() => {
    if (phase !== 'between' && expired && (reading || options.strict)) advance();
  });
  return <article>
    <h2>Station {index + 1} of {stations.length}</h2>
    {phase === 'between' ? <p>Continue when you are ready for the next station.</p> : <>
      <p>{themes[current.theme]} · {reading ? 'Reading' : 'Answering'}</p>
      <p className="admission-clock" role="timer">{duration < 0 ? clock(elapsed) : expired
        ? 'Overtime ' + clock(elapsed-duration) : clock(duration-elapsed)}</p>
      {(reading || !options.hide || !options.reading) && <p className="admission-prompt">{current.prompt}</p>}
      {!reading && <>
        <label>Response notes<textarea rows={4} maxLength={3000} value={note} onChange={e => setNote(e.target.value)} /></label>
        {options.recording && <Recorder key={index} onClip={file => clip(index, file)} />}
      </>}
    </>}
    <div className="admission-actions">
      {confirm ? <><span>Discard this practice session?</span>
        <button className="button" onClick={() => setConfirm(false)}>Keep practising</button>
        <button className="button primary" onClick={leave}>Discard</button></> : <>
        <button className="button" onClick={() => setConfirm(true)}>Exit practice</button>
        <button className="button primary" onClick={advance}>{reading ? 'Start answering' : phase === 'between' ? 'Next station'
          : index + 1 === stations.length ? 'Finish practice' : 'Finish station'}</button>
      </>}
    </div>
  </article>;
}

function NumberChoices({ title, values, chosen, change, time }: {
  title: string; values: number[]; chosen: number; change: (n: number) => void; time?: boolean;
}) {
  return <fieldset><legend>{title}</legend><div className="admission-actions">
    {values.map(n => <label key={n} className="admission-option"><input type="radio" name={title}
      checked={chosen === n} onChange={() => change(n)} /> {time ? minutes(n) : n}</label>)}
  </div></fieldset>;
}

export default function InterviewPractice() {
  const [step, setStep] = useState(0);
  const [format, setFormat] = useState(0);
  const [universities, setUniversities] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [count, setCount] = useState(3);
  const [options, setOptions] = useState(defaults);
  const [saved, setSaved] = useState(readHistory);
  const [pending, setPending] = useState<Session[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const refresh = () => setSaved(readHistory());
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) refresh();
    };
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);
  const [stations, setStations] = useState<Station[]>([]);
  const [view, setView] = useState<'Practice' | 'My Sessions' | 'Analytics' | 'Review'>('Practice');
  const [review, setReview] = useState<Session>();
  const [audio, setAudio] = useState<Record<string, Blob>>({});
  const [runId, setRunId] = useState('');
  const names = [...new Set(universities.split(',').map(u => u.trim()).filter(Boolean))];
  const ready = !!selected.length && (!format || (format === 1 ? names.length >= 2 : names.length === 1));
  const total = options.reading < 0 || options.answer < 0 ? 'Untimed' : minutes(count * (options.reading + options.answer));
  function start() {
    if (!ready) return;
    const topics = shuffle(selected);
    const decks = questions.map(shuffle);
    setRunId(crypto.randomUUID());
    setStations(Array.from({ length: count }, (_, i) => {
      const theme = topics[i % topics.length];
      const question = decks[theme][Math.floor(i / topics.length)];
      const school = names[i % names.length];
      return { theme, prompt: !format ? question : question + ' How would you apply your answer as a student at ' + school + '?' };
    }));
  }
  async function save(batch: Session[]) {
    setSaving(true);
    try {
      const write = () => appendSessions(batch);
      const next = navigator.locks ? await navigator.locks.request(storageKey, write) : write();
      setSaved(next);
      if (!next.warning) setPending([]);
    } catch {
      // Keep the review and all earlier unsaved sessions available to retry.
      setSaved(readHistory());
    } finally { setSaving(false); }
  }
  function finish(answers: Response[]) {
    const result = { id: runId, date: Date.now(), answers };
    const batch = [result, ...pending];
    setPending(batch);
    void save(batch);
    setStations([]);
    setReview(result);
    setView('Review');
    setStep(0);
  }
  const history = [...pending, ...saved.rows.filter(row => !pending.some(session => session.id === row.id))];
  const all = history.flatMap(session => session.answers);
  const reviewView = review && view === 'Review';
  return <Shell><section className="page-card teach-page"><div className="admission-study">
    <div className="teach-crumb"><Link to="/interviews">Interviews</Link> / Practice</div>
    <h1>Interview Practice Bank</h1>
    {stations.length ? <StationPractice options={options} stations={stations} finish={finish}
      clip={(index, file) => setAudio(prev => ({ ...prev, [runId + index]: file }))}
      leave={() => { setStations([]); setStep(0); }} /> : <>
      <div className="admission-steps">{(['Practice','My Sessions','Analytics'] as const).map(label =>
        <button key={label} aria-current={view === label ? 'step' : undefined} onClick={() => setView(label)}>{label}</button>)}</div>
      {saving ? <p role="status">Saving interview sessions…</p> : (saved.warning || pending.length > 0) &&
        <div className="admission-actions">
          <p role="alert">{saved.warning} {pending.length > 0 && <>
            {pending.length === 1 ? 'One session could not be saved.' : pending.length + ' sessions could not be saved.'}
            {' '}Keep this page open until you save your work.
          </>}</p>
          {pending.length > 0 ? <button className="button" onClick={() => void save(pending)}>Retry save</button>
            : <button className="button" onClick={() => setSaved(readHistory())}>Reload history</button>}
        </div>}
      {reviewView ? <>
        <h2>Session review</h2>
        {review.answers.map((answer, i) => <article key={i}><h3>Station {i+1} · {themes[answer.theme]}</h3>
          <p>{answer.prompt}</p><strong>Answer time {clock(answer.seconds)}</strong>
          <p>{answer.note || 'No written notes'}</p>
          {audio[review.id + i] && <Playback clip={audio[review.id + i]} />}
          <h3>Self-review</h3><p>{feedback[answer.theme]}</p>
        </article>)}
        <div className="admission-actions"><button className="button primary" onClick={() => setView('Practice')}>Practise again</button></div>
      </> : view === 'My Sessions' ? <>
        <h2>My Sessions</h2>
        {!history.length && !saved.warning && <p>Complete a practice session to review it here.</p>}
        {history.map(s => <article key={s.id}><h3>{new Date(s.date).toLocaleString()}</h3>
          <p>{s.answers.length} {s.answers.length===1?'station':'stations'}</p>
          <button className="button" onClick={() => { setReview(s); setView('Review'); }}>Review</button>
        </article>)}
      </> : view === 'Analytics' && saved.warning && !history.length ? <>
        <h2>Analytics</h2><p>Session totals are unavailable until history can be read.</p>
      </> : view === 'Analytics' ? <>
        <h2>Analytics</h2><p>{history.length} {history.length===1?'session':'sessions'} · {all.length} {all.length===1?'station':'stations'} completed</p>
        {themes.map((theme, i) => {
          const rows = all.filter(a => a.theme === i);
          const avg = rows.length ? Math.round(rows.reduce((sum, a) => sum + a.seconds, 0) / rows.length) : 0;
          return <article key={theme}><h3>{theme}</h3><p>{rows.length ? rows.length + ' completed · Average answer time ' + clock(avg) : 'No responses yet'}</p></article>;
        })}
      </> : <>
        <p>Original interview exercises. Completed responses and timing stay in this browser.</p>
        <article><h2>{step+1}. {steps[step]}</h2>
          {step === 0 && <div className="admission-actions">{formats.map((name, i) => <button className="button" key={name}
            onClick={() => { setFormat(i); setStep(1); if (i) setSelected(themes.map((_, j) => j)); }}>{name}</button>)}</div>}
          {step === 1 && <>
            {format !== 0 && <>
              <p>Tailor these exercises to your shortlist. Timing and themes are your own study choices.</p>
              <label>{format === 1 ? 'Two or more universities, separated by commas' : 'University'}
                <input value={universities} maxLength={300} onChange={e => setUniversities(e.target.value)} /></label>
            </>}
            <p>Choose one or more themes.</p>
            <div className="admission-grid">
              {themes.map((theme, i) => <label className="admission-option" key={theme}>
                <input type="checkbox" checked={selected.includes(i)} onChange={e => setSelected(e.target.checked
                  ? [...selected, i] : selected.filter(s => s !== i))} /> {theme}</label>)}
            </div>
          </>}
          {step === 2 && <NumberChoices title="Number of stations" values={[1,2,3,4,6,8,10]} chosen={count} change={setCount} />}
          {step === 3 && <>
            <NumberChoices title="Answer time" values={[5,6,8,10,-1]} chosen={options.answer} time change={answer => setOptions({...options, answer})} />
            <NumberChoices title="Reading time" values={[0,1,2,-1]} chosen={options.reading} time change={reading => setOptions({...options, reading, hide: reading ? options.hide : false})} />
          </>}
          {step === 4 && <fieldset><legend>Station settings</legend>
            {([['recording','Offer audio recording'],['hide','Hide prompt while answering'],['auto','Move to the next station automatically'],
              ['strict','Strict timing']] as const).map(([key,label]) => <label key={key} className="admission-option">
                <input type="checkbox" checked={options[key]} disabled={key === 'hide' && !options.reading || key === 'strict' && options.answer < 0}
                  onChange={e => setOptions({...options, [key]: e.target.checked})} /> {label}</label>)}
            <p>Turn off strict timing to allow overtime. Hiding the prompt requires reading time.</p>
          </fieldset>}
          {step === 5 && <><p>{formats[format]} · {selected.map(i => themes[i]).join(' · ')}</p>
            {format !== 0 && <p>{names.join(', ')}</p>}
            <p>Reading time {minutes(options.reading)} · Answer time {minutes(options.answer)}</p>
            <p>{options.answer < 0 ? 'Untimed' : options.strict ? 'Strict timing' : 'Overtime allowed'} · {options.auto ? 'Automatic transitions' : 'Manual transitions'}</p>
          </>}
          {options.recording && step >= 4 && <p>Use Record audio to turn on the microphone during an answer. Download recordings from the review before leaving this page. Audio is never uploaded.</p>}
          {step > 0 && <>
            <p role="status">{count} {count === 1 ? 'station' : 'stations'} · {total} total</p>
            <div className="admission-actions">
              <button className="button" onClick={() => setStep(step - 1)}>Back</button>
              <button className="button primary" disabled={!ready || (step === 5 && saving)} onClick={step < 5 ? () => setStep(step+1) : start}>{step < 5 ? 'Next' : 'Start practice'}</button>
            </div>
          </>}
        </article>
      </>}
    </>}
  </div></section></Shell>;
}
