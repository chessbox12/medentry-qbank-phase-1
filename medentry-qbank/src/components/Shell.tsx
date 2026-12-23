import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3, Bell, BookOpen, Bookmark, CalendarDays, ChevronDown, ChevronLeft,
  CircleHelp, GraduationCap, Home, MessageCircle, MessagesSquare,
  SlidersHorizontal, Stethoscope, Users, Video, Archive, Clock3, Menu, X,
} from 'lucide-react';
import { Brand } from './Brand';

const main = [
  [CalendarDays, 'Calendar'], [MessageCircle, 'Chat with Mai'], [Video, 'Live Teaching'], [BookOpen, 'Learn'],
] as const;
const bottom = [
  [BarChart3, 'Analytics'], [SlidersHorizontal, 'Skill Trainers'], [MessagesSquare, 'Interviews'], [GraduationCap, 'University Admissions'], [Users, 'Community'],
] as const;

function StaticItem({ item, tag }: { item: readonly [React.ComponentType<{ size?: number }>, string]; tag?: string }) {
  const [Icon, label] = item;
  return <button className="nav-static" type="button"><Icon size={16} /><span>{label}</span>{tag && <small>{tag}</small>}{['Live Teaching', 'Analytics', 'Interviews', 'University Admissions'].includes(label) && <ChevronDown size={12} className="nav-chevron" />}</button>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <header className="topbar">
        <div className="topbar-brand"><Brand compact={collapsed} /></div>
        <button className="collapse-button" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed((value) => !value)}><ChevronLeft size={14} /></button>
        <button className="mobile-menu-button" aria-label={mobileMenuOpen ? 'Close QBank navigation' : 'Open QBank navigation'} onClick={() => setMobileMenuOpen((value) => !value)}>{mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}</button>
        <div className="topbar-actions"><CircleHelp size={17} /><Bookmark size={17} /><Bell size={17} className="red-icon" /><div className="local-user"><span>Evaluation User</span><small>Student</small></div><ChevronDown size={13} /></div>
      </header>
      {mobileMenuOpen && <nav className="mobile-qbank-menu" aria-label="Mobile QBank navigation"><strong>QBank</strong><NavLink onClick={() => setMobileMenuOpen(false)} to="/ucat/qbank/practice/subtest">Practice</NavLink><NavLink onClick={() => setMobileMenuOpen(false)} to="/ucat/qbank/subtest-mocks">Subtest Mocks</NavLink><NavLink onClick={() => setMobileMenuOpen(false)} to="/ucat/qbank/full-exam-mocks">Full Mocks</NavLink><NavLink onClick={() => setMobileMenuOpen(false)} to="/ucat/qbank/history">History</NavLink></nav>}
      <aside className="sidebar">
        <div className="home-row"><Home size={16} /><span>Home</span></div>
        <div className="side-scroll">
          <div className="side-label">UCAT ANZ</div>
          {main.map((item) => <StaticItem key={item[1]} item={item} />)}
          <div className="qbank-heading"><Archive size={16} /><span>QBank</span><ChevronDown size={12} className="nav-chevron rotate" /></div>
          <div className="qbank-links">
            <NavLink to="/ucat/qbank/practice/subtest">Practice</NavLink>
            <NavLink to="/ucat/qbank/subtest-mocks">Subtest Mocks</NavLink>
            <NavLink to="/ucat/qbank/full-exam-mocks">Full Mocks</NavLink>
            <NavLink to="/ucat/qbank/history">History</NavLink>
          </div>
          {bottom.map((item) => <StaticItem key={item[1]} item={item} tag={item[1] === 'Interviews' ? 'Free Trial' : undefined} />)}
        </div>
      </aside>
      <main className="shell-workspace">{children}</main>
    </div>
  );
}

export function SectionIcon({ section, size = 22 }: { section: string; size?: number }) {
  if (section === 'VR') return <BookOpen size={size} />;
  if (section === 'DM') return <SlidersHorizontal size={size} />;
  if (section === 'QR') return <BarChart3 size={size} />;
  return <Stethoscope size={size} />;
}

export const sectionNames: Record<string, string> = { VR: 'Verbal Reasoning', DM: 'Decision Making', QR: 'Quantitative Reasoning', SJT: 'Situational Judgement' };
export const activityNames: Record<string, string> = { practice: 'Practice', subtest: 'Subtest Mocks', full: 'Full Mocks' };

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><Clock3 size={26} /><h3>{title}</h3><p>{detail}</p></div>;
}
