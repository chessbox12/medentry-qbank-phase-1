import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Bell, Bookmark, ChevronDown, ChevronLeft, Clock3, ExternalLink, Menu, X,
} from 'lucide-react';
import { Brand } from './Brand';
import { HelpMenu } from './HelpMenu';
import { admissionsBase, introductionPath, writtenPath } from '../admissions';
import {
  ShellAnalyticsIcon, ShellCalendarIcon, ShellChatIcon, ShellCommunityIcon,
  ShellHomeIcon, ShellInterviewsIcon, ShellLearnIcon, ShellLiveTeachingIcon,
  ShellQBankIcon, ShellSkillTrainersIcon, ShellUniversityIcon,
} from './ShellIcons';

const main = [
  [ShellCalendarIcon, 'Calendar'], [ShellChatIcon, 'Chat with Mai'], [ShellLiveTeachingIcon, 'Live Teaching'], [ShellLearnIcon, 'Learn'],
] as const;
const bottom = [
  [ShellAnalyticsIcon, 'Analytics'], [ShellSkillTrainersIcon, 'Skill Trainers'], [ShellInterviewsIcon, 'Interviews'], [ShellUniversityIcon, 'University Admissions'], [ShellCommunityIcon, 'Community'],
] as const;

const observedRoutes: Partial<Record<(typeof main)[number][1] | (typeof bottom)[number][1], string>> = {
  Calendar: '/ucat/calendar',
  'Chat with Mai': '/ucat/chatbot',
  Learn: '/ucat/learn',
  'Skill Trainers': '/ucat/skill-trainers',
  Community: '/community',
};

function StaticItem({ item, tag }: { item: readonly [React.ComponentType<{ size?: number; className?: string }>, string]; tag?: string }) {
  const [Icon, label] = item;
  const route = observedRoutes[label as keyof typeof observedRoutes];
  const content = <><Icon size={16} /><span>{label}</span>{tag && <small>{tag}</small>}{['Live Teaching', 'Analytics', 'Interviews', 'University Admissions'].includes(label) && <ChevronDown size={12} className="nav-chevron" />}</>;
  if (route) return <NavLink className="nav-static" aria-label={label} to={route}>{content}</NavLink>;
  return <button className="nav-static" type="button" disabled aria-label={`${label} unavailable in this QBank evaluation`}>{content}</button>;
}

const compactPreference = 'medentry.sidebar.compact';

function readCompactPreference() {
  try { return window.localStorage.getItem(compactPreference) === 'true'; }
  catch { return false; }
}

type SectionMenuProps = {
  name: 'analytics' | 'interviews' | 'teaching' | 'qbank' | 'admissions';
  label: string;
  icon: React.ReactNode;
  selected: boolean;
  compact: boolean;
  children: React.ReactNode;
};

function SectionMenu({ name, label, icon, selected, compact, children }: SectionMenuProps) {
  const { pathname } = useLocation();
  const [expanded, setExpanded] = useState(selected || (name === 'qbank' && !pathname.startsWith('/ucat/skill-trainers')));
  const [floating, setFloating] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const open = compact ? floating : expanded;
  const id = name + '-navigation-links';
  const qbank = name === 'qbank';

  useEffect(() => {
    if (selected) setExpanded(true);
  }, [selected]);

  useLayoutEffect(() => { setFloating(false); }, [compact, pathname]);

  useLayoutEffect(() => {
    if (!compact || !floating) return;
    const position = () => {
      const box = trigger.current?.getBoundingClientRect();
      const menu = panel.current;
      if (!box || !menu) return;
      if (window.innerWidth <= 768 || box.bottom <= 56 || box.top >= window.innerHeight) {
        setFloating(false);
        return;
      }
      const center = (box.top + box.bottom - menu.offsetHeight) / 2;
      menu.style.top = Math.max(56, Math.min(center, window.innerHeight - menu.offsetHeight)) + 'px';
    };
    const outside = (event: PointerEvent) => {
      if (!group.current?.contains(event.target as Node)) setFloating(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setFloating(false);
      trigger.current?.focus({ preventScroll: true });
    };
    position();
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [compact, floating]);

  return <div ref={group} className={name + '-nav-group' + (selected ? ' selected' : '')}
    onPointerEnter={event => {
      if (!compact || event.pointerType !== 'mouse') return;
      // A pointer moving across the rail must not cover a keyboard user's
      // focused link. Clicking another trigger still transfers focus.
      const focusedMenu = document.activeElement?.closest('.sidebar .nav-flyout');
      if (!focusedMenu || focusedMenu === panel.current) setFloating(true);
    }}
    onPointerLeave={event => {
      if (event.pointerType === 'mouse' && !panel.current?.contains(document.activeElement)) setFloating(false);
    }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFloating(false); }}
  >
    <button ref={trigger} className={(qbank ? 'qbank-heading' : 'nav-static') + (selected ? ' active' : '')}
      type="button" aria-label={label} aria-controls={id} aria-expanded={open}
      onClick={event => {
        if (!compact) setExpanded(value => !value);
        else if (event.detail === 0 || event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch') setFloating(value => !value);
        else setFloating(true);
      }}>
      {icon}<span>{label}</span>{name === 'interviews' && <small>Free Trial</small>}
      <ChevronDown size={12} className={open ? 'nav-chevron rotate' : 'nav-chevron'} />
    </button>
    {(open || qbank) && <div ref={panel} id={id} inert={!open}
      className={(qbank ? 'qbank-links' : name + '-nav-links') + (compact && open ? ' nav-flyout' : '')}
      onClick={event => { if ((event.target as HTMLElement).closest('a')) setFloating(false); }}>
      {children}
    </div>}
  </div>;
}
function AdmissionsResource({ slug, children }: { slug: string; children: string }) {
  return <a href={'https://masterucat.medentry.edu.au' + admissionsBase + slug} target="_blank"
    rel="noopener noreferrer" title="Open on MedEntry in a new tab">
    {children}<ExternalLink size={12} aria-label="Opens MedEntry in a new tab" />
  </a>;
}

export function ReviewHeader() {
  return <Shell review>{null}</Shell>;
}

export function Shell({ children, review = false }: { children: React.ReactNode; review?: boolean }) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCompactPreference);
  const toggleSidebar = () => {
    setCollapsed(!collapsed);
    try { window.localStorage.setItem(compactPreference, String(!collapsed)); }
    catch { /* Keep the session usable when preferences cannot be stored. */ }
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileMenuRef = useRef<HTMLElement>(null);
  const qbankSelected = review || location.pathname.startsWith('/ucat/qbank/') || location.pathname.startsWith('/results/');

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 769px)');
    let wasDesktop = desktop.matches;
    const closeOnBreakpointChange = () => {
      const isDesktop = window.innerWidth >= 769;
      if (isDesktop === wasDesktop) return;
      wasDesktop = isDesktop;
      setMobileMenuOpen(false);
    };
    const closeOnMediaChange = () => {
      wasDesktop = desktop.matches;
      setMobileMenuOpen(false);
    };
    desktop.addEventListener('change', closeOnMediaChange);
    window.addEventListener('resize', closeOnBreakpointChange);
    return () => {
      desktop.removeEventListener('change', closeOnMediaChange);
      window.removeEventListener('resize', closeOnBreakpointChange);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => {
      mobileMenuRef.current?.querySelector<HTMLElement>('a[href]')?.focus();
    });
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMobileMenuOpen(false);
      mobileMenuButtonRef.current?.focus();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousBodyOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // In Review the workspace is a sibling of the header and drawer.
  useLayoutEffect(() => {
    if (!review || !mobileMenuOpen) return;
    const screen = mobileMenuButtonRef.current?.closest('.review-screen');
    const siblings = Array.from(screen?.querySelectorAll<HTMLElement>(
      ':scope > :not(.review-topbar,.mobile-menu-backdrop,.mobile-qbank-menu,[inert])',
    ) ?? []);
    for (const node of siblings) node.inert = true;
    return () => { for (const node of siblings) node.inert = false; };
  }, [mobileMenuOpen, review]);

  const compact = collapsed && !mobileMenuOpen;
  const navigation = <>
    <NavLink end aria-label="Home" className="home-row nav-static" to="/"><ShellHomeIcon size={16} /><span>Home</span></NavLink>
    <div className="side-scroll">
      <div className="side-label">UCAT ANZ</div>
      {main.map(item => item[1] !== 'Live Teaching' ? <StaticItem key={item[1]} item={item} /> :
        <SectionMenu key={item[1]} name="teaching" label="Live Teaching" icon={<ShellLiveTeachingIcon size={16} />}
          compact={compact} selected={location.pathname.startsWith('/teaching/') || location.pathname === '/tutoring'}>
          <NavLink to="/teaching/workshop/bookings">Dr. Ray&apos;s Workshop</NavLink>
          <NavLink to="/teaching/classes/bookings">Classes</NavLink>
          <NavLink to="/teaching/simulated-exam">Simulated Exam</NavLink>
          <NavLink to="/tutoring">UCAT Tutoring</NavLink>
        </SectionMenu>)}
      <SectionMenu name="qbank" label="QBank" icon={<ShellQBankIcon size={16} />} compact={compact} selected={qbankSelected}>
        <NavLink to="/ucat/qbank/practice/subtest">Practice</NavLink>
        <NavLink to="/ucat/qbank/subtest-mocks">Subtest Mocks</NavLink>
        <NavLink to="/ucat/qbank/full-exam-mocks">Full Mocks</NavLink>
        <NavLink to="/ucat/qbank/history">History</NavLink>
      </SectionMenu>
      {bottom.map(item => {
        if (item[1] === 'Analytics') return <SectionMenu key={item[1]} name="analytics" label="Analytics"
          icon={<ShellAnalyticsIcon size={16} />} compact={compact} selected={location.pathname.startsWith('/ucat/analytics/')}>
          <NavLink to="/ucat/analytics/performance">Performance</NavLink>
          <NavLink to="/ucat/analytics/error-log">Errors</NavLink>
        </SectionMenu>;
        if (item[1] === 'Interviews') return <SectionMenu key={item[1]} name="interviews" label="Interviews"
          icon={<ShellInterviewsIcon size={16} />} compact={compact} selected={location.pathname === '/interviews' || location.pathname.startsWith('/interviews/')}>
          <NavLink end to="/interviews">Home</NavLink>
          <NavLink to="/interviews/interview-curriculum">Curriculum</NavLink>
          <a href="https://masterucat.medentry.edu.au/interviews/interview-practice-bank" target="_blank" rel="noopener noreferrer">Interview Practice Bank <ExternalLink size={12} aria-hidden /></a>
          <NavLink to="/interviews/live-events">Live Teaching</NavLink>
          <NavLink to="/interviews/interview-tutoring">Interview Tutoring</NavLink>
        </SectionMenu>;
        if (item[1] === 'University Admissions') return <SectionMenu key={item[1]} name="admissions"
          label="University Admissions" icon={<ShellUniversityIcon size={16} />} compact={compact}
          selected={location.pathname.startsWith(admissionsBase)}>
          <NavLink to={introductionPath + '1'} className={location.pathname.startsWith(introductionPath) ? 'active' : undefined}>Introduction</NavLink>
          <AdmissionsResource slug="new-guide">Admissions Guide</AdmissionsResource>
          <NavLink to={writtenPath + '1'} className={location.pathname.startsWith(writtenPath) ? 'active' : undefined}>Written Application Guide</NavLink>
          <AdmissionsResource slug="work-experience">Virtual Work Experience</AdmissionsResource>
          <AdmissionsResource slug="extra-experiences">Extra Experiences</AdmissionsResource>
        </SectionMenu>;
        return <StaticItem key={item[1]} item={item} />;
      })}
    </div>
  </>;
  const dismissMenu = () => {
    setMobileMenuOpen(false);
    mobileMenuButtonRef.current?.focus({ preventScroll: true });
  };
  const followNavigation = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const anchor = (event.target as Element).closest('a[href]');
    if (!anchor || anchor.hasAttribute('target')) return;
    window.scrollTo(0, 0);
    if (mobileMenuOpen) setMobileMenuOpen(false);
  };

  const unavailable = review ? 'in review' : 'in this local evaluation';
  const chrome = <>
      <header className={review ? 'review-topbar topbar' : 'topbar'}>
        {review ? <>
          <div className="review-session-mark" data-review-session-mark role="img" aria-label="Review session status">
            <span aria-hidden="true"><Clock3 size={16} /><i /></span>
            <ChevronLeft className="review-session-chevron" size={12} aria-hidden="true" />
          </div>
          <NavLink className="topbar-brand" to="/" aria-label="Home"><Brand compact /></NavLink>
        </> : <div className="topbar-brand"><Brand compact={collapsed} /></div>}
        {!review && <button type="button" className="collapse-button" aria-controls="desktop-navigation" aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={toggleSidebar}><ChevronLeft size={14} /></button>}
        <button ref={mobileMenuButtonRef} className="mobile-menu-button" aria-controls="mobile-qbank-navigation" aria-expanded={mobileMenuOpen} aria-label={mobileMenuOpen ? 'Close QBank navigation' : 'Open QBank navigation'} onClick={() => setMobileMenuOpen((value) => !value)}>{mobileMenuOpen ? <X size={16} strokeWidth={1.5} /> : <Menu size={16} strokeWidth={1.5} />}</button>
        <div className="topbar-actions">
          <HelpMenu key={location.pathname} dismissNavigation={() => setMobileMenuOpen(false)} />
          <NavLink to="/library/bookmarks" aria-label="My Library" title="My Library"
            className={'library-shortcut' + (location.pathname.startsWith('/library/') ? ' selected' : '')}
            onClick={() => setMobileMenuOpen(false)}><Bookmark size={16} /></NavLink>
          <TopbarUnavailableControl label={`Notifications unavailable ${unavailable}`}><Bell size={16} className="red-icon" /></TopbarUnavailableControl>
          <button
            type="button"
            disabled
            aria-label={`Account menu unavailable ${unavailable}`}
            title={`Account menu unavailable ${unavailable}`}
            style={{ border: 0, background: 'transparent', padding: 0, color: 'inherit', display: 'flex', alignItems: 'center', cursor: 'not-allowed' }}
          ><span className="local-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="8.25" r="3.25" /><path d="M5.75 19c.55-3.35 2.65-5.25 6.25-5.25s5.7 1.9 6.25 5.25" /></svg></span><span className="local-user"><span>Evaluation User</span><small>Student</small></span><ChevronDown size={13} /></button>
        </div>
      </header>
      {mobileMenuOpen ? <>
        <div className="mobile-menu-backdrop" aria-hidden="true" onClick={dismissMenu} />
        <nav ref={mobileMenuRef} id="mobile-qbank-navigation" className="mobile-qbank-menu"
          aria-label="Mobile QBank navigation" onClick={followNavigation}>{navigation}</nav>
      </> : !review && <aside id="desktop-navigation" className="sidebar" aria-label="Desktop navigation" onClick={followNavigation}>{navigation}</aside>}
  </>;
  if (review) return chrome;
  return (
    <div className={`app-shell ${compact ? 'sidebar-collapsed' : ''}`} data-desktop-compact={collapsed}>
      {chrome}
      <main className="shell-workspace" inert={mobileMenuOpen}>{children}</main>
    </div>
  );
}

function TopbarUnavailableControl({ children, label }: { children: React.ReactNode; label: string }) {
  return <button
    type="button"
    disabled
    aria-label={label}
    title={label}
    style={{ border: 0, background: 'transparent', padding: 0, width: 16, height: 16, color: 'inherit', display: 'grid', placeItems: 'center', cursor: 'not-allowed' }}
  >{children}</button>;
}

export function SectionIcon({ section, size = 22 }: { section: string; size?: number }) {
  const icons: Record<string, { viewBox: string; path: string }> = {
    VR: {
      viewBox: '0 0 14 12',
      path: 'M0.502525 1.95029C0.500544 1.96995 0.49972 1.98976 0.500084 2.00961V10.658C0.499237 10.7043 0.504823 10.7511 0.517208 10.7969C0.532971 10.8555 0.559116 10.9098 0.59355 10.9578C0.636407 11.0178 0.69068 11.0659 0.751627 11.1007C0.810623 11.1345 0.877179 11.1567 0.948136 11.164C1.00907 11.1704 1.07152 11.1657 1.13229 11.149C1.17667 11.1369 1.21859 11.1188 1.25714 11.0956C2.09152 10.6155 3.03735 10.3628 4.00008 10.3628C4.96282 10.3628 5.90865 10.6155 6.74303 11.0956C6.81207 11.1371 6.89195 11.1624 6.97741 11.1662C6.98496 11.1665 6.99252 11.1667 7.00008 11.1667C7.00548 11.1667 7.01087 11.1666 7.01627 11.1664C7.10417 11.1636 7.18635 11.1381 7.25714 11.0956C8.09152 10.6155 9.03735 10.3628 10.0001 10.3628C10.9628 10.3628 11.9086 10.6155 12.743 11.0956C12.7816 11.1188 12.8235 11.1369 12.8678 11.149C12.9286 11.1657 12.9911 11.1704 13.052 11.164C13.1226 11.1567 13.1888 11.1348 13.2475 11.1013C13.3089 11.0664 13.3635 11.0182 13.4066 10.9578C13.441 10.9099 13.4672 10.8555 13.4829 10.797C13.4953 10.7511 13.5009 10.7044 13.5001 10.658V2.00962C13.5004 1.99005 13.4996 1.97052 13.4977 1.95114C13.4906 1.87797 13.4678 1.80942 13.4326 1.74893C13.3984 1.6899 13.3517 1.63723 13.2937 1.59528C13.277 1.58311 13.2595 1.57195 13.2412 1.5619C12.2553 0.994716 11.1377 0.696167 10.0001 0.696167C8.95428 0.696167 7.92536 0.948488 7.00008 1.42988C6.07481 0.948488 5.04589 0.696167 4.00008 0.696167C2.8625 0.696167 1.74491 0.994716 0.758945 1.5619C0.740715 1.57195 0.72318 1.58311 0.70643 1.59528C0.64846 1.63724 0.601793 1.68991 0.567596 1.74894C0.53254 1.8092 0.509716 1.87745 0.502525 1.95029ZM12.5001 2.29719C11.7272 1.90275 10.8705 1.69617 10.0001 1.69617C9.12964 1.69617 8.27301 1.90275 7.50008 2.29719V9.86283C8.28971 9.53382 9.13917 9.36283 10.0001 9.36283C10.861 9.36283 11.7105 9.53382 12.5001 9.86283V2.29719ZM6.50008 2.29719V9.86283C5.71046 9.53382 4.86099 9.36283 4.00008 9.36283C3.13917 9.36283 2.28971 9.53382 1.50008 9.86283V2.29719C2.27301 1.90275 3.12964 1.69617 4.00008 1.69617C4.87053 1.69617 5.72715 1.90275 6.50008 2.29719Z',
    },
    DM: {
      viewBox: '0 0 14 14',
      path: 'M3.85806 0.537939C3.79911 0.513493 3.73446 0.5 3.66667 0.5C3.59887 0.5 3.53423 0.513493 3.47527 0.537939C3.4163 0.562339 3.36105 0.598508 3.31311 0.646447L0.646447 3.31311C0.451184 3.50838 0.451184 3.82496 0.646447 4.02022C0.841709 4.21548 1.15829 4.21548 1.35355 4.02022L3.16667 2.20711V6.80467C3.16667 7.08081 3.39052 7.30467 3.66667 7.30467C3.94281 7.30467 4.16667 7.08081 4.16667 6.80467V2.20711L5.97978 4.02022C6.17504 4.21548 6.49162 4.21548 6.68689 4.02022C6.88215 3.82496 6.88215 3.50838 6.68689 3.31311L4.02022 0.646447C3.97228 0.598508 3.91703 0.562339 3.85806 0.537939ZM9.97978 2.64645C10.175 2.45118 10.4916 2.45118 10.6869 2.64645L13.3536 5.31311C13.4451 5.40464 13.4937 5.52283 13.4994 5.64268C13.4998 5.65067 13.5 5.65867 13.5 5.66667C13.5 5.73446 13.4865 5.79911 13.4621 5.85806C13.4377 5.91703 13.4015 5.97228 13.3536 6.02022L10.6869 8.68689C10.4916 8.88215 10.175 8.88215 9.97978 8.68689C9.78452 8.49162 9.78452 8.17504 9.97978 7.97978L11.7929 6.16667H11C9.18769 6.16667 7.4496 6.88661 6.1681 8.1681C4.88661 9.4496 4.16667 11.1877 4.16667 13C4.16667 13.2761 3.94281 13.5 3.66667 13.5C3.39052 13.5 3.16667 13.2761 3.16667 13C3.16667 10.9225 3.99196 8.93003 5.461 7.461C6.93003 5.99196 8.92247 5.16667 11 5.16667H11.7929L9.97978 3.35355C9.78452 3.15829 9.78452 2.84171 9.97978 2.64645Z',
    },
    QR: {
      viewBox: '0 0 14 14',
      path: 'M7 0.5C7.27614 0.5 7.5 0.723858 7.5 1V6.5H13C13.2761 6.5 13.5 6.72386 13.5 7C13.5 7.27614 13.2761 7.5 13 7.5H7.5V13C7.5 13.2761 7.27614 13.5 7 13.5C6.72386 13.5 6.5 13.2761 6.5 13V7.5H1C0.723858 7.5 0.5 7.27614 0.5 7C0.5 6.72386 0.723858 6.5 1 6.5H6.5V1C6.5 0.723858 6.72386 0.5 7 0.5ZM10.3536 1.64645C10.1583 1.45118 9.84171 1.45118 9.64645 1.64645C9.45119 1.84171 9.45119 2.15829 9.64645 2.35355L10.2929 3L9.64645 3.64645C9.45119 3.84171 9.45119 4.15829 9.64645 4.35355C9.84171 4.54882 10.1583 4.54882 10.3536 4.35355L11 3.70711L11.6464 4.35355C11.8417 4.54882 12.1583 4.54882 12.3536 4.35355C12.5488 4.15829 12.5488 3.84171 12.3536 3.64645L11.7071 3L12.3536 2.35355C12.5488 2.15829 12.5488 1.84171 12.3536 1.64645C12.1583 1.45118 11.8417 1.45118 11.6464 1.64645L11 2.29289L10.3536 1.64645ZM3.5 1.66667C3.5 1.39052 3.27614 1.16667 3 1.16667C2.72386 1.16667 2.5 1.39052 2.5 1.66667V2.5H1.66667C1.39052 2.5 1.16667 2.72386 1.16667 3C1.16667 3.27614 1.39052 3.5 1.66667 3.5H2.5V4.33333C2.5 4.60948 2.72386 4.83333 3 4.83333C3.27614 4.83333 3.5 4.60948 3.5 4.33333V3.5H4.33333C4.60948 3.5 4.83333 3.27614 4.83333 3C4.83333 2.72386 4.60948 2.5 4.33333 2.5H3.5V1.66667ZM11 9.16667C10.7239 9.16667 10.5 9.39052 10.5 9.66667C10.5 9.94281 10.7239 10.1667 11 10.1667H11.0067C11.2828 10.1667 11.5067 9.94281 11.5067 9.66667C11.5067 9.39052 11.2828 9.16667 11.0067 9.16667H11ZM10.5 12.3333C10.5 12.0572 10.7239 11.8333 11 11.8333H11.0067C11.2828 11.8333 11.5067 12.0572 11.5067 12.3333C11.5067 12.6095 11.2828 12.8333 11.0067 12.8333H11C10.7239 12.8333 10.5 12.6095 10.5 12.3333ZM1.66667 10.5C1.39052 10.5 1.16667 10.7239 1.16667 11C1.16667 11.2761 1.39052 11.5 1.66667 11.5H4.33333C4.60948 11.5 4.83333 11.2761 4.83333 11C4.83333 10.7239 4.60948 10.5 4.33333 10.5H1.66667Z',
    },
    SJT: {
      viewBox: '0 0 14 13',
      path: 'M7.5 1C7.5 0.723858 7.27614 0.5 7 0.5C6.72386 0.5 6.5 0.723858 6.5 1V1.90977L2.92143 2.5062C2.91029 2.50797 2.89924 2.51011 2.88831 2.51262C2.78309 2.53663 2.69254 2.59277 2.6254 2.6688C2.60667 2.68998 2.58963 2.71289 2.57454 2.73735C2.5656 2.75182 2.55738 2.76675 2.54994 2.78208L0.552786 6.77639C0.518073 6.84582 0.5 6.92238 0.5 7C0.5 7.66304 0.763392 8.29893 1.23223 8.76777C1.70107 9.23661 2.33696 9.5 3 9.5C3.66304 9.5 4.29893 9.23661 4.76777 8.76777C5.23661 8.29893 5.5 7.66304 5.5 7C5.5 6.92238 5.48193 6.84582 5.44721 6.77639L3.74997 3.3819L6.5 2.92356V11.8333H3.66667C3.39052 11.8333 3.16667 12.0572 3.16667 12.3333C3.16667 12.6095 3.39052 12.8333 3.66667 12.8333H7H10.3333C10.6095 12.8333 10.8333 12.6095 10.8333 12.3333C10.8333 12.0572 10.6095 11.8333 10.3333 11.8333H7.5V2.92356L10.25 3.3819L8.55279 6.77639C8.51807 6.84582 8.5 6.92238 8.5 7C8.5 7.66304 8.76339 8.29893 9.23223 8.76777C9.70107 9.23661 10.337 9.5 11 9.5C11.663 9.5 12.2989 9.23661 12.7678 8.76777C13.2366 8.29893 13.5 7.66304 13.5 7C13.5 6.92238 13.4819 6.84582 13.4472 6.77639L11.4501 2.78208C11.4426 2.76674 11.4344 2.75181 11.4255 2.73735C11.4104 2.71289 11.3933 2.68998 11.3746 2.6688C11.3075 2.59277 11.2169 2.53663 11.1117 2.51262C11.1008 2.51011 11.0897 2.50797 11.0786 2.5062L7.5 1.90977V1ZM1.50403 7.10997C1.53031 7.46758 1.68407 7.80539 1.93934 8.06066C2.22064 8.34196 2.60218 8.5 3 8.5C3.39783 8.5 3.77936 8.34196 4.06066 8.06066C4.31593 7.80539 4.46969 7.46759 4.49597 7.10997L3 4.11803L1.50403 7.10997ZM9.93934 8.06066C9.68407 7.80539 9.53031 7.46758 9.50403 7.10997L11 4.11803L12.496 7.10997C12.4697 7.46759 12.3159 7.80539 12.0607 8.06066C11.7794 8.34196 11.3978 8.5 11 8.5C10.6022 8.5 10.2206 8.34196 9.93934 8.06066Z',
    },
  };
  const icon = icons[section] ?? icons.SJT;
  return <svg aria-hidden="true" width={size} height={size} viewBox={icon.viewBox} fill="none" xmlns="http://www.w3.org/2000/svg"><path fillRule="evenodd" clipRule="evenodd" d={icon.path} fill="#202020" /></svg>;
}

export const sectionNames: Record<string, string> = { VR: 'Verbal Reasoning', DM: 'Decision Making', QR: 'Quantitative Reasoning', SJT: 'Situational Judgement' };
export const activityNames: Record<string, string> = { practice: 'Practice', subtest: 'Subtest Mocks', full: 'Full Mocks' };

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><Clock3 size={26} /><h3>{title}</h3><p>{detail}</p></div>;
}
