import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChevronDown, Compass, LogOut, Moon, Settings, ShoppingBag, Sun, User } from 'lucide-react';
import { useAppState } from '../context';
import { restoreTheme, themeKey } from '../theme';
import { calendarResources, parsePlan, planKey } from '../calendarResources';
import { studyTime, watchStudyMinute } from '../studyTime';
import { useProfile } from '../profile';

const accountLinks = [
  [ShoppingBag, 'Shop', '/profile/my-purchases'],
  [User, 'My Account', '/profile/personal-info'],
  [Compass, 'Orientation', '/orientation'],
  [Settings, 'Settings', '/profile/settings'],
] as const;
const readKey = 'medentry.ui.seen-results';
type Panel = 'account' | 'notifications';
function readIds(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(readKey) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(0, 200) : [];
  } catch { return []; }
}

export function HeaderMenus({ dismissNavigation }: { dismissNavigation: () => void }) {
  const { data, loading, error } = useAppState({ optional: true }) ?? {};
  const profile = useProfile();
  const [panel, setPanel] = useState<Panel>();
  const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark');
  const [seen, setSeen] = useState(readIds);
  const [warning, setWarning] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const account = useRef<HTMLButtonElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const notices = (data?.attempts ?? []).filter(a => a.status === 'submitted' && a.id && a.label)
    .sort((a, b) => (Date.parse(b.submittedAt ?? b.createdAt) || 0) - (Date.parse(a.submittedAt ?? a.createdAt) || 0))
    .slice(0, 10);
  const [nextSession, setNextSession] = useState('');
  const unread = profile.notifications && notices.some(a => !seen.includes(a.id));

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (!event.key || event.key === themeKey) {
        restoreTheme();
        setDark(document.documentElement.dataset.theme === 'dark');
      }
      if (!event.key || event.key === readKey) setSeen(readIds());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  useLayoutEffect(() => {
    if (!panel) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setPanel(undefined);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setPanel(undefined);
      (panel === 'account' ? account : bell).current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [panel]);

  useEffect(() => {
    if (panel !== 'notifications' || !profile.reminders) return;
    const refresh = () => {
      try {
        const { date, time } = studyTime(profile.timezone, Date.now());
        const cutoff = date + ' ' + time;
        const plan = parsePlan(localStorage.getItem(planKey)) ?? [];
        const resources = new Map(calendarResources(data ?? null).map(r => [r.id, r]));
        const item = plan.find(s => s.date + ' ' + s.time >= cutoff && resources.has(s.resource));
        const resource = item && resources.get(item.resource);
        setNextSession(item && resource ? resource.title + ' · ' + item.date + ' ' + item.time : '');
      } catch { setNextSession(''); }
    };
    const sync = (event: StorageEvent) => { if (event.key === planKey || !event.key) refresh(); };
    const stop = watchStudyMinute(refresh);
    window.addEventListener('storage', sync);
    return () => { stop(); window.removeEventListener('storage', sync); };
  }, [panel, profile.reminders, profile.timezone, data]);

  function toggle(which: Panel) {
    dismissNavigation();
    setWarning('');
    setPanel(panel === which ? undefined : which);
  }
  function chooseTheme(value: 'light' | 'dark') {
    setDark(value === 'dark');
    document.documentElement.dataset.theme = value;
    setWarning('');
    try { localStorage.setItem(themeKey, value); }
    catch { setWarning('This theme will only apply in this tab.'); }
  }
  function mark(ids: string[]) {
    const next = [...new Set([...ids, ...readIds(), ...seen])].slice(0, 200);
    setSeen(next);
    setWarning('');
    try { localStorage.setItem(readKey, JSON.stringify(next)); }
    catch { setWarning('Read status could not be saved.'); }
  }

  return <div ref={root} className="header-menus" onKeyDown={event => {
    if (!panel) return;
    event.stopPropagation();
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const items = root.current!.querySelectorAll<HTMLElement>('.header-panel :is(a,button:enabled)');
    if (!items.length) return;
    event.preventDefault();
    const current = [...items].indexOf(document.activeElement as HTMLElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : event.key === 'ArrowDown' ? (current + 1) % items.length
        : current <= 0 ? items.length - 1 : current - 1;
    items[index].focus();
  }}>
    <button type="button" ref={bell} className="header-bell" aria-label="Notifications" title="Notifications"
      aria-expanded={panel === 'notifications'} aria-controls={panel === 'notifications' ? 'header-notices' : undefined}
      onClick={() => toggle('notifications')}>
      <Bell size={16} className="red-icon" />{unread && <i aria-label="Unread results" />}
    </button>
    {panel === 'notifications' && <section id="header-notices" className="header-panel header-notices" aria-label="Notifications">
      <div><button type="button" disabled={!unread} onClick={() => mark(notices.map(a => a.id))}>Mark all as read</button></div>
      {error && <p role="alert">Recent results couldn’t be refreshed.</p>}
      {profile.reminders && nextSession && <Link to="/ucat/calendar" onClick={()=>setPanel(undefined)}>
        <strong>Upcoming study session</strong><span>{nextSession}</span></Link>}
      {notices.length ? notices.map(a => <Link key={a.id} to={'/results/' + encodeURIComponent(a.id)} aria-label={a.label}
        data-unread={!seen.includes(a.id)} onClick={() => { mark([a.id]); setPanel(undefined); }}>
        <strong>{a.label}</strong><span>Results ready · Review questions</span>
      </Link>) : !error && !(profile.reminders && nextSession) && <p>{loading ? 'Loading results…' : 'No notifications yet.'}</p>}
      <small>Recent results on this device</small>
      {warning && <p role="status">{warning}</p>}
    </section>}
    <button type="button" className="header-account" ref={account} aria-label="Account menu" title="Account menu"
      aria-expanded={panel === 'account'} aria-controls={panel === 'account' ? 'header-account' : undefined}
      aria-haspopup="menu" onClick={() => toggle('account')}>
      <span className="local-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="8.25" r="3.25" /><path d="M5.75 19c.55-3.35 2.65-5.25 6.25-5.25s5.7 1.9 6.25 5.25" /></svg></span>
      <span className="local-user"><span>{profile.name || 'Evaluation User'}</span><small>Student</small></span><ChevronDown size={13} />
    </button>
    {panel === 'account' && <div className="header-panel header-account-panel" role="menu" id="header-account" aria-label="Account menu">
      <div className="header-theme">
        <button type="button" aria-pressed={!dark} onClick={() => chooseTheme('light')}><Sun />Light</button>
        <button type="button" aria-pressed={dark} onClick={() => chooseTheme('dark')}><Moon />Dark</button>
      </div>
      {warning && <p role="status">{warning}</p>}
      {accountLinks.map(([Icon, name, path]) => <Link role="menuitem" key={path}
        to={path} onClick={() => setPanel(undefined)}><Icon />{name}</Link>)}
      <Link role="menuitem" to="/signed-out" onClick={() => setPanel(undefined)}><LogOut />Log out</Link>
    </div>}
  </div>;
}
