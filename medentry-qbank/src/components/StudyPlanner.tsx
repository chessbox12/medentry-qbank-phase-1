import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarPlus, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { studyZones } from '../studyTime';
import { useProfile } from '../profile';
import {
  dayKey, parsePlan, planDate, planKey, planTimes, updatePlan,
  type CalendarResource, type StudySlot,
} from '../calendarResources';
import '../styles/study-planner.css';

type Draft = { resource: string; date: string; time: string; previous: StudySlot | null };
type Planner = {
  resources: Map<string, CalendarResource>;
  dates: Map<string, StudySlot[]>;
  open: (resource: string, previous?: StudySlot, date?: string, time?: string) => void;
};
const Plan = createContext<Planner | null>(null);
const transfer = 'application/x-ucat-study-resource';

function readPlan() {
  try { return parsePlan(localStorage.getItem(planKey)); }
  catch { return null; }
}

export function StudyPlanner({ items, anchor, onSave, children }: {
  items: CalendarResource[]; anchor: Date; onSave: (day: Date) => void; children: ReactNode;
}) {
  const [slots, setSlots] = useState(readPlan);
  const { timezone } = useProfile();
  const zone = studyZones.includes(timezone) ? timezone : studyZones[0];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const focusAfterSave = useRef('');
  const resources = new Map(items.map(item => [item.id, item]));
  const dates = new Map<string, StudySlot[]>();
  for (const slot of slots ?? []) {
    const day = dates.get(slot.date) ?? [];
    day.push(slot);
    dates.set(slot.date, day);
  }
  const open: Planner['open'] = (resource, previous, date, time) => {
    setError('');
    setDraft({ resource, date: date ?? previous?.date ?? dayKey(anchor),
      time: time ?? previous?.time ?? '09:00', previous: previous ?? null });
  };
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === planKey || event.key === null) setSlots(readPlan());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  useLayoutEffect(() => {
    if (draft && !dialog.current?.open) dialog.current?.showModal();
    if (!draft && focusAfterSave.current) {
      const target = document.getElementById('study-slot-' + focusAfterSave.current);
      focusAfterSave.current = '';
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }, [draft]);
  const close = () => { dialog.current?.close(); setDraft(null); };
  const save = (remove = false) => {
    if (!draft) return;
    const current = readPlan();
    if (!current) { setError('Your study plan could not be read. No changes were saved.'); return; }
    const { resource, date, time, previous } = draft;
    const day = planDate(date);
    if (!remove && !day) { setError('Choose a valid calendar date.'); return; }
    const next = remove ? null : { id: previous?.id ?? crypto.randomUUID(), resource, date, time };
    let updated: StudySlot[];
    try { updated = updatePlan(current, previous, next); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Check your dates.'); return; }
    try { localStorage.setItem(planKey, JSON.stringify(updated)); }
    catch { setError('Could not save your study plan. Check that this browser allows local storage and has free space.'); return; }
    setSlots(updated);
    if (day && next) { focusAfterSave.current = next.id; onSave(day); }
    close();
  };
  const item = draft && resources.get(draft.resource);
  return <Plan.Provider value={{ dates, resources, open }}>
    {children}
    {slots === null && <p role="alert">This browser could not load your study plan. Saved entries have been left in place.</p>}
    {draft && <dialog className="study-plan-dialog" ref={dialog} aria-labelledby="study-plan-title"
      onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <form onSubmit={event => { event.preventDefault(); save(); }}>
        <div className="study-plan-heading">
          <h2 id="study-plan-title">{draft.previous ? 'Study session' : 'Plan a study session'}</h2>
          <button type="button" className="icon-button" aria-label="Close study session" onClick={close}><X size={18} /></button>
        </div>
        <strong>{item?.title ?? 'Resource no longer available'}</strong>
        <div className="study-plan-fields">
          <label>Date<input type="date" required value={draft.date} onChange={event => {
            setError(''); setDraft({ ...draft, date: event.target.value });
          }} /></label>
          <label>Time<select value={draft.time} onChange={event => {
            setError(''); setDraft({ ...draft, time: event.target.value });
          }}>{planTimes.map(time => <option key={time}>{time}</option>)}</select></label>
        </div>
        <p>Saved in this browser only. {zone === 'Local time' ? 'Times use your local clock.' : 'Times use ' + zone + '.'}</p>
        {error && <p role="alert" className="error-text">{error}</p>}
        <div className="study-plan-actions">
          {draft.previous && <button type="button" className="text-button" onClick={() => save(true)}>Remove</button>}
          {draft.previous && item && <Link className="button outline" to={item.path}>OPEN</Link>}
          <button type="submit" className="button primary" disabled={!item}>SAVE</button>
        </div>
      </form>
    </dialog>}
  </Plan.Provider>;
}

export function PlanButton({ item }: { item: CalendarResource }) {
  const plan = useContext(Plan)!;
  return <button className="plan-resource" type="button" aria-label={'Plan ' + item.title}
    title="Plan a study session" onClick={() => plan.open(item.id)} draggable
    onDragStart={event => {
      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData(transfer, item.id);
    }}><CalendarPlus size={16} aria-hidden="true" /></button>;
}

export function StudyCell({ day, time, children, label, outside }: {
  day: Date; time?: string; children?: ReactNode; label?: string; outside?: boolean;
}) {
  const plan = useContext(Plan)!;
  const date = dayKey(day);
  const slots = plan.dates.get(date);
  return <td aria-label={label} className={outside ? 'outside-month' : undefined}
    onDragOver={event => {
      if (event.dataTransfer.types.includes(transfer)) event.preventDefault();
    }} onDrop={event => {
      const id = event.dataTransfer.getData(transfer);
      if (!plan.resources.has(id)) return;
      event.preventDefault();
      plan.open(id, undefined, date, time);
    }}>
    {children}
    {slots?.map(slot => {
      if (time && slot.time !== time) return null;
      const name = slot.time + ' ' + (plan.resources.get(slot.resource)?.title ?? 'Unavailable');
      return <button key={slot.id} id={'study-slot-' + slot.id} type="button" className="study-slot"
        title={name} onClick={() => plan.open(slot.resource, slot)}>{name}</button>;
    })}
  </td>;
}
