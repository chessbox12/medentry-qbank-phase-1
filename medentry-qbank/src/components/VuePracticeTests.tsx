import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { Info } from 'lucide-react';
import { sectionNames } from './Shell';
import '../styles/vue-practice.css';

const papers = ['A', 'B', 'C', 'D'] as const;
const maxima = { VR: 44, DM: 35, QR: 36, SJT: 69 } as const;
type Paper = typeof papers[number];
// UCAT ANZ issues a fresh Pearson session from each standard timed test link.
const launchUrls: Record<Paper, string> = {
  A: 'https://www.ucat.edu.au/umbraco/surface/pearsonpracticetest/launch/ANZ_PT_A',
  B: 'https://www.ucat.edu.au/umbraco/surface/pearsonpracticetest/launch/ANZ_PT_B',
  C: 'https://www.ucat.edu.au/umbraco/surface/pearsonpracticetest/launch/ANZ_PT_C',
  D: 'https://www.ucat.edu.au/umbraco/surface/pearsonpracticetest/launch/ANZ_PT_D',
};
type Subtest = keyof typeof maxima;
type Scores = Record<Subtest, number>;
const sections = Object.keys(maxima) as Subtest[];
const key = (paper: Paper) => 'qbank-vue-results-v1-' + paper;

function validScores(value: unknown): value is Scores {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return sections.every(section => {
    const score = (value as Record<string, unknown>)[section];
    return typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= maxima[section];
  });
}

// null is an empty paper. An unreadable record must never be overwritten as empty.
function loadScores(paper: Paper): Scores | null | undefined {
  try {
    const raw = localStorage.getItem(key(paper));
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    return validScores(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function sameScores(left: ReturnType<typeof loadScores>, right: ReturnType<typeof loadScores>) {
  return left && right ? sections.every(section => left[section] === right[section]) : left === right;
}

const conflict = 'These results changed in another tab. Your draft is still here. Cancel and reopen to see the latest scores.';
const recovered = 'Saved results found. Your draft is still here. Cancel and reopen to see the saved scores.';
const unavailable = 'Unable to read saved results on this device. Check browser storage before trying again.';

function DecisionMarkHelp() {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLSpanElement>(null);
  const [placement, setPlacement] = useState<{ left: string; width: string } | null>(null);
  const show = (button: HTMLButtonElement) => {
    const dialog = button.closest('dialog');
    const caption = button.closest('.vue-score-caption');
    if (!dialog || !caption) return;
    // The scrolling dialog clips the hint before the viewport does. Express
    // its visible edges relative to the caption, which positions the hint.
    const origin = caption.getBoundingClientRect().left;
    const start = dialog.getBoundingClientRect().left + dialog.clientLeft + 8 - origin;
    const available = dialog.clientWidth - 16;
    const width = `min(var(--hint-width), ${available}px)`;
    const rect = button.getBoundingClientRect();
    const center = rect.left + rect.width / 2 - origin;
    setPlacement({
      width,
      left: `clamp(${start}px, calc(${center}px - ${width} / 2), calc(${start + available}px - ${width}))`,
    });
  };
  const open = placement !== null;
  useLayoutEffect(() => {
    const tip = tooltip.current;
    const dialog = tip?.closest('dialog');
    if (!tip || !dialog || !placement || trigger.current !== document.activeElement) return;
    // A short landscape viewport can fit the guidance but not the form above it.
    // Scroll the dialog only for focused help so a hover cannot move the target.
    const bounds = dialog.getBoundingClientRect();
    const rect = tip.getBoundingClientRect();
    if (rect.bottom > bounds.bottom) {
      dialog.scrollTop += Math.ceil(Math.min(rect.bottom - bounds.bottom + 8, rect.top - bounds.top));
    }
  }, [placement]);
  useEffect(() => {
    if (!open) return;
    const dialog = trigger.current?.closest('dialog');
    const dismiss = () => setPlacement(null);
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    dialog?.addEventListener('keydown', dismissOnEscape);
    window.addEventListener('resize', dismiss);
    return () => {
      dialog?.removeEventListener('keydown', dismissOnEscape);
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);
  return <span className="vue-mark-help" onMouseLeave={() => {
    if (trigger.current !== document.activeElement) setPlacement(null);
  }}>
    <button ref={trigger} type="button" aria-label="Decision Making score guidance"
      aria-describedby={open ? id : undefined}
      onMouseEnter={event => show(event.currentTarget)}
      onFocus={event => show(event.currentTarget)}
      onClick={event => show(event.currentTarget)}
      onBlur={() => setPlacement(null)}><Info size={14} aria-hidden="true" /></button>
    {placement && <span ref={tooltip} role="tooltip" id={id} style={placement}>
      Use the Decision Making score out of 35 shown on the official UCAT practice test review screen.
      <span>MedEntry and the live UCAT mark each Yes/No conclusion question out of two, giving a total of 47. Enter the original score out of 35 here.</span>
    </span>}
  </span>;
}

function ResultsDialog({ paper, scores, close, update }: {
  paper: Paper; scores: ReturnType<typeof loadScores>; close: () => void; update: (scores: ReturnType<typeof loadScores>) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [error, setError] = useState('');
  const [original] = useState(scores);
  const [saving, setSaving] = useState(false);
  const warning = scores === undefined ? unavailable
    : original === undefined && scores ? recovered
    : !sameScores(original ?? null, scores) ? conflict : error;
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="vue-dialog" aria-labelledby={heading} ref={ref} onCancel={close}>
    <form aria-busy={saving} onSubmit={async event => {
      event.preventDefault();
      if (saving) return;
      const fields = new FormData(event.currentTarget);
      const values = Object.fromEntries(sections.map(section => {
        const raw = fields.get(section);
        return [section, typeof raw === 'string' && raw.trim() ? Number(raw) : NaN];
      }));
      if (!validScores(values)) {
        setError('Enter a whole number in the range shown for each subtest.');
        return;
      }
      const persist = () => {
        if (!ref.current?.open) return;
        const current = loadScores(paper);
        // Only a fresh, successful read of an empty paper can authorise a
        // blank draft opened during a storage outage. Keep recovered scores.
        if (current === undefined || !sameScores(original ?? null, current)) {
          update(current);
          return;
        }
        if (scores !== current) update(current);
        localStorage.setItem(key(paper), JSON.stringify(values));
        update(values);
        close();
      };
      setSaving(true);
      try {
        // Serialise cooperating tabs, and still re-read before writing on older browsers.
        if (navigator.locks) await navigator.locks.request(key(paper), { ifAvailable: true }, lock => {
          if (!lock) return setError('Another tab is saving this paper. Please try again.');
          persist();
        });
        else persist();
      } catch {
        setError('Unable to save these results on this device. Allow browser storage and try again.');
      } finally {
        setSaving(false);
      }
    }}>
      <h2 id={heading}>Enter Results for Practice Test {paper}</h2>
      {sections.map(section => <div key={section} className="vue-score-field">
        <div className="vue-score-caption">
          <label htmlFor={heading + section}>{sectionNames[section]} (max: {maxima[section]})</label>
          {section === 'DM' && <DecisionMarkHelp />}
        </div>
        <input id={heading + section} type="number" name={section} required min={0} max={maxima[section]} step={1} readOnly={saving}
          defaultValue={original?.[section] ?? ''} onChange={() => setError('')} />
      </div>)}
      {warning && <p role="alert">{warning}</p>}
      <div className="vue-actions">
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" disabled={saving} className="vue-primary">{saving ? 'Saving…' : 'Save Results'}</button>
      </div>
    </form>
  </dialog>;
}

function PracticeTest({ paper }: { paper: Paper }) {
  const [open, setOpen] = useState(false);
  const [scores, setScores] = useState(() => loadScores(paper));
  useEffect(() => {
    const refresh = () => setScores(loadScores(paper));
    const sync = (event: StorageEvent) => {
      if (event.key === key(paper) || event.key === null) refresh();
    };
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', refresh);
    };
  }, [paper]);
  const title = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    // Saving under a Web Lock can defer the commit beyond the next frame.
    // Wait for the modal to leave the top layer before returning focus.
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    trigger.current?.focus({ preventScroll: true });
  }, [open]);
  function close() {
    restoreFocus.current = true;
    setOpen(false);
  }
  return <article tabIndex={-1} id={'vue-' + paper} className="vue-row" aria-labelledby={title}>
    <div className="vue-info">
      <span className="vue-mark" aria-hidden="true">UCAT</span>
      <div>
        <h3 id={title}>Practice Test {paper}</h3>
        {scores === undefined && <p role="status">{unavailable}</p>}
        {scores && <p role="status">Saved on this device · {sections.map(section => section + ' ' + scores[section] + '/' + maxima[section]).join(' · ')}</p>}
      </div>
    </div>
    <div className="vue-actions">
      <a className="vue-primary" href={launchUrls[paper]} target="_blank" rel="noopener noreferrer"
        title={'Open timed Practice Test ' + paper + ' on Pearson VUE in a new tab'}>Attempt</a>
      <button type="button" aria-haspopup="dialog" ref={trigger} onClick={() => {
        setScores(loadScores(paper));
        setOpen(true);
      }}>Enter Results</button>
    </div>
    {open && <ResultsDialog paper={paper} scores={scores} close={close} update={setScores} />}
  </article>;
}

export function VuePracticeTests() {
  return <section className="vue-practice" aria-label="Official VUE Practice Tests">
    <h2>Official VUE Practice Tests</h2>
    {papers.map(paper => <PracticeTest key={paper} paper={paper} />)}
  </section>;
}
