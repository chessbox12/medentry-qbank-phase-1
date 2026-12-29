import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, BookOpen, CircleHelp, Info, MessageSquareText, Video } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import '../styles/help.css';

const guidance = [
  'Choose the subtest you want to practise in this session.',
  'Choose a category within your subtest. You can practise a particular question type or select all available types.',
  'Choose how much time to allow for practice, or select an untimed session.',
  'Power Up with AI uses recent performance to tailor practice. Personalised selection is unavailable locally.',
];

const reviewSteps = [
  ['.review-controls .toggle-control', 'Use UCAT View to switch to the exam layout.', 455],
  ['.review-controls > [aria-haspopup="listbox"]', 'Use Filters to revisit incorrect or flagged questions. Clear filters to return to the full set.', 534],
  ['.review-questionbar [aria-label="Open calculator"]', 'Open the calculator here or press Alt+C. Use Alt+N and Alt+P to move to the next or previous question.', 534],
  ['.review-questionbar [aria-label="Bookmark question"]', 'Bookmark a question so you can find it again later.', 534],
  ['.review-questionbar [aria-controls="review-notes-panel"]', 'Use My Notes to save a note for this question.', 409],
  ['.review-questionbar .report-button', 'Report is for errors in a question or solution. This local version cannot send reports.', 534],
  ['.review-questionbar [aria-label="Enter fullscreen"]', 'Expand the review to fill your screen.', 509],
  ['.review-divider-track', 'Drag the divider to adjust the width of the passage and answer panels.', 534],
  ['.review-pagination', 'Choose a question number to open its review. Use Previous and Next to move through the set.', 534],
] as const;

export function HelpMenu({ dismissNavigation }: { dismissNavigation: () => void }) {
  const [open, setOpen] = useState(false);
  const [tour, setTour] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const practice = pathname.startsWith('/ucat/qbank/practice/');
  const review = pathname.startsWith('/review/');
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (!tour && restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [tour]);
  useEffect(() => {
    if (!open) return;
    const hide = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', hide);
    document.addEventListener('focusin', hide);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', hide);
      document.removeEventListener('focusin', hide);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return <div ref={root} className="help-menu">
    <button ref={trigger} type="button" aria-label="Help" aria-controls="platform-help" aria-expanded={open}
      onClick={() => { dismissNavigation(); setOpen(value => !value); }}><CircleHelp size={16} strokeWidth={1.6} /></button>
    {open && <div className="help-links" id="platform-help">
      {(practice || review) && <button type="button" onClick={() => {
        setOpen(false);
        setTour(true);
      }}><BookOpen />Page Tour</button>}
      <a href="https://masterucat.medentry.edu.au/walkthrough-videos" target="_blank" rel="noopener noreferrer"><Video />Platform Tutorials</a>
      <a href="https://medentry.edu.au/contact-us" target="_blank" rel="noopener noreferrer"><Info />Contact MedEntry</a>
      <a href="https://masterucat.medentry.edu.au/platform-updates" target="_blank" rel="noopener noreferrer"><MessageSquareText />Platform Updates</a>
    </div>}
    {tour && createPortal(<PageTour review={review} close={() => {
      restoreFocus.current = true;
      setTour(false);
    }} />, document.body)}
  </div>;
}

function PageTour({ review, close }: { review: boolean; close: () => void }) {
  const [compact, setCompact] = useState(() => window.innerWidth <= 768);
  useLayoutEffect(() => {
    if (!review) return;
    const resize = () => setCompact(innerWidth <= 768);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [review]);
  const [step, setStep] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const mask = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const last = step === (review ? reviewSteps : guidance).length - 1;
  const description = !review ? guidance[step] : compact && step === 7
    ? 'Rotate or widen the window to use the divider between the two panels.' : compact && step < 2
    ? (step === 0 ? 'Open the filter drawer to switch to UCAT View.' : 'Open the filter drawer to choose incorrect or flagged questions.')
    : reviewSteps[step][1];

  useLayoutEffect(() => {
    const dialog = modal.current!;
    const previous = document.body.style.overflow;
    const initialScroll = window.scrollY;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    next.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
      if (review) window.scrollTo({ top: initialScroll, behavior: 'instant' });
    };
  }, [review]);

  useLayoutEffect(() => {
    if (review) {
      const popup = card.current!;
      const highlight = mask.current!;
      const selector = compact && step < 2 ? '.review-filter-launcher' : reviewSteps[step][0];
      const target = document.querySelector<HTMLElement>('.review-screen ' + selector);
      const position = () => {
        const header = document.querySelector('.review-topbar')?.getBoundingClientRect().bottom ?? 0;
        let bounds = target?.getBoundingClientRect();
        // Landscape Review can be taller than the viewport. Move the
        // document without scrolling the answer or number rail inside it.
        if (target && bounds?.height && getComputedStyle(target).position !== 'fixed') {
          const margin = 4;
          const offset = bounds.top < header + margin ? bounds.top - header - margin
            : Math.max(0, bounds.bottom + margin - innerHeight);
          if (Math.abs(offset) >= 1 && bounds.height + 2 * margin <= innerHeight - header) {
            window.scrollBy({ top: offset, behavior: 'instant' });
            bounds = target.getBoundingClientRect();
          }
        }
        if (!bounds?.width || !bounds.height || bounds.top >= innerHeight || bounds.bottom <= header) {
          highlight.hidden = true;
          popup.style.top = Math.max(10, (innerHeight - popup.offsetHeight) / 2) + 'px';
          popup.style.left = Math.max(10, (innerWidth - popup.offsetWidth) / 2) + 'px';
          return;
        }
        highlight.hidden = false;
        const left = Math.max(0, bounds.left - 4);
        const top = Math.max(header, bounds.top - 4);
        const right = Math.min(innerWidth, bounds.right + 4);
        const bottom = Math.min(innerHeight, bounds.bottom + 4);
        Object.assign(highlight.style, { left: left + 'px', top: top + 'px', width: right - left + 'px', height: bottom - top + 'px' });
        const side = step === 7 && left > popup.offsetWidth + 30;
        const below = innerHeight - bottom;
        const down = below >= popup.scrollHeight + 30 || below >= top;
        const room = side ? innerHeight - 20 : (down ? below : top) - 30;
        popup.style.maxHeight = Math.max(80, room) + 'px';
        const x = side ? left - popup.offsetWidth - 20
          : left + popup.offsetWidth + 10 < innerWidth ? left - 10 : right - popup.offsetWidth + 10;
        const y = side ? top - 10 : down ? bottom + 20 : top - popup.offsetHeight - 20;
        popup.style.left = Math.max(10, Math.min(x, innerWidth - popup.offsetWidth - 10)) + 'px';
        popup.style.top = Math.max(10, Math.min(y, innerHeight - popup.offsetHeight - 10)) + 'px';
      };
      popup.scrollTop = 0;
      position();
      const observer = new ResizeObserver(position);
      if (target) observer.observe(target);
      observer.observe(popup);
      const reposition = () => {
        highlight.style.transition = popup.style.transition = 'none';
        position();
        popup.getBoundingClientRect();
        highlight.style.removeProperty('transition');
        popup.style.removeProperty('transition');
      };
      window.addEventListener('resize', reposition);
      window.addEventListener('scroll', position, true);
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', reposition);
        window.removeEventListener('scroll', position, true);
      };
    }
    const rail = document.querySelector<HTMLElement>('.practice-page .setup-rail');
    const target = rail?.querySelectorAll<HTMLElement>('.setup-step, .switch-row')[step];
    const popup = card.current!;
    const highlight = mask.current!;
    if (!rail || !target) return;
    const position = () => {
      const bounds = target.getBoundingClientRect();
      const phone = window.innerWidth <= 768;
      const padding = step === 3 ? Math.max(0, (bounds.height - 32) / 2) : 0;
      const x = Math.max(0, bounds.x - 4);
      const y = Math.max(phone ? 56 : 0, bounds.y + padding - (step === 3 ? 0 : 4));
      const width = Math.min(innerWidth - x, bounds.width + (phone ? 9 : step === 3 ? 8 : 7));
      const height = bounds.height - padding * 2 + 8;
      Object.assign(highlight.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
      const gap = phone ? 16 : 14;
      const below = y + height + gap;
      const roomBelow = innerHeight - below - 10;
      const roomAbove = y - gap - 10;
      const preferBelow = popup.scrollHeight <= roomBelow || roomBelow >= roomAbove;
      const room = preferBelow ? roomBelow : roomAbove;
      popup.style.maxHeight = Math.max(1, room) + 'px';
      const top = preferBelow ? below : y - popup.offsetHeight - gap;
      popup.style.left = Math.max(10, Math.min(x - 6, innerWidth - popup.offsetWidth - 10)) + 'px';
      popup.style.top = Math.max(10, Math.min(top, innerHeight - popup.offsetHeight - 10)) + 'px';
      highlight.hidden = bounds.width === 0 || (!phone && bounds.bottom < 56);
    };
    popup.scrollTop = 0;
    const bounds = target.getBoundingClientRect();
    if (bounds.top < 56 || bounds.bottom > innerHeight) target.scrollIntoView({ block: 'center', behavior: 'instant' });
    position();
    // During a viewport change the hit targets must follow the new layout
    // immediately. Keep motion for transitions between tour steps.
    const resize = () => {
      const moving = [popup, highlight];
      for (const node of moving) node.style.transition = 'none';
      position();
      for (const node of moving) {
        node.getBoundingClientRect();
        node.style.removeProperty('transition');
      }
    };
    const observer = new ResizeObserver(position);
    observer.observe(target);
    observer.observe(popup);
    window.addEventListener('resize', resize);
    window.addEventListener('scroll', position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', position, true);
    };
  }, [step, compact, review]);

  return <dialog ref={modal} className="practice-tour" aria-label="Page Tour" aria-describedby="tour-description"
    onCancel={event => { event.preventDefault(); close(); }}>
    <div ref={mask} className="tour-window" aria-hidden="true" />
    <div ref={card} className={'tour-card' + (!review && step === 0 ? ' first' : '')}
      style={review ? { width: reviewSteps[step][2] } : undefined}>
      <p id="tour-description" aria-live="polite">{description}</p>
      <div className="tour-actions">
        <button ref={next} className="button primary" type="button"
          onClick={() => last ? close() : setStep(value => Math.min(
            review ? reviewSteps.length - 1 : guidance.length - 1, value + (compact && review && value === 6 ? 2 : 1),
          ))}>
          {last ? 'GOT IT' : 'NEXT'}{!last && <ArrowRight size={14} aria-hidden="true" />}
        </button>
        {(!review || !last) && <button type="button" className="tour-skip" onClick={close}>I’ll explore on my own</button>}
      </div>
    </div>
  </dialog>;
}
