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

export function HelpMenu({ dismissNavigation }: { dismissNavigation: () => void }) {
  const [open, setOpen] = useState(false);
  const [tour, setTour] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const practice = pathname.startsWith('/ucat/qbank/practice/');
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
      {practice && <button type="button" onClick={() => {
        setOpen(false);
        setTour(true);
      }}><BookOpen />Page Tour</button>}
      <a href="https://masterucat.medentry.edu.au/walkthrough-videos" target="_blank" rel="noopener noreferrer"><Video />Platform Tutorials</a>
      <a href="https://medentry.edu.au/contact-us" target="_blank" rel="noopener noreferrer"><Info />Contact MedEntry</a>
      <a href="https://masterucat.medentry.edu.au/platform-updates" target="_blank" rel="noopener noreferrer"><MessageSquareText />Platform Updates</a>
    </div>}
    {tour && createPortal(<PracticeTour close={() => {
      restoreFocus.current = true;
      setTour(false);
    }} />, document.body)}
  </div>;
}

function PracticeTour({ close }: { close: () => void }) {
  const [step, setStep] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const mask = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const last = step === guidance.length - 1;

  useLayoutEffect(() => {
    const dialog = modal.current!;
    const previous = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    next.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);

  useLayoutEffect(() => {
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
  }, [step]);

  return <dialog ref={modal} className="practice-tour" aria-label="Page Tour" aria-describedby="tour-description"
    onCancel={event => { event.preventDefault(); close(); }}>
    <div ref={mask} className="tour-window" aria-hidden="true" />
    <div ref={card} className={'tour-card' + (step === 0 ? ' first' : '')}>
      <p id="tour-description" aria-live="polite">{guidance[step]}</p>
      <div className="tour-actions">
        <button ref={next} className="button primary" type="button"
          onClick={() => last ? close() : setStep(value => value + 1)}>
          {last ? 'GOT IT' : 'NEXT'}{!last && <ArrowRight size={14} aria-hidden="true" />}
        </button>
        <button type="button" className="tour-skip" onClick={close}>I’ll explore on my own</button>
      </div>
    </div>
  </dialog>;
}
