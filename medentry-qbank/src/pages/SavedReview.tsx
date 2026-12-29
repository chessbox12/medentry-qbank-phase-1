import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import type { savedReviewReader } from '../../scripts/question-import/saved-review';
import '../styles/saved-review.css';

type ReviewPage = ReturnType<ReturnType<typeof savedReviewReader>>;
type Section = ReviewPage['section'];
type Filter = 'all' | 'cards' | 'visuals';
const count = (value: number) => value.toLocaleString('en-AU');

export function SavedCandidate({ row }: { row: NonNullable<ReviewPage['row']> }) {
  const [revealed, setRevealed] = useState(false);
  const table = row.table;
  const hasContext = row.stimulus || table || row.questionVisual || row.statements.length > 0;
  return (
    <div className={hasContext ? 'saved-columns' : 'saved-single'}>
      {hasContext && <article>
        {row.stimulus && <p>{row.stimulus}</p>}
        {row.statements.length > 0 && <p>{row.prompt}</p>}
        {table && <div className="saved-table"><table>
          <caption>{table.caption}</caption>
          <thead><tr>{table.columns.map((column, i) => <th key={i}>{column}</th>)}</tr></thead>
          <tbody>{table.rows.map((cells, i) => <tr key={i}>{cells.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
        </table></div>}
        {row.questionVisual && <p className="saved-warning">Question diagram withheld pending placement review.</p>}
      </article>}
      <article>
        {!row.statements.length && <p className="saved-prompt">{row.prompt}</p>}
        {row.choices.map(([id, label]) => <div key={id} className="saved-choice"><strong>{id}</strong><span>{label}</span></div>)}
        {row.statements.map((card, i) => <div className="saved-card" key={i}>
          <span><strong>{i + 1}. </strong>{card.text}</span>
          {revealed && <div className="saved-key"><strong>{card.answer}</strong>
            {card.explanation && <p>{card.explanation}</p>}
          </div>}
        </div>)}
        <button type="button" className="saved-reveal" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
          {revealed ? 'Hide' : 'Show'} captured answers and explanations
        </button>
        {revealed && <div className="saved-key">
          {row.answer && <p><strong>Captured answer</strong> {row.answer}</p>}
          <strong>Review explanation</strong>
          <p>{row.explanation || 'No supported source explanation available.'}</p>
          {row.explanationVisual && <p className="saved-warning">Explanation diagram withheld pending placement review.</p>}
        </div>}
      </article>
    </div>
  );
}

export default function SavedReview() {
  const [section, setSection] = useState<Section>('QR');
  const [filter, setFilter] = useState<Filter>('all');
  const [position, setPosition] = useState(1);
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);

  function select(next: Section, view: Filter = 'all', number = 1) {
    setPage(null);
    setFailed(false);
    setSection(next);
    setFilter(view);
    setPosition(number);
    setRefresh(value => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch('/__saved-review/' + section + '/' + filter + '/' + position, {
      headers: { 'X-Saved-Review': '1' }, cache: 'no-store', signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw Error('Review unavailable');
      const result: ReviewPage = await response.json();
      if (result.section !== section) throw Error('Section changed');
      if (!controller.signal.aborted) setPage(result);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [section, filter, position, refresh]);

  return <Shell><div className="page-card saved-review">
    <header>
      <div><h1>Saved questions</h1><span><LockKeyhole size={14} /> Private review only · Answers and media await validation</span></div>
      <a href="/ucat/qbank/practice/subtest">Back to Practice</a>
    </header>
    <nav aria-label="Saved sections">
      {(['QR', 'VR', 'DM'] as const).map(id => <button type="button" key={id} aria-pressed={section === id}
        onClick={() => select(id)}><SectionIcon section={id} size={18} /> {sectionNames[id]}</button>)}
    </nav>
    {failed ? <div role="alert" className="saved-warning">This section has no consistent local checkpoint yet.{' '}
      <button onClick={() => select(section, filter, position)}>Retry</button></div>
      : !page ? <p role="status">Checking saved questions…</p> : <>
        <div className="saved-stats">
          <strong>{count(page.candidates)} of {count(page.saved)} saved questions available for review</strong>
          {page.section === 'VR' && <span>{count(page.passages)} complete passages</span>}
          <span>{count(page.placements)} unverified diagram placements in this review queue</span>
        </div>
        <div className="saved-tools">
          <select aria-label="Filter questions" value={filter} onChange={event => select(section, event.target.value as Filter)}>
            <option value="all">All candidates ({count(page.candidates)})</option>
            {section === 'DM' && <option value="cards">Five statements ({count(page.cards)})</option>}
            <option value="visuals">Needs diagram review ({count(page.visualRows)})</option>
          </select>
          {page.row && <form onSubmit={event => {
            event.preventDefault();
            select(section, filter, Number(new FormData(event.currentTarget).get('position')));
          }}>
            <button type="button" aria-label="Previous question" disabled={page.position <= 1}
              onClick={() => select(section, filter, page.position - 1)}><ChevronLeft size={18}/></button>
            <input type="number" required min={1} max={page.total} name="position" aria-label="Question number" defaultValue={page.position} />
            <span>of {count(page.total)}</span><button type="submit">Go</button>
            <button type="button" aria-label="Next question" disabled={page.position >= page.total}
              onClick={() => select(section, filter, page.position + 1)}><ChevronRight size={18}/></button>
          </form>}
        </div>
        {page.row ? <SavedCandidate key={section + filter + page.position} row={page.row}/> : <p>No matching saved questions.</p>}
      </>}
  </div></Shell>;
}
