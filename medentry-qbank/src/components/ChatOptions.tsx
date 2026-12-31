import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EllipsisVertical, Flag, Trash2, X } from 'lucide-react';
import { reportDocument, reportImage } from '../chatReport';
import '../styles/review-report.css';

function ChatReport({ close }: { close: () => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const browse = useRef<HTMLInputElement>(null);
  const selection = useRef<AbortController | null>(null);
  const [message, type] = useState('');
  const [image, setImage] = useState<string>();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const dialog = panel.current!;
    dialog.showModal();
    return () => { dialog.close(); selection.current?.abort(); };
  }, []);
  async function attach(file?: File) {
    selection.current?.abort();
    const current = new AbortController();
    selection.current = current;
    setImage(undefined);
    setError('');
    setReading(Boolean(file));
    if (!file) return;
    try {
      const data = await reportImage(file);
      if (!current.signal.aborted) setImage(data);
    } catch {
      if (!current.signal.aborted) setError('Choose a valid JPG or PNG image up to 2.5 MB.');
    } finally {
      if (!current.signal.aborted) setReading(false);
    }
  }
  function download() {
    if (!message.trim() || reading || error) return;
    const file = new Blob([reportDocument(message, image)], { type: 'text/html;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'chat-report.html';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  return createPortal(<dialog className="review-report chat-report" ref={panel} aria-labelledby="chat-issue"
    onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === panel.current) close(); }}>
    <h3 id="chat-issue">Report a problem</h3>
    <p>Download a private copy with your message and optional image. Nothing is sent or added from the conversation.</p>
    <form onSubmit={e => { e.preventDefault(); download(); }}>
      <label>Message <span aria-hidden="true">*</span>
        <textarea placeholder="Describe the issue" required value={message} onChange={e => type(e.target.value)} />
      </label>
      <p>Attachment (optional)</p>
      <div className="chat-drop" onDragOver={e => e.preventDefault()} onDrop={e => {
        e.preventDefault();
        if (e.dataTransfer.files.length === 1) void attach(e.dataTransfer.files[0]);
        else { void attach(); setError('Choose one file.'); }
      }}>
        <input ref={browse} hidden type="file" aria-label="Attachment" accept="image/jpeg,image/png"
          onChange={e => { if (e.target.files?.length) void attach(e.target.files[0]); e.target.value = ''; }} />
        {image && <img src={image} alt="Attachment preview" />}
        <p>Drag and drop a JPG or PNG here. Maximum 2.5 MB.</p>
        <button type="button" className="button outline" onClick={() => browse.current?.click()}>Browse</button>
        {(reading || image || error) && <button type="button" className="text-button" onClick={() => void attach()}>Remove attachment</button>}
        {reading && <p role="status">Checking image…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="report-actions">
        <button type="submit" className="button primary" disabled={!message.trim() || reading || !!error}>Download report</button>
        <button type="button" className="report-dismiss" aria-label="Dismiss report" onClick={close}><X size={18} /></button>
        <button type="button" className="button outline" onClick={close}>Close</button>
      </div>
    </form>
  </dialog>, document.body);
}

export function ChatOptions({ clear, canClear }: { clear: () => void; canClear: boolean }) {
  const [menu, show] = useState(false);
  const [report, openReport] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    first.current?.focus({ preventScroll: true });
    function dismiss(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) show(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [menu]);
  return <div ref={root} className="chat-options" onKeyDown={event => {
    if (!menu) return;
    if (event.key === 'Escape') { event.preventDefault(); show(false); trigger.current?.focus(); return; }
    if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const items = root.current!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:enabled');
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
      (Array.from(items).indexOf(event.target as HTMLButtonElement) + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[index]?.focus();
  }}>
    <button ref={trigger} type="button" aria-label="Chat options" aria-haspopup="menu"
      aria-expanded={menu} onClick={() => show(!menu)}><EllipsisVertical size={17} /></button>
    {menu && <div role="menu" aria-label="Chat options">
      <button ref={first} type="button" role="menuitem" onClick={() => {
        show(false); trigger.current?.focus(); openReport(true);
      }}><Flag size={16} />Report Problem</button>
      <button type="button" role="menuitem" disabled={!canClear} onClick={() => {
        show(false); clear();
      }}><Trash2 size={16} />Clear the chat</button>
    </div>}
    {report && <ChatReport close={() => { openReport(false); trigger.current?.focus(); }} />}
  </div>;
}
