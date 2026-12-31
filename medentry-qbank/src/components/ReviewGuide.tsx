import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { reviewReply } from '../reviewGuide';
import type { ResponseValue, ReviewQuestion } from '../types';
import { QuestionText } from './QuestionText';

type Turn = { message: string; reply: ReturnType<typeof reviewReply> };

export function ReviewGuide({ question, response, unavailable, onClose }: {
  question: ReviewQuestion; response?: ResponseValue; unavailable: boolean; onClose: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  useLayoutEffect(() => {
    const previous = document.activeElement;
    const modal = dialog.current!;
    modal.showModal();
    return () => {
      modal.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    // Start at the beginning of long explanations, including five-row DM.
    const list = log.current;
    if (list?.lastElementChild) list.scrollTop = (list.lastElementChild as HTMLElement).offsetTop;
  }, [turns]);
  const ask = (value: string) => {
    const message = value.trim();
    if (!message) return;
    const reply = reviewReply(question, response, unavailable, message, turns.at(-1)?.message);
    setTurns([...turns, { message, reply }]);
    setDraft('');
    input.current?.focus({ preventScroll: true });
  };
  return <dialog className="modal review-guide" ref={dialog} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <h2 id={title}>Chat with Mai</h2>
      <button type="button" className="button outline" onClick={onClose}>CLOSE</button>
    </header>
    <p>Mai is not connected. This local guide uses your saved solution. Messages clear on close.</p>
    <div ref={log} role="log" aria-label="Question help" tabIndex={0}>
      <div><strong>{question.category}</strong><p><QuestionText text={question.prompt} /></p></div>
      {turns.map(({ message, reply }, i) => <div key={i}>
        <strong dir="auto">{message}</strong>
        <p><QuestionText text={reply.text} /></p>
        {reply.links.map(link => <Link key={link.to} to={link.to}>{link.label}</Link>)}
      </div>)}
    </div>
    <div className="review-guide-suggestions">
      <button type="button" onClick={() => ask('Explain my answer')}>Explain my answer</button>
      <button type="button" onClick={() => ask('What should I practise?')}>What should I practise?</button>
      {question.statements?.map((s, i) =>
        <button key={s.id} type="button" onClick={() => ask('Statement ' + (i + 1))}>Statement {i + 1}</button>)}
    </div>
    <form onSubmit={event => { event.preventDefault(); ask(draft); }}>
      <input aria-label="Message" autoComplete="off" placeholder="Ask a question"
        value={draft} maxLength={2000} onChange={event => setDraft(event.target.value)} />
      <button type="submit" className="button primary" disabled={!draft.trim()}>SEND</button>
    </form>
  </dialog>;
}
