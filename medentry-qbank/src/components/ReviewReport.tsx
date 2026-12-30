import { useId, useLayoutEffect, useRef, useState } from 'react';
import '../styles/review-report.css';

// Reports stay in this dialog. Clipboard output only includes what the learner
// has chosen and typed, never a question, answer key, account or attempt ID.
export function ReviewReport({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const subject = useRef<HTMLSelectElement>(null);
  const message = useRef<HTMLTextAreaElement>(null);
  const notice = useId();
  const [feedback, setFeedback] = useState('');
  const [copying, setCopying] = useState(false);

  useLayoutEffect(() => {
    const panel = dialog.current!;
    const from = document.activeElement;
    panel.showModal();
    close.current?.focus({ preventScroll: true });
    return () => {
      panel.close();
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
    };
  }, []);

  async function copy() {
    const field = message.current;
    const category = subject.current?.value;
    if (!field || !category || copying) return;
    if (!field.value.trim()) {
      setFeedback('Enter a message before copying.');
      field.focus();
      return;
    }
    setCopying(true);
    try {
      await navigator.clipboard.writeText(category + '\n' + field.value.trim());
      setFeedback('Report copied to clipboard.');
    } catch {
      setFeedback('Clipboard unavailable. Select and copy the message manually.');
      field.focus();
      field.select();
    } finally {
      setCopying(false);
    }
  }

  return <dialog ref={dialog} className="review-report" aria-label="Report a question" aria-describedby={notice}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const first = copying ? message.current : subject.current;
      if (event.target === close.current && !event.shiftKey) {
        event.preventDefault();
        first?.focus();
      } else if (event.target === first && event.shiftKey) {
        event.preventDefault();
        close.current?.focus();
      }
    }}>
    <h3>Report Error</h3>
    <p id={notice}>Copy only. No report has been sent.</p>
    <form onChange={() => setFeedback('')} onSubmit={event => { event.preventDefault(); void copy(); }}>
      <label>Subject
        <select ref={subject} required defaultValue="" disabled={copying}>
          <option value="" disabled>Please select option</option>
          <option>Question or solution error</option>
          <option>Technical or display problem</option>
        </select>
      </label>
      <label>Message <span aria-hidden="true">*</span>
        <textarea ref={message} required readOnly={copying} />
      </label>
      <div className="report-actions">
        <button className="button primary" type="submit" disabled={copying}>COPY</button>
        <button className="report-dismiss" type="button" aria-label="Dismiss report" onClick={onClose}>×</button>
        <button className="button outline" ref={close} type="button" onClick={onClose}>CLOSE</button>
      </div>
      {feedback && <p role="status">{feedback}</p>}
    </form>
  </dialog>;
}
