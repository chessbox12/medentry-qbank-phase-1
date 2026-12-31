import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react';
import { Shell, SectionIcon, sectionNames } from '../components/Shell';
import { QuestionTable } from '../components/QuestionTable';
import { QuestionText } from '../components/QuestionText';
import type { savedReviewReader } from '../../scripts/question-import/saved-review';
import '../styles/saved-review.css';

type ReviewPage = ReturnType<ReturnType<typeof savedReviewReader>>;
type Section = ReviewPage['section'];
type Filter = 'all' | 'cards' | 'visuals';
const count = (value: number) => value.toLocaleString('en-AU');

function ConfirmReview({ review, endpoint, row }: { review: NonNullable<ReviewPage['review']>; endpoint: string; row: NonNullable<ReviewPage['row']> }) {
  const [roles, setRoles] = useState<string[]>(() => review.media.map(() => ''));
  const [loaded, setLoaded] = useState<boolean[]>(() => review.media.map(() => false));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  if (review.changed) return <p role="alert">The earlier approval is for a different revision. Reconcile the reviewed manifest before importing.</p>;
  if (state === 'saved' || review.recorded) return <p role="status">Review recorded. Import checks still apply.</p>;
  const ready = roles.every(Boolean) && loaded.every(Boolean) && (!row.questionVisual || roles.includes('question'))
    && (!row.explanationVisual || roles.includes('explanation'));
  const missing = (row.questionVisual && !review.media.some(m => m.allowed.includes('question')))
    || (row.explanationVisual && !review.media.some(m => m.allowed.includes('explanation')));
  return <form className="approval" onSubmit={async event => {
    event.preventDefault();
    if (!ready || state !== 'idle') return;
    setState('saving');
    try {
      const result = await fetch(endpoint, { method: 'POST', mode: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-Saved-Review': '1' },
        body: JSON.stringify({ confirmed: true, ticket: review.ticket, roles }) });
      if (!result.ok || (await result.json()).recorded !== true) throw Error();
      setState('saved');
    } catch { setState('error'); }
  }}>
    <h3>Check this question</h3>
    {review.media.map((image, i) => <div key={i}>
      <img alt={'Private evidence ' + (i + 1)} src={image.url}
        onLoad={() => setLoaded(old => old.map((v, j) => i === j || v))} />
      <label>Image {i + 1} <select required value={roles[i]} disabled={state !== 'idle'}
        onChange={e => setRoles(roles.map((v, j) => i === j ? e.target.value : v))}>
        <option value="">Select placement</option>
        {image.allowed.map(role => <option key={role} value={role}>{role === 'source-capture' ? 'Evidence only' : role === 'question' ? 'Question diagram' : 'Explanation diagram'}</option>)}
      </select></label>
    </div>)}
    {missing ? <p className="saved-warning">An isolated diagram is missing. This record cannot enter Practice.</p> : <>
      <label><input required type="checkbox" disabled={!ready || state !== 'idle'}/> I checked the passage, prompt, options, answer, explanation and any diagrams against the source.</label>
      <button disabled={!ready || state !== 'idle'}>Approve this question</button>
    </>}
    {state === 'error' && <p role="alert">Could not confirm this review. Reload and verify the record before retrying.</p>}
  </form>;
}

export function SavedCandidate({ row, review, endpoint }: { row: NonNullable<ReviewPage['row']>; review?: ReviewPage['review']; endpoint?: string }) {
  const [revealed, setRevealed] = useState(false);
  const table = row.table;
  const hasContext = row.stimulus || table || row.questionVisual || row.statements.length > 0;
  return (
    <div className={hasContext ? 'saved-columns' : 'saved-single'}>
      {hasContext && <article>
        {row.stimulus && <QuestionText block text={row.stimulus} />}
        {row.statements.length > 0 && <QuestionText block text={row.prompt} />}
        {table && <div className="saved-table"><QuestionTable table={table} /></div>}
        {row.questionVisual && <p className="saved-warning">Question diagram withheld pending placement review.</p>}
      </article>}
      <article>
        {!row.statements.length && <p className="saved-prompt"><QuestionText text={row.prompt} /></p>}
        {row.choices.map(([id, label], i) => <div key={id} className="saved-choice">
          <strong>{id === label ? String.fromCharCode(65 + i) : id}</strong><span><QuestionText text={label} /></span>
        </div>)}
        {row.statements.map((card, i) => <div className="saved-card" key={i}>
          <span><strong>{i + 1}. </strong><QuestionText text={card.text} /></span>
          {revealed && <div className="saved-key"><strong><QuestionText text={card.answer} /></strong>
            {card.explanation && <QuestionText block text={card.explanation} />}
          </div>}
        </div>)}
        <button type="button" className="saved-reveal" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
          {revealed ? 'Hide' : 'Show'} captured answers and explanations
        </button>
        {revealed && <div className="saved-key">
          {row.answer && <p><strong>Captured answer</strong> <QuestionText text={row.answer} /></p>}
          <strong>Review explanation</strong>
          <QuestionText block text={row.explanation || 'No supported source explanation available.'} />
          {row.explanationVisual && <p className="saved-warning">Explanation diagram withheld pending placement review.</p>}
        </div>}
        {revealed && review && endpoint && <ConfirmReview review={review} endpoint={endpoint} row={row} />}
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
        {page.passage && <div className="saved-tools" role="group" aria-label="Passage navigation">
          <strong>Passage {page.passage.number} of {page.passages} · {page.passage.category}</strong>
          <div className="passage-steps">
            <button aria-label="Previous passage" disabled={page.passage.number === 1}
              onClick={() => select(section, filter, page.position - page.passage!.question - 3)}><ChevronLeft size={18}/></button>
            {[1, 2, 3, 4].map(n => <button key={n} aria-label={'Question ' + n + ' of this passage'}
              aria-current={page.passage!.question === n ? 'step' : undefined}
              onClick={() => select(section, filter, page.position - page.passage!.question + n)}>{n}</button>)}
            <button aria-label="Next passage" disabled={page.passage.number === page.passages}
              onClick={() => select(section, filter, page.position - page.passage!.question + 5)}><ChevronRight size={18}/></button>
          </div>
        </div>}
        {page.row ? <SavedCandidate key={section + filter + page.position} row={page.row} review={page.review}
          endpoint={'/__saved-review/' + section + '/' + filter + '/' + page.position}/> : <p>No matching saved questions.</p>}
      </>}
  </div></Shell>;
}
