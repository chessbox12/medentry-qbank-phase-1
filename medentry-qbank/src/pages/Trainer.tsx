import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Calculator, ChartNoAxesCombined, ChevronDown, ChevronLeft, Info, Lightbulb, Pause, Play, RotateCcw, Trophy, X } from 'lucide-react';
import { CalculatorPanel } from '../components/CalculatorPanel';
import { Shell } from '../components/Shell';
import { catalogue, scoreRound, startRound, targetMs, timerValue } from '../trainers/catalogue';
import { DecisionExercise } from '../trainers/DecisionExercise';
import { QuantitativeExercise } from '../trainers/QuantitativeExercise';
import { VerbalExercise } from '../trainers/VerbalExercise';
import { readingPace } from '../trainers/verbal';
import type { Answers, TrainerId } from '../trainers/model';
import { clockText, finishRound, loadProgress, saveProgress, storeKey, trainerFromSlug, type TrainerStore, type Result, type Pace, type Round } from '../trainers/progress';
import { Evolution, Rank, ResultsPanel } from '../trainers/ResultsPanel';
import '../styles/trainer.css';

const root = '/ucat/skill-trainers';

function Timer({ round }: { round: Round }) {
  const { value, label, up } = timerValue(round);
  const text = clockText(value, !up);
  return <div className="tr-timer" role="timer" aria-label={label + ' ' + text}>
    <span>{label}</span>
    <span aria-hidden="true">{text.split('').map((digit, i) => <span key={i}>{digit}</span>)}</span>
  </div>;
}

function Modal({ children, title, close }: { children: ReactNode; title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    dialog.showModal();
    return () => { dialog.close(); document.documentElement.style.overflow = previous; };
  }, []);
  return <dialog className="tr-modal" ref={ref} aria-labelledby="trainer-title" onCancel={e => { e.preventDefault(); close(); }}>
    <header><h2 id="trainer-title">{title}</h2><button aria-label="Close dialog" onClick={close}><X size={20} /></button></header>
    {children}
    <button className="tr-primary" onClick={close}>Close</button>
  </dialog>;
}

function Settings({ id, store, save }: { id: TrainerId; store: TrainerStore; save: (state: TrainerStore) => void }) {
  const { level, pace } = store;
  return <div className="tr-settings">
    <label>Level
      <select value={level} onChange={e => save({ ...store, level: Number(e.currentTarget.value) })}>
        {Array.from({ length: 10 }, (_, i) => <option value={i + 1} key={i}>{i + 1}</option>)}
      </select>
    </label>
    <label>Time allowance
      <select value={pace} onChange={e => save({ ...store, pace: Number(e.currentTarget.value) as Pace })}>
        <option value={1}>Standard</option><option value={1.5}>50% extra</option><option value={2}>Double time</option>
      </select>
    </label>
    <p>{clockText(targetMs(id, level, pace))} {id === 'graph-table' ? 'per step' : id === 'speed-reading' ? 'for comprehension' : 'per round'}</p>
    {id === 'speed-reading' && <p>{readingPace(level).wpm} words per minute, {readingPace(level).chunkSize} words at a time.</p>}
    <label><input type="checkbox" checked={store.automatic} onChange={e => save({ ...store, automatic: e.currentTarget.checked })} /> Automatic progression</label>
    <p>With automatic progression, score at least 80% within the time target to move up a level. You can continue working beyond the target.</p>
    <p>These practice scores and levels are saved in this browser.</p>
  </div>;
}

type Panel = 'Tips and Tricks' | 'Progress' | 'Rank' | 'Level and timing' | 'Restart this round?';
type Phase = 'setup' | 'running' | 'paused' | 'results';

function Session({ id }: { id: TrainerId }) {
  const [store, setStore] = useState(() => loadProgress(id));
  const [phase, setPhase] = useState<Phase>(store.draft ? 'paused' : 'setup');
  const [panel, setPanel] = useState<Panel>();
  const [expanded, setExpanded] = useState(false);
  const [calculator, setCalculator] = useState(false);
  const [result, setResult] = useState<Result>();
  const [elapsed, setElapsed] = useState(store.draft?.elapsedMs ?? 0);
  const [conflict, setConflict] = useState(false);
  const clock = useRef<number | null>(null);
  const latest = useRef(store);
  const page = useRef<HTMLElement>(null);
  const running = phase === 'running';
  const paused = phase === 'paused';
  const setup = phase === 'setup';
  const review = phase === 'results';
  const { draft, history } = store;
  const [name, , instructions, tip] = catalogue[id];
  const title = name + ' Trainer';
  const attempts = id === 'keyword-scanning' || id === 'numeric-keypad';
  const round = review && result ? result : draft ? { ...draft, elapsedMs: elapsed } : startRound(id, store, 1234, 0);
  const Exercise = id === 'syllogisms' || id === 'venn-diagram' ? DecisionExercise :
    id === 'inference' || id === 'keyword-scanning' || id === 'speed-reading' ? VerbalExercise : QuantitativeExercise;

  function save(state: TrainerStore) {
    latest.current = saveProgress(id, state);
    setStore(latest.current);
  }

  function readClock() {
    return clock.current === null ? latest.current.draft?.elapsedMs ?? 0 : Math.max(0, performance.now() - clock.current);
  }

  function begin() {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const next = startRound(id, store, seed, Date.now());
    setPanel(undefined);
    setExpanded(false);
    setResult(undefined);
    setCalculator(false);
    save({ ...store, draft: next });
    setElapsed(0);
    clock.current = performance.now();
    setPhase('running');
    page.current?.scrollIntoView({ block: 'start' });
  }

  function pause() {
    if (!running || !draft) return;
    const elapsedMs = readClock();
    clock.current = null;
    setElapsed(elapsedMs);
    save({ ...store, draft: { ...draft, elapsedMs } });
    setCalculator(false);
    setPhase('paused');
  }

  function resume() {
    if (!draft) return;
    if (draft.data.locked !== '1') clock.current = performance.now() - draft.elapsedMs;
    setPhase('running');
  }

  function discardDraft() {
    clock.current = null;
    save({ ...store, draft: undefined });
    setPanel(undefined);
    setCalculator(false);
    setElapsed(0);
    setPhase('setup');
  }

  function update(data: Answers, done = false) {
    const current = latest.current;
    if (!running || !current.draft || current.draft.started !== draft?.started) return;
    const elapsedMs = readClock();
    const next = { ...current.draft, elapsedMs, data };
    if (done) {
      const completed = finishRound(current, next, scoreRound(next), Date.now());
      clock.current = null;
      save(completed);
      setResult(completed.history[0]);
      setPhase('results');
      setCalculator(false);
      page.current?.scrollIntoView({ block: 'start' });
      return;
    }
    if (id === 'graph-table') {
      if (data.stepStart !== current.draft.data.stepStart) next.data = { ...data, stepStart: String(elapsedMs) };
      if (data.locked === '1') {
        next.data = { ...next.data, stepEnd: String(elapsedMs) };
        clock.current = null;
      } else if (clock.current === null) clock.current = performance.now() - elapsedMs;
    }
    save({ ...current, draft: next });
    setElapsed(elapsedMs);
  }

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => setElapsed(readClock()), id === 'speed-reading' ? 50 : 150);
    return () => clearInterval(interval);
  }, [running, id]);

  useLayoutEffect(() => {
    const checkpoint = () => {
      const state = latest.current;
      if (clock.current === null || !state.draft) return;
      const elapsedMs = readClock();
      clock.current = null;
      latest.current = saveProgress(id, { ...state, draft: { ...state.draft, elapsedMs } });
    };
    const hide = () => {
      checkpoint();
      if (latest.current.draft) {
        setStore(latest.current);
        setElapsed(latest.current.draft.elapsedMs);
        setCalculator(false);
        setPhase('paused');
      }
    };
    const sync = (event: StorageEvent) => {
      if (event.key !== storeKey(id) && event.key !== null) return;
      clock.current = null;
      latest.current = loadProgress(id);
      setStore(latest.current);
      setElapsed(latest.current.draft?.elapsedMs ?? 0);
      setPhase(latest.current.draft ? 'paused' : 'setup');
      setPanel(undefined);
      setCalculator(false);
      setConflict(true);
    };
    const visibility = () => { if (document.hidden && id === 'speed-reading') hide(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', hide);
    window.addEventListener('storage', sync);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('storage', sync);
      checkpoint();
    };
  }, [id]);

  const close = () => setPanel(undefined);
  return <Shell>
    <section className="page-card tr-page" ref={page} data-trainer={id}>
      <header className="tr-heading">
        <div><div className="tr-crumb"><Link to={root}><ChevronLeft size={16} />Skill Trainers</Link><span> / {title}</span></div>
          <h1>{title}</h1></div>
        <div className="tr-tools">
          {running || paused ? <>
            {running && <button aria-label="Pause" title="Pause" onClick={pause}><Pause size={17} /></button>}
            <button aria-label="Restart" title="Restart" onClick={() => { pause(); setPanel('Restart this round?'); }}><RotateCcw size={16} /></button>
            <Link to={root} aria-label="Exit and save" title="Exit and save"><X size={18} /></Link>
          </> : <>
            <button aria-label="Progress" title="Progress" onClick={() => setPanel('Progress')}><ChartNoAxesCombined size={16} /></button>
            <button aria-label="Rank" title="Rank" onClick={() => setPanel('Rank')}><Trophy size={15} /></button>
          </>}
        </div>
      </header>
      {store.unavailable && <p role="alert">Your browser could not save or restore progress. Keep this tab open to continue.</p>}
      {conflict && <p role="status">Progress changed in another tab. The latest saved round is shown.</p>}
      <div className="tr-info">
        <button aria-expanded={expanded} aria-controls="tr-instructions" onClick={() => setExpanded(!expanded)}>Instructions <ChevronDown size={16} /></button>
        {(!running || id === 'venn-diagram' || id === 'syllogisms' || id === 'graph-table') &&
          <button className="tr-tips" onClick={() => { pause(); setPanel('Tips and Tricks'); }}><Lightbulb size={16} />Tips and Tricks</button>}
      </div>
      <div hidden={!expanded} id="tr-instructions">
        <p>{instructions}</p>
        <p>{setup ? 'Select Level to adjust difficulty and timing, then press Start.' : 'Use the Skill Trainers link to return to the catalogue.'}</p>
      </div>
      {setup && <div className="tr-stats">
        <button aria-label="Level and timing" title="Level and timing" onClick={() => setPanel('Level and timing')}>
          <b>{history.length || !store.automatic || store.level !== 1 ? store.level : 'N/A'} <Info size={16} /></b>Level</button>
        <div><b>{attempts ? history.length : history.reduce((sum, h) => sum + h.total, 0)}</b>{attempts ? 'No. Attempts' : 'Total Questions'}</div>
        <div><b>{clockText(history.reduce((sum, h) => sum + h.elapsedMs, 0))}</b>Total Practice Time</div>
      </div>}
      {review && result && <ResultsPanel history={history.filter(r => r.completed <= result.completed)} result={result} retry={begin} />}
      <div className={review ? 'tr-review' : 'tr-board' + (setup || paused ? ' tr-preview' : '')}>
        {(setup || paused) && <button className="tr-primary tr-start" onClick={paused ? resume : begin}>{paused ? 'RESUME' : 'START'}<Play size={14} /></button>}
        <div inert={setup || paused} className="tr-exercise">
          {(!setup || id !== 'inference') && <Exercise key={phase + '-' + round.seed}
            {...round} preview={setup || paused} review={review}
            update={data => update(data)} finish={data => update(data, true)}
            timer={running ? <Timer round={round} /> : null}
            calculator={<button className="tr-outline tr-calculator" onClick={() => setCalculator(!calculator)}>Calculator <Calculator size={18} /></button>} />}
        </div>
      </div>
      {review && <button className="tr-skip tr-return" onClick={() => { setResult(undefined); setPhase('setup'); page.current?.scrollIntoView(); }}>Back to trainer</button>}
      {calculator && <CalculatorPanel onClose={() => setCalculator(false)} />}
      {panel && <Modal title={panel} close={close}>
        {panel === 'Tips and Tricks' && <p>{tip}</p>}
        {panel === 'Level and timing' && <Settings id={id} store={store} save={save} />}
        {panel === 'Rank' && <Rank history={history} />}
        {panel === 'Restart this round?' && <>
          <p>Restarting or returning to setup discards this unfinished round. Your completed results will be kept.</p>
          <div className="tr-actions">
            <button className="tr-outline" onClick={begin}>Restart</button>
            <button className="tr-skip" onClick={discardDraft}>Discard and return to setup</button>
          </div>
        </>}
        {panel === 'Progress' && <>
          <Evolution history={history} />
          <div className="tr-history">{history.map(r => <button key={r.started} onClick={() => {
            close(); setResult(r); setPhase('results'); page.current?.scrollIntoView();
          }}><span>{new Date(r.completed).toLocaleString()} · Level {r.level}</span><span>{r.correct}/{r.total} · {r.points} points</span></button>)}</div>
        </>}
      </Modal>}
    </section>
  </Shell>;
}

export default function Trainer() {
  const id = trainerFromSlug(useParams().trainer);
  return id ? <Session key={id} id={id} /> : <Navigate replace to={root} />;
}
