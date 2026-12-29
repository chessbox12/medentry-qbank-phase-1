import type { ReactNode } from 'react';

type ShellIconProps = {
  size?: number;
  className?: string;
};

function IconFrame({ name, size = 16, className, children }: ShellIconProps & { name: string; children: ReactNode }) {
  return <svg
    aria-hidden="true"
    className={`shell-nav-icon${className ? ` ${className}` : ''}`}
    data-shell-icon={name}
    focusable="false"
    height={size}
    viewBox="0 0 16 16"
    width={size}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <g stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">{children}</g>
  </svg>;
}

export function ShellHomeIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="home"><path d="M2.25 7.1 8 2.45l5.75 4.65" /><path d="M3.75 6.25v7.05h3V9.55h2.5v3.75h3V6.25" /></IconFrame>;
}

export function ShellCalendarIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="calendar"><rect x="2.45" y="3.7" width="11.1" height="9.75" rx="1.15" /><path d="M5.1 2.55v2.2M10.9 2.55v2.2M2.45 6.3h11.1" /><path d="M5.15 8.55h.01M8 8.55h.01M10.85 8.55h.01M5.15 11.15h.01M8 11.15h.01" /></IconFrame>;
}

export function ShellChatIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="chat"><path d="M13.35 7.45a5.15 5.15 0 0 1-5.3 5.05 5.55 5.55 0 0 1-2.15-.42L2.55 13l.9-2.78a4.75 4.75 0 0 1-.8-2.64A5.15 5.15 0 0 1 7.95 2.5a5.15 5.15 0 0 1 5.4 4.95Z" /></IconFrame>;
}

export function ShellLiveTeachingIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="live-teaching"><rect x="2.2" y="3.65" width="9.8" height="9.65" rx="1.1" /><path d="M4.65 2.55v2.1M9.55 2.55v2.1M2.2 6.15H12M13.05 8.45v4M11.05 10.45h4" /></IconFrame>;
}

export function ShellLearnIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="learn"><path d="M2.15 3.15c2.1-.52 4.05-.08 5.85 1.25v9.15c-1.8-1.33-3.75-1.77-5.85-1.25V3.15Z" /><path d="M13.85 3.15C11.75 2.63 9.8 3.07 8 4.4v9.15c1.8-1.33 3.75-1.77 5.85-1.25V3.15Z" /></IconFrame>;
}

export function ShellQBankIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="qbank"><path d="M2.25 4.4h11.5M3.15 2.65h9.7" /><rect x="3.05" y="4.4" width="9.9" height="8.8" rx="1" /><path d="M6.1 7.15h3.8" /></IconFrame>;
}

export function ShellAnalyticsIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="analytics"><path d="M7.65 2.45a5.75 5.75 0 1 0 5.9 5.9H7.65v-5.9Z" /><path d="M9.55 2.7v3.75h3.75A4.75 4.75 0 0 0 9.55 2.7Z" /></IconFrame>;
}

export function ShellSkillTrainersIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="skill-trainers"><path d="M8 2.15v11.7M2.15 8h11.7" /><path d="M4.1 4.1v2.1M3.05 5.15h2.1M11.9 9.8v2.1M10.85 10.85h2.1" /></IconFrame>;
}

export function ShellInterviewsIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="interviews"><path d="M2.15 3.25h8.7v6.3H6.1l-2.7 2.2v-2.2H2.15v-6.3Z" /><path d="M10.85 5.3h3v6.15h-1.25v2.1l-2.55-2.1H7.8V9.7" /></IconFrame>;
}

export function ShellUniversityIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="university-admissions"><path d="m1.75 6.05 6.25-3 6.25 3L8 9.05l-6.25-3Z" /><path d="M4.1 7.25v3.05c2.6 1.55 5.2 1.55 7.8 0V7.25M14.25 6.05v4.25" /></IconFrame>;
}

export function ShellCommunityIcon(props: ShellIconProps) {
  return <IconFrame {...props} name="community"><circle cx="8" cy="8" r="5.55" /><path d="M2.55 8h10.9M8 2.45c1.7 1.52 2.55 3.37 2.55 5.55S9.7 12.03 8 13.55M8 2.45C6.3 3.97 5.45 5.82 5.45 8S6.3 12.03 8 13.55" /></IconFrame>;
}
