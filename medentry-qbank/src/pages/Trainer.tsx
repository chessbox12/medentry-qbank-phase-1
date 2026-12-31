import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Calculator, ChartNoAxesCombined, ChevronDown, ChevronLeft, Lightbulb, Pause, Play, RotateCcw, Trophy, X } from 'lucide-react';
import { CalculatorPanel } from '../components/CalculatorPanel';
import { Shell } from '../components/Shell';
import { catalogue, clockStopped, scoreRound, startRound, targetMs, timerValue } from '../trainers/catalogue';
import { DecisionExercise } from '../trainers/DecisionExercise';
import { TrainerTips } from '../trainers/TrainerTips';
import { QuantitativeExercise } from '../trainers/QuantitativeExercise';
import { VerbalExercise } from '../trainers/VerbalExercise';
import { readingPace } from '../trainers/verbal';
import { restoreGraphStep } from '../trainers/quantitative';
import { displayLevel, stages } from '../trainers/levels';
import type { Answers, TrainerId } from '../trainers/model';
import { clockText, finishRound, progressSession, storeKey, trainerFromSlug, type TrainerStore, type Result, type Pace, type Round } from '../trainers/progress';
import { Leaderboard, Performance, ResultsPanel, TrainerStats } from '../trainers/ResultsPanel';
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
  const performance = title === 'Progress';
  const leaderboard = title === 'Rank';
  const variant = leaderboard ? ' tr-leaderboard' : performance ? ' tr-performance' : title === 'Tips and Tricks' ? ' tr-guide' : '';
  return <dialog className={'tr-modal' + variant} ref={ref} aria-labelledby="trainer-title" onCancel={e => { e.preventDefault(); close(); }}>
    <header><h2 id="trainer-title">{performance ? 'Performance Graph' : leaderboard ? 'Leaderboard - ANZ' : title}</h2><button aria-label="Close dialog" onClick={close}><X size={20} /></button></header>
    {children}
    <button className={variant ? 'tr-outline' : 'tr-primary'} onClick={close}>Close</button>
  </dialog>;
}

function Settings({ id, store, save }: { id: TrainerId; store: TrainerStore; save: (state: TrainerStore) => void }) {
  const { level, pace } = store;
  return <div className="tr-settings">
    <label>Level
      <select value={displayLevel(level)} onChange={e => save({ ...store, level: stages[Number(e.currentTarget.value) - 1].difficulty })}>
        {stages.map((stage, i) => <option value={i + 1} key={stage.name}>{i + 1}</option>)}
      </select>
    </label>
    <strong>{stages[displayLevel(level) - 1].name}</strong>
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

type Panel = 'Tips and Tricks' | 'Progress' | 'Rank' | 'Level and timing' | 'Restart this round?' | 'Progress could not be saved';
type Phase = 'setup' | 'running' | 'paused' | 'results';

// The session keeps the exact failed save in this tab across route changes.
// Distinguish unsaved settings and discards from an untouched read error.
const failedWrites = new WeakSet<TrainerStore>();
function needsSave(state: TrainerStore) {
  return state.unavailable && (failedWrites.has(state) || !!state.draft || state.history.length > 0);
}

function restoredStore(store: TrainerStore): TrainerStore {
  return store.draft ? { ...store, draft: restoreGraphStep(store.draft) } : store;
}

function Session({ id }: { id: TrainerId }) {
  const [session] = useState(() => progressSession(id, true));
  const [store, setStore] = useState(() => restoredStore(session.read()));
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
  const unsaved = needsSave(store);
  const [name, , instructions] = catalogue[id];
  const title = name + ' Trainer';
  const round = review && result ? result : draft ? { ...draft, elapsedMs: elapsed } : startRound(id, store, 1234, 0);
  const Exercise = id === 'syllogisms' || id === 'venn-diagram' ? DecisionExercise :
    id === 'inference' || id === 'keyword-scanning' || id === 'speed-reading' ? VerbalExercise : QuantitativeExercise;

  function restore(saved: TrainerStore) {
    const state = restoredStore(saved);
    clock.current = null;
    latest.current = state;
    setStore(state);
    setElapsed(state.draft?.elapsedMs ?? 0);
    setPhase(state.draft ? 'paused' : 'setup');
    setPanel(undefined);
    setResult(undefined);
    setCalculator(false);
    setConflict(true);
  }

  function save(state: TrainerStore) {
    const saved = session.write(state);
    if (saved.conflict) {
      restore(saved.state);
      return false;
    }
    if (saved.state.unavailable) failedWrites.add(saved.state);
    latest.current = saved.state;
    setStore(saved.state);
    setConflict(false);
    return true;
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
    if (!save({ ...store, draft: next })) return;
    setElapsed(0);
    clock.current = performance.now();
    setPhase('running');
    page.current?.scrollIntoView({ block: 'start' });
  }

  function pause() {
    const state = latest.current;
    if (!running || !state.draft) return true;
    const elapsedMs = readClock();
    clock.current = null;
    setElapsed(elapsedMs);
    if (!save({ ...state, draft: { ...state.draft, elapsedMs } })) return false;
    setCalculator(false);
    setPhase('paused');
    return true;
  }

  function retrySave() {
    const state = latest.current;
    const draft = state.draft;
    return save(running && draft ? { ...state, draft: { ...draft, elapsedMs: readClock() } } : state);
  }

  function exit(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    // Confirm the final checkpoint before promising a saved exit.
    if (running ? !pause() : unsaved && !retrySave()) {
      event.preventDefault();
      return;
    }
    const state = latest.current;
    if (needsSave(state)) {
      event.preventDefault();
      setPanel('Progress could not be saved');
    }
  }

  function resume() {
    if (!draft) return;
    clock.current = clockStopped(draft) ? null : performance.now() - draft.elapsedMs;
    setPhase('running');
  }

  function discardDraft() {
    clock.current = null;
    if (!save({ ...store, draft: undefined })) return;
    setPanel(undefined);
    setCalculator(false);
    setElapsed(0);
    setPhase('setup');
  }

  function update(data: Answers, done = false) {
    const current = latest.current;
    if (!running || !current.draft || current.draft.started !== draft?.started || current.draft.seed !== draft.seed) return;
    const elapsedMs = readClock();
    const next = { ...current.draft, elapsedMs, data };
    if (done) {
      const completed = finishRound(current, next, scoreRound(next), Date.now());
      clock.current = null;
      if (!save(completed)) return;
      setResult(completed.history[0]);
      setPhase('results');
      setCalculator(false);
      return;
    }
    // Multiple actions can share a displayed timer tick. Start the clock
    // from the actual transition even if the displayed timestamp is stale.
    if (id === 'graph-table' && (data.index !== current.draft.data.index || data.step !== current.draft.data.step)) {
      next.data = { ...data, stepStart: String(elapsedMs) };
    }
    if (clockStopped(next)) {
      if (id === 'graph-table') next.data = { ...next.data, stepEnd: String(elapsedMs) };
      clock.current = null;
    } else if (clock.current === null) clock.current = performance.now() - elapsedMs;
    if (save({ ...current, draft: next })) setElapsed(elapsedMs);
  }

  useLayoutEffect(() => {
    if (review && result) {
      page.current?.focus({ preventScroll: true });
      page.current?.scrollIntoView({ block: 'start' });
    }
  }, [review, result]);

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
      const saved = session.write({ ...state, draft: { ...state.draft, elapsedMs } });
      latest.current = saved.state;
      return saved.conflict;
    };
    const hide = () => {
      if (checkpoint()) return restore(latest.current);
      if (latest.current.draft) {
        setStore(latest.current);
        setElapsed(latest.current.draft.elapsedMs);
        setCalculator(false);
        setPhase('paused');
      }
    };
    const sync = (event: StorageEvent) => {
      if (event.key !== storeKey(id) && event.key !== null) return;
      const changed = session.refresh();
      if (changed) restore(changed);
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
  }, [id, session]);

  const close = () => setPanel(undefined);
  return <Shell>
    <section className="page-card tr-page" ref={page} data-trainer={id} tabIndex={-1} aria-label={review ? title + ' results' : title}
      onKeyDownCapture={event => {
        // A held Enter must not submit the next step or skip another question.
        if (event.repeat && event.key === 'Enter' && event.target instanceof Element
          && event.target.closest('button, a, form')) event.preventDefault();
      }}>
      <header className="tr-heading">
        <div><div className="tr-crumb"><Link to={root} onClick={exit}><ChevronLeft size={16} />Skill Trainers</Link><span> / {title}</span></div>
          <h1>{title}</h1></div>
        <div className="tr-tools">
          {running || paused ? <>
            {running && <button aria-label="Pause" title="Pause" onClick={pause}><Pause size={17} /></button>}
            <button aria-label="Restart" title="Restart" onClick={() => { if (pause()) setPanel('Restart this round?'); }}><RotateCcw size={16} /></button>
            <Link to={root} onClick={exit} aria-label="Exit and save" title="Exit and save"><X size={18} /></Link>
          </> : <>
            <button aria-label="Progress" title="Progress" onClick={() => setPanel('Progress')}><ChartNoAxesCombined size={16} /></button>
            <button aria-label="Rank" title="Leaderboard" onClick={() => setPanel('Rank')}><Trophy size={15} /></button>
          </>}
        </div>
      </header>
      {store.unavailable && <p role="alert">Your browser could not save or restore progress. Keep this tab open to continue.
        {unsaved && <> <button className="text-button" onClick={retrySave}>Try saving again</button></>}
      </p>}
      {conflict && <p role="status">Progress changed in another tab. The latest saved round is shown.</p>}
      {setup && !!store.unverifiedDrafts?.length && <p role="status">
        A saved round couldn’t be resumed. Its data is still in this browser. You can start a new round.
      </p>}
      {setup && !!store.unverifiedHistory?.length && <p role="status">
        Some saved results could not be verified. They are still stored in this browser and excluded from your scores and rank.
      </p>}
      <div className="tr-info">
        <button aria-expanded={expanded} aria-controls="tr-instructions" onClick={() => setExpanded(!expanded)}>Instructions <ChevronDown size={16} /></button>
        {(!running || id === 'venn-diagram' || id === 'syllogisms' || id === 'graph-table') &&
          <button className="tr-tips" onClick={() => { if (pause()) setPanel('Tips and Tricks'); }}><Lightbulb size={16} />Tips and Tricks</button>}
      </div>
      <div hidden={!expanded} id="tr-instructions">
        <p>{id === 'inference' && !round.inferenceVersion
          ? 'Select two sentences that support each conclusion. Select a sentence again to remove it. Complete each pair before moving on.'
          : id === 'syllogisms' && !round.syllogismVersion
            ? 'This saved round uses the earlier rules. Each named group has at least one member. “Some” means at least one, possibly all. Choose Yes only if the statement must follow.'
            : instructions}</p>
        <p>{setup ? 'Select Level to adjust difficulty and timing, then press Start.' : 'Use the Skill Trainers link to return to the catalogue.'}</p>
      </div>
      {setup && <TrainerStats id={id} store={store} settings={() => setPanel('Level and timing')} />}
      {review && result && <ResultsPanel key={result.started + '-' + result.seed}
        history={history.slice(history.indexOf(result))} result={result} retry={begin} open={setResult} />}
      <div className={review ? 'tr-review' : 'tr-board' + (setup || paused ? ' tr-preview' : '')}>
        {(setup || paused) && <button className="tr-primary tr-start" onClick={paused ? resume : begin}>{paused ? 'RESUME' : 'START'}<Play size={14} /></button>}
        <div inert={setup || paused} className="tr-exercise">
          {(!setup || id !== 'inference') && <Exercise key={phase + '-' + round.seed + '-' + round.started}
            {...round} preview={setup || paused} review={review}
            update={data => update(data)} finish={data => update(data, true)}
            timer={running ? <Timer round={round} /> : null}
            calculator={<button className="tr-outline tr-calculator" onClick={() => setCalculator(!calculator)}>Calculator <Calculator size={18} /></button>} />}
        </div>
      </div>
      {review && <button className="tr-skip tr-return" onClick={() => { setResult(undefined); setPhase('setup'); page.current?.scrollIntoView(); }}>Back to trainer</button>}
      {calculator && <CalculatorPanel onClose={() => setCalculator(false)} />}
      {panel && <Modal title={panel} close={close}>
        {panel === 'Tips and Tricks' && <TrainerTips id={id} legacy={id === 'syllogisms' && !round.syllogismVersion} />}
        {panel === 'Progress could not be saved' && <>
          <p>Your latest work is still in this tab. Check browser storage and try again. Leaving now will lose any unsaved changes.</p>
          <div className="tr-actions">
            <Link className="tr-outline" to={root} onClick={exit}>Retry save and exit</Link>
            <Link className="tr-skip" to={root} onClick={event => {
              if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.button === 0) session.abandon();
            }}>Leave without saving</Link>
          </div>
        </>}
        {panel === 'Level and timing' && <Settings id={id} store={store} save={save} />}
        {panel === 'Rank' && <Leaderboard store={store} title={title} />}
        {panel === 'Restart this round?' && <>
          <p>Restarting or returning to setup discards this unfinished round. Your completed results will be kept.</p>
          <div className="tr-actions">
            <button className="tr-outline" onClick={begin}>Restart</button>
            <button className="tr-skip" onClick={discardDraft}>Discard and return to setup</button>
          </div>
        </>}
        {panel === 'Progress' && <Performance id={id} store={store} title={title} open={r => {
          close(); setResult(r); setPhase('results');
        }} />}
      </Modal>}
    </section>
  </Shell>;
}

export default function Trainer() {
  const id = trainerFromSlug(useParams().trainer);
  return id ? <Session key={id} id={id} /> : <Navigate replace to={root} />;
}
