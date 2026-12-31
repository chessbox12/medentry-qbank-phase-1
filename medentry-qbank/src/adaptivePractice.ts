import { hasValidScore } from './scoreIntegrity.js';
import type { Bootstrap, PublicQuestion, Section } from './types.js';

export type Challenge = 'lighter' | 'standard' | 'stretch';

export function practiceLevel(data: Bootstrap | null, section: Section) {
  const recent = (data?.attempts ?? []).filter(a => a.bankVersion === data?.bankVersion &&
    a.activityType === 'practice' && a.section === section && a.status === 'submitted' &&
    a.submittedAt && Number.isFinite(Date.parse(a.submittedAt)) && hasValidScore(a.score, a))
    .sort((a,b) => Date.parse(b.submittedAt!) - Date.parse(a.submittedAt!)).slice(0,5);
  const questions = recent.reduce((n,a)=>n+a.score!.possible,0);
  const earned = recent.reduce((n,a)=>n+a.score!.earned,0);
  const level: Challenge = !questions ? 'standard' : earned >= questions*.8 ? 'stretch' :
    earned < questions*.55 ? 'lighter' : 'standard';
  return { level, questions };
}

// A local estimate of reading and reasoning load, never a calibrated difficulty
// or a provider rating. No answer keys or explanation text enter the estimate.
export function questionLoad(q: PublicQuestion) {
  const text = [q.stimulus, q.prompt, ...[...q.options ?? [], ...q.statements ?? []].map(o=>o.text)].join(' ');
  return text.trim().split(/\s+/).length + (q.statements?.length ?? 0)*8 +
    (q.table?.columns.length ?? 0)*(q.table?.rows.length ?? 0)*2 +
    (q.assets?.filter(a=>a.role==='question').length ?? 0)*12;
}

export function adaptPool(ids:string[], level:Challenge | undefined,
  lookup:(id:string)=>{groupId?:string;category:string;load:number}|undefined) {
  if (!level || level==='standard') return ids;
  const groups=new Map<string,{ids:string[];load:number;topic:string}>();
  for(const id of ids){
    const q=lookup(id);
    if(!q) return ids;
    const key=q.groupId ? 'group:'+q.groupId : 'item:'+id;
    const block=groups.get(key) ?? {ids:[],load:0,topic:q.category};
    block.ids.push(id);
    block.load+=q.load;
    groups.set(key,block);
  }
  // Keep each topic and unit size in its original slot. VR passages never
  // fragment. The caller still applies reservation and exposure priority.
  const slots=Array.from(groups.values());
  const byTopic = new Map<string,typeof slots>();
  const key=(u:typeof slots[number])=>u.ids.length+':'+u.topic;
  for(const slot of slots){
    const pool=byTopic.get(key(slot)) ?? [];
    pool.push(slot);
    byTopic.set(key(slot),pool);
  }
  for(const pool of byTopic.values()) pool.sort((a,b)=>level==='stretch' ? b.load-a.load : a.load-b.load).reverse();
  return slots.flatMap(u=>byTopic.get(key(u))!.pop()!.ids);
}

export function checkPracticeOptions(input:{activityType:string;challenge?:Challenge;extraTime?:number}) {
  if(input.challenge !== undefined && (input.activityType!=='practice' ||
    !['standard','lighter','stretch'].includes(input.challenge))) throw new Error('Invalid practice level');
  if(input.extraTime !== undefined && (input.activityType!=='practice' ||
    ![1,7/6,1.25].includes(input.extraTime))) throw new Error('Invalid practice time allowance');
}
