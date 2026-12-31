import { useEffect, useState } from 'react';

export const studyZones = ['Local time', 'Australia/Melbourne', 'Australia/Sydney', 'Australia/Perth',
  'Australia/Adelaide', 'Australia/Brisbane', 'Asia/Seoul', 'Europe/London', 'Pacific/Auckland'];

// Planner dates and times are floating wall-clock entries. Keep, for example,
// a 09:30 appointment at 09:30 in the chosen zone, including after travel.
export function studyTime(zone: string, now: number) {
  const timeZone = zone !== 'Local time' && studyZones.includes(zone) ? zone : undefined;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const { year, month, day, hour, minute } = Object.fromEntries(parts.map(p => [p.type, p.value]));
  const label = new Intl.DateTimeFormat('en-AU', { timeZone, timeStyle: 'short' }).format(now);
  return { date: [year, month, day].join('-'), time: hour + ':' + minute, label };
}

export function watchStudyMinute(refresh: () => void) {
  let timer: number;
  function tick() {
    window.clearTimeout(timer);
    refresh();
    timer = window.setTimeout(tick, 60_000 - Date.now() % 60_000);
  }
  tick();
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', tick);
    window.removeEventListener('pageshow', tick);
  };
}

export function useStudyClock(zone: string) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => watchStudyMinute(() => setNow(Date.now())), []);
  return studyTime(zone, now);
}
