import { describe,expect,it } from 'vitest';
import { adaptPool, checkPracticeOptions, practiceLevel } from '../../src/adaptivePractice.js';
import type { Bootstrap, HistoryItem } from '../../src/types.js';

describe('local practice adaptation',()=>{
  it('changes difficulty within the current category without changing item order inside a passage',()=>{
    const ids=['p1','p2','q1','q2','r1','r2'];
    const lookup=(id:string)=>({groupId:id[0],category:id[0]==='q'?'b':'a',load:id[0]==='r'?15:2});
    expect(adaptPool(ids,'stretch',lookup)).toEqual(['r1','r2','q1','q2','p1','p2']);
    expect(adaptPool(ids,'lighter',lookup)).toEqual(ids);
    expect(adaptPool(ids,undefined,lookup)).toBe(ids);
    expect(adaptPool(ids,'stretch',()=>undefined)).toEqual(ids);
  });
  it('ignores unrelated, invalid and incomplete history and defaults to standard',()=>{
    const record:HistoryItem={id:'one',label:'DM practice',definitionId:null,mode:'untimed',createdAt:'2026-06-12T09:00:00Z',
      updatedAt:'2026-06-12T10:00:00Z',deadline:null,activeStartedAt:null,timingVersion:null,elapsedSeconds:100,
      currentIndex:0,currentSection:0,transitionPending:false,flags:[],lockedSections:[],
      bankVersion:'v',section:'DM',activityType:'practice',status:'submitted',submittedAt:'2026-06-12T10:00:00Z',
      questionIds:{VR:[],DM:['a'],QR:[],SJT:[]},responses:{a:'A'},
      score:{earned:1,possible:1,correct:1,incorrect:0,partial:0,unanswered:0,bySection:{DM:{earned:1,possible:1}}}};
    const data={bankVersion:'v',attempts:[record,{...record,bankVersion:'other'},{...record,status:'active'},
      {...record,score:undefined},{...record,activityType:'subtest'}]} as Bootstrap;
    expect(practiceLevel(data,'DM')).toEqual({questions:1,level:'stretch'});
    expect(practiceLevel(data,'QR')).toEqual({questions:0,level:'standard'});
    expect(()=>checkPracticeOptions({activityType:'full',extraTime:1.25})).toThrow();
    expect(()=>checkPracticeOptions({activityType:'subtest',challenge:'stretch'})).toThrow();
  });
});
