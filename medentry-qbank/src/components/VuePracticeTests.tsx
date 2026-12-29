import { useEffect, useId, useRef, useState } from 'react';
import { sectionNames } from './Shell';
import '../styles/vue-practice.css';

const papers = ['A', 'B', 'C', 'D'] as const;
const maxima = { VR: 44, DM: 35, QR: 36, SJT: 69 } as const;
type Paper = typeof papers[number];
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

function loadScores(paper: Paper) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key(paper)) ?? 'null');
    return validScores(value) ? value : null;
  } catch {
    return null;
  }
}

function ResultsDialog({ paper, scores, close, saved }: {
  paper: Paper; scores: Scores | null; close: () => void; saved: (scores: Scores) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [error, setError] = useState('');
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="vue-dialog" aria-labelledby={heading} ref={ref} onCancel={close}>
    <form onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const values = Object.fromEntries(sections.map(section => {
        const raw = fields.get(section);
        return [section, typeof raw === 'string' && raw.trim() ? Number(raw) : NaN];
      }));
      if (!validScores(values)) {
        setError('Enter a whole number in the range shown for each subtest.');
        return;
      }
      try {
        localStorage.setItem(key(paper), JSON.stringify(values));
      } catch {
        setError('Unable to save these results on this device. Allow browser storage and try again.');
        return;
      }
      saved(values);
    }}>
      <h2 id={heading}>Enter Results for Practice Test {paper}</h2>
      {sections.map(section => <label key={section}>{sectionNames[section]} (max: {maxima[section]})
        <input type="number" name={section} required min={0} max={maxima[section]} step={1}
          defaultValue={scores?.[section] ?? ''} onChange={() => setError('')} />
      </label>)}
      {error && <p role="alert">{error}</p>}
      <div className="vue-actions">
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="vue-primary">Save Results</button>
      </div>
    </form>
  </dialog>;
}

function PracticeTest({ paper }: { paper: Paper }) {
  const [open, setOpen] = useState(false);
  const [scores, setScores] = useState(() => loadScores(paper));
  const title = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  return <article className="vue-row" aria-labelledby={title}>
    <div className="vue-info">
      <span className="vue-mark" aria-hidden="true">UCAT</span>
      <div>
        <h3 id={title}>Practice Test {paper}</h3>
        {scores && <p role="status">Saved on this device · {sections.map(section => section + ' ' + scores[section] + '/' + maxima[section]).join(' · ')}</p>}
      </div>
    </div>
    <div className="vue-actions">
      <a className="vue-primary" href={'https://www.ucat.edu.au/umbraco/surface/pearsonpracticetest/launch/PT_' + paper}
        target="_blank" rel="noopener noreferrer">Attempt</a>
      <button type="button" aria-haspopup="dialog" ref={trigger} onClick={() => {
        setScores(loadScores(paper));
        setOpen(true);
      }}>Enter Results</button>
    </div>
    {open && <ResultsDialog paper={paper} scores={scores} close={close}
      saved={values => { setScores(values); close(); }} />}
  </article>;
}

export function VuePracticeTests() {
  return <section className="vue-practice" aria-label="Official VUE Practice Tests">
    <h2>Official VUE Practice Tests</h2>
    {papers.map(paper => <PracticeTest key={paper} paper={paper} />)}
  </section>;
}
