import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, ExternalLink, X } from 'lucide-react';
import type { HistoryItem } from '../types';
import '../styles/work-heat-map.css';

const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export function workCounts(attempts: HistoryItem[] | null, month: Date) {
  const counts = new Map<number, number>();
  for (const row of attempts ?? []) {
    if (row.status !== 'submitted' || typeof row.submittedAt !== 'string') continue;
    const date = new Date(row.submittedAt);
    // A later review changes updatedAt. Only use an original, valid submission timestamp.
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== row.submittedAt
      || date.getFullYear() !== month.getFullYear() || date.getMonth() !== month.getMonth()) continue;
    counts.set(date.getDate(), (counts.get(date.getDate()) ?? 0) + 1);
  }
  return counts;
}

type Activity = { attempts: HistoryItem[] | null; pending: boolean };

function HeatMonth({ month, attempts }: { month: Date; attempts: HistoryItem[] }) {
  const counts = workCounts(attempts, month);
  const offset = (month.getDay() + 6) % 7;
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const label = monthLabel.format(month);
  return <table aria-label={label + ' local QBank submissions'}>
    <caption>{label}</caption>
    <thead><tr>{weekdays.map(day => <th key={day} scope="col">{day}</th>)}</tr></thead>
    <tbody>{Array.from({ length: Math.ceil((length + offset) / 7) }, (_, week) =>
      <tr key={week}>{weekdays.map((weekday, column) => {
        const day = week * 7 + column - offset + 1;
        if (day < 1 || day > length) return <td key={weekday} />;
        const value = counts.get(day) ?? 0;
        const note = value + (value === 1 ? ' submission' : ' submissions');
        return <td key={weekday} title={note} data-level={Math.min(5, value)}>
          {day}<span className="visually-hidden">, {note}</span>
        </td>;
      })}</tr>
    )}</tbody>
  </table>;
}

function HeatDialog({ attempts, pending, onDismiss }: Activity & { onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [today] = useState(() => new Date());
  const [previousYear, setPreviousYear] = useState(false);
  const [slot, setSlot] = useState(() => Math.floor(today.getMonth() / 4));
  const year = today.getFullYear() - (previousYear ? 1 : 0);
  const available = !pending && attempts !== null;
  const months = Array.from({ length: 4 }, (_, index) => new Date(year, slot * 4 + index, 1));
  function advance(direction: -1 | 1) {
    const target = slot + direction;
    // Keep keyboard focus in the dialog when the pressed arrow becomes disabled.
    if (target === 0 || target === 2) {
      dialog.current?.querySelectorAll<HTMLButtonElement>('.heat-step')[direction === 1 ? 0 : 1]?.focus({ preventScroll: true });
    }
    setSlot(target);
  }
  useLayoutEffect(() => {
    const element = dialog.current!;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      element.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  return createPortal(<dialog ref={dialog} className="work-heat" aria-labelledby="work-heat-title"
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}>
    <div className="work-heat-panel">
      <button className="heat-dismiss" type="button" aria-label="Close work heat map" onClick={onDismiss}><X size={16} /></button>
      <div className="heat-heading">
        <h2 id="work-heat-title">Work Heat Map</h2>
        <button className="heat-action" type="button" disabled={!available} onClick={() => {
          setPreviousYear(!previousYear);
          setSlot(previousYear ? 0 : 2);
        }}>{previousYear ? 'Current Year' : 'Previous Year'}</button>
        <div className="heat-legend" aria-label="Local submissions per day">
          Less <div>{[0,1,2,3,4,5].map(n => <i key={n} data-level={n} title={n === 5 ? '5 or more' : String(n)} />)}</div> More
        </div>
      </div>
      <div className="heat-content">
        <button className="heat-step" type="button" aria-label="Previous four months" disabled={!available || slot === 0} onClick={() => advance(-1)}><ArrowLeft size={16} /></button>
        <div className="heat-months" aria-busy={pending}>
          {pending ? <p role="status">Loading activity…</p> : attempts
            ? months.map(month => <HeatMonth key={month.getTime()} attempts={attempts} month={month} />)
            : <p role="status">Local activity is unavailable.</p>}
        </div>
        <button className="heat-step" type="button" aria-label="Next four months" disabled={!available || slot === 2} onClick={() => advance(1)}><ArrowRight size={16} /></button>
      </div>
      <div className="heat-pager">
        {[0,1,2].map(n => <button type="button" key={n} aria-label={'Heat map months slot ' + (n + 1)}
          disabled={!available} aria-current={n === slot ? 'true' : undefined} onClick={() => setSlot(n)} />)}
        <span className="visually-hidden" aria-live="polite">{monthLabel.format(months[0])} – {monthLabel.format(months[3])}</span>
      </div>
      <footer>
        <button className="heat-action" type="button" onClick={onDismiss}>Close</button>
        <p>Local QBank submissions per day. The darkest shade means five or more.</p>
      </footer>
    </div>
  </dialog>, document.body);
}

export function WorkHeatMap(props: Activity) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="heat-open" type="button" aria-haspopup="dialog" aria-label="Open work heat map"
      onClick={() => setOpen(true)}><ExternalLink size={20} aria-hidden="true" /></button>
    {open && <HeatDialog {...props} onDismiss={() => setOpen(false)} />}
  </>;
}
