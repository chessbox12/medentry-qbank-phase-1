import type { SVGProps } from 'react';

type ExamIconProps = Omit<SVGProps<SVGSVGElement>, 'children'>;

function iconProps(name: string, props: ExamIconProps) {
  return {
    'aria-hidden': true,
    'data-exam-icon': name,
    focusable: 'false',
    viewBox: '0 0 24 24',
    ...props,
  } as const;
}

export function ExamCalculatorIcon(props: ExamIconProps) {
  return <svg {...iconProps('calculator', props)}>
    <rect x="3.5" y="1.75" width="18" height="20.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <rect x="6" y="4.25" width="12" height="4.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M6 11.5h2m3 0h2m3 0h2M6 15h2m3 0h2m3 0h2M6 18.5h2m3 0h2m3 0h2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>;
}

export function ExamFlagIcon(props: ExamIconProps) {
  return <svg {...iconProps('flag', props)}>
    <path d="M2.5 22V4.6m0 0c4.6-2.5 9 1.8 13.5-.1 2-.8 3.8-.7 6-.1v10.2c-2.2-.6-4-.7-6 .1-4.5 1.9-8.9-2.4-13.5.1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function ExamPositionIcon(props: ExamIconProps) {
  return <svg {...iconProps('position', props)}>
    <ellipse cx="12" cy="5" rx="8.5" ry="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M3.5 5v5c0 1.7 3.8 3 8.5 3s8.5-1.3 8.5-3V5M3.5 10v5c0 1.7 3.8 3 8.5 3s8.5-1.3 8.5-3v-5" fill="none" stroke="currentColor" strokeWidth="1.8" />
  </svg>;
}

export function ExamQuitIcon(props: ExamIconProps) {
  return <svg {...iconProps('quit', props)}>
    <path d="M14 4h8v16h-8M1 12h15m-5.5-5.5L16 12l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" strokeLinejoin="miter" />
  </svg>;
}

export function ExamNavigatorIcon(props: ExamIconProps) {
  return <svg {...iconProps('navigator', props)}>
    {Array.from({ length: 12 }, (_, index) => <rect
      key={index}
      x="10.55"
      y="1"
      width="2.9"
      height="5.3"
      rx="1.2"
      fill="currentColor"
      transform={`rotate(${index * 30} 12 12)`}
    />)}
  </svg>;
}

export function ExamArrowLeftIcon(props: ExamIconProps) {
  return <svg {...iconProps('previous', props)}>
    <path d="M23 12H5m6.5-6.5L5 12l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter" />
  </svg>;
}

export function ExamArrowRightIcon(props: ExamIconProps) {
  return <svg {...iconProps('next', props)}>
    <path d="M1 12h18m-6.5-6.5L19 12l-6.5 6.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter" />
  </svg>;
}

export function ExamMaiIcon(props: ExamIconProps) {
  return <svg {...iconProps('mai', props)}>
    <path d="M3.6 18.3C1.6 11 6.3 3 13.1 3c5.8 0 9.4 4.4 9.4 10.2 0 4.6-2.7 8-6.3 8-2.8 0-4.7-1.5-5.2-3.9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M9.4 8v4.5c0 3.1 1.8 4.8 4.8 4.8 3.1 0 4.9-1.8 4.9-4.8V8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="3.7" cy="19.4" r="1.8" fill="#ff443d" />
  </svg>;
}
