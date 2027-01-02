import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Info } from 'lucide-react'
import { sectionNames, Shell } from '../components/Shell'
import { Brand } from '../components/Brand'
import { CalculatorPanel } from '../components/CalculatorPanel'
import { QuestionTiming, useQuestionTiming } from '../components/QuestionTiming'
import { readDurations, displayDuration } from '../questionTiming'
import { practiceClocks } from '../../server/practice-clock'
import { ExamArrowLeftIcon, ExamArrowRightIcon, ExamCalculatorIcon, ExamFlagIcon, ExamNavigatorIcon } from '../components/ExamIcons'
import { Content } from './Content.jsx'
import { sections, sizes, startAt, limits, storeFor, totals, start, update, complete } from './engine.mjs'
import { rows, media, version, oneHit, policy, usePack } from './pack'

const home='/ucat/qbank/full-exam-mocks', route='/private/full-1'
const clocks=practiceClocks()
function clock(a) {return Math.max(a.updated,clocks.now(a.id+'-'+a.section))}
function store(){return storeFor(window.localStorage,version,rows)}
function read() {
  if (!rows) return []
  try {return store().load()} catch {return null}
}
function elapsed(n) {
  const s=Math.max(0,Math.ceil(n/1000))
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
const progressError='Local progress could not be read or saved. Check browser storage, then reload this page. The previous save has been kept.'
function useAttempts() {
  const pack=usePack()
  const [latest,set]=useState(()=>({pack,list:read()}))
  const list=latest.pack===pack?latest.list:read()
  useEffect(()=>{
    const refresh=()=>set({pack,list:read()})
    window.addEventListener('storage',refresh)
    window.addEventListener('pageshow',refresh)
    return ()=>{window.removeEventListener('storage',refresh);window.removeEventListener('pageshow',refresh)}
  },[pack])
  return list
}
// Start only on a deliberate activation. Reopening a URL or remounting the
// catalogue must never create another attempt or reset a running deadline.
function StartMock({children,timed=true,className='button outline',replace=false}) {
  const navigate=useNavigate()
  const [error,fail]=useState(false)
  function enter() {
    try {
      const db=store()
      const saved=db.load().find(a=>!a.end)
      const attempt=saved??db.save(start(crypto.randomUUID(),timed,Date.now()))
      navigate(route+'/'+attempt.id,{replace})
    } catch {fail(true)}
  }
  return <><button type="button" className={className} onClick={enter}>{children}</button>
    {error&&<span role="alert">{progressError}</span>}</>
}

export function PrivateRow({filter='all',history=false,empty=null}) {
  const list=useAttempts()
  if (!list) return <p role="alert">{progressError}</p>
  const current=list.find(a=>!a.end), past=list.filter(a=>a.end)
  if (history && !list.length) return empty
  const visible=history?list:[filter==='attempted'?past[0]:current??past[0]]
  if ((filter==='continue'&&!current)||(filter==='attempted'&&!past.length)||(filter==='unattempted'&&list.length))
    return empty?<div className="mock-filter-empty" role="status">No exam mocks found</div>:null
  return visible.map(a=>{
    const result=a?.end&&totals(rows,a.answers,oneHit).all
    return <div key={a?.id??'fresh'} className="mock-row p1-row official">
      <div><strong>Full Mock 1</strong><span className="mock-reference">Mock Ref. #E15
        {!history&&<Link className="mock-info" to={route+'/new'} aria-label="Full Mock 1 instructions and untimed practice"><Info size={14} aria-hidden="true"/></Link>}
        {a?' · '+new Date(a.created).toLocaleString():''}</span></div>
      <div className="mock-actions">
        {result&&<><span>Raw marks {result.points}/{result.max}</span><Link className="text-button green" to={route+'/'+a.id}>REVIEW</Link></>}
        {a&&!a.end?<Link className="button outline" to={route+'/'+a.id}>CONTINUE</Link>:
        !history&&!current&&<StartMock>{a?'RETAKE':'ATTEMPT'}</StartMock>}
        {!history&&past.length>0&&<Link className="text-button" to="/ucat/qbank/history/full-exam">History</Link>}
      </div></div>
  })
}

export function PrivateLaunch() {
  const list=useAttempts()
  if (!list) return <p role="alert">{progressError}</p>
  const current=list.find(a=>!a.end)
  return current?<Link className="button primary p1-launch" to={route+'/'+current.id}>CONTINUE FULL MOCK 1</Link>:
    <StartMock className="button primary p1-launch">{list.length?'RETAKE':'START'} FULL MOCK 1</StartMock>
}

export function usePrivatePoints(enabled,scope) {
  const list=useAttempts()
  return useMemo(()=>!enabled||!list?[]:list.filter(a=>a.end).map(a=>{
    const result=totals(rows,a.answers,oneHit)
    const s=scope==='Overall'?result.all:result.by[scope]
    return {id:a.id,submitted:a.end,earned:s.points,possible:s.max}
  }),[list,enabled,scope])
}

function Setup({active}) {
  return <Shell><main className="page-card p1-overview">
    <Link to={home}>‹ Full Mocks</Link><h1>Full Mock 1</h1>
    <p>184 questions · 111 minutes of test time · Private practice</p>
    <p>This reviewed set includes 137 edited questions, 45 reconstructions and 2 replacements. Explanations have been rewritten for practice.</p>
    <p>Review all four sections after submitting. For a retake, return to Full Mocks. Previous results stay in History.</p>
    {sections.map((s,i)=><div className="p1-line" key={s}><strong>{sectionNames[s]}</strong><span>{sizes[i]} questions · {limits[i]/60} min</span></div>)}
    <p>Each section locks when you finish it. In timed mode the clock keeps running after you exit. Your answers are saved in this browser. Start each next section when ready.</p>
    <p>Five correct Yes/No statements earn 2 marks and four earn 1. SJT ratings can earn half credit. {policy}</p>
    <p>This adapted mock reports raw practice marks only.</p>
    {active?<Link className="button primary" to={route+'/'+active.id}>Continue saved attempt</Link>:<div className="p1-buttons">
      <StartMock className="button primary" replace>START TIMED</StartMock>
      <StartMock timed={false} replace>START UNTIMED</StartMock></div>}
  </main></Shell>
}

export function SessionRoute() {
  const {attempt}=useParams()
  return <LoadedMock key={attempt} attempt={attempt}/>
}
function LoadedMock({attempt}) {
  const list=useAttempts()
  if (list && attempt==='new') return <Setup active={list.find(a=>!a.end)}/>
  const a=list?.find(item=>item.id===attempt)
  if (!a) return <div className="center-message"><p role="alert">{list?'Attempt unavailable in this browser.':progressError}</p><Link to={home}>Full Mocks</Link></div>
  return <Session key={a.id+'-'+a.revision} saved={a}/>
}

function Session({saved}) {
  const [a,set]=useState(saved)
  const [error,fail]=useState(false)
  const state=useRef(a)
  function send(action) {
    try {
      const prev=state.current
      if (prev.section!==a.section||prev.phase!==a.phase||prev.index!==a.index) return
      const next=update(rows,prev,{...action,section:a.section},clock(prev))
      if (next!==prev) {
        state.current=store().save(next,prev)
        set(next)
      }
    } catch {fail(true)}
  }
  if (error) return <div className="center-message"><p role="alert">{progressError} Another tab may have updated this attempt.</p>
    <button className="button primary" onClick={()=>location.reload()}>RELOAD</button></div>
  if (a.phase==='submitted') return <Results a={a}/>
  if (a.phase==='break') return <div className="transition-screen"><Brand/><main className="transition-card">
    <span>SECTION COMPLETE</span><h1>{sectionNames[sections[a.section]]}</h1><p>Your answers are locked.</p>
    <div className="transition-next">Next section<h2>{sectionNames[sections[a.section+1]]}</h2>
      <p>{sizes[a.section+1]} questions · {a.timed?limits[a.section+1]/60+' minutes':'Untimed'}</p></div>
    <button className="button primary" onClick={()=>send({type:'begin'})}>START NEXT SECTION</button>
    <p><Link to={home}>Save and exit</Link></p></main></div>
  return <Player a={a} send={send}/>
}

function Dialog({close,children,title}) {
  const ref=useRef(null)
  useLayoutEffect(()=>{
    const el=ref.current
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog className="p1-dialog" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
    <h2>{title}</h2>{children}
  </dialog>
}
// Persist offsets only. Keep shared passages independent of the changing
// question and exclude controls whose labels change as answers are edited.
function markedRange(pane,start,end) {
  if (!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start) return
  const walker=document.createTreeWalker(pane,NodeFilter.SHOW_TEXT)
  const range=document.createRange()
  let offset=0
  for (let node=walker.nextNode();node;node=walker.nextNode()) {
    const next=offset+node.length
    if (start>=offset&&start<next) range.setStart(node,start-offset)
    if (end<=next) {
      range.setEnd(node,end-offset)
      return range
    }
    offset=next
  }
}

function Markers({attempt,q}) {
  const [hint,notify]=useState('')
  const [count,setCount]=useState(0)
  const panes=useRef([])
  const supported=globalThis.CSS?.highlights && typeof Highlight==='function'
  function paint() {
    const ranges=panes.current.flatMap(({pane,marks})=>marks.map(pair=>markedRange(pane,...pair))).filter(Boolean)
    CSS.highlights.set('mock-one-marker',new Highlight(...ranges))
    setCount(ranges.length)
  }
  useLayoutEffect(()=>{
    if (!supported) return
    const prefix='mock-one:marks:'+attempt+':'+q.section+':'
    panes.current=[]
    for (const [selector,id] of [
      ['.stimulus-pane, .answer-pane > .question-stem','passage:'+(q.groupId||q.id)],
      ['.answer-pane > h2','prompt:'+q.id]
    ]) {
      const pane=document.querySelector('.exam-body '+selector)
      if (!pane) continue
      const key=prefix+id
      let marks=[]
      try {
        const saved=JSON.parse(localStorage.getItem(key))
        if (Array.isArray(saved)) marks=saved.filter(p=>Array.isArray(p)&&p.length===2).slice(-100)
      } catch {notify('Saved highlights could not be read.')}
      panes.current.push({pane,key,marks})
    }
    paint()
    return ()=>{CSS.highlights.delete('mock-one-marker')}
  },[attempt,q,supported])
  if (!supported) return null
  function save(entry,marks) {
    entry.marks=marks
    try {
      if (marks.length) localStorage.setItem(entry.key,JSON.stringify(marks))
      else localStorage.removeItem(entry.key)
    } catch {notify('Highlight changes could not be saved.')}
  }
  function mark() {
    const selected=window.getSelection()
    const range=selected?.rangeCount && selected.getRangeAt(0)
    const entry=range&&!range.collapsed&&panes.current.find(x=>x.pane.contains(range.commonAncestorContainer))
    if (!entry) return notify('Select text in the passage or question, then press Highlight.')
    const before=document.createRange()
    before.selectNodeContents(entry.pane)
    before.setEnd(range.startContainer,range.startOffset)
    const start=before.toString().length,end=start+range.toString().length
    notify('')
    if (end>start&&!entry.marks.some(([a,b])=>a===start&&b===end)) {
      if (entry.marks.length>=100) return notify('Clear highlights to add more.')
      save(entry,[...entry.marks,[start,end]])
    }
    selected.removeAllRanges()
    paint()
  }
  function clear() {
    notify('')
    panes.current.forEach(entry=>save(entry,[]))
    paint()
  }
  return <>
    <button type="button" onMouseDown={e=>e.preventDefault()} onClick={mark}
      title="Highlight selected passage or question text">Highlight</button>
    <button type="button" disabled={!count} aria-label="Clear visible highlights" title="Clear visible highlights" onClick={clear}>Erase</button>
    {hint&&<button type="button" className="p1-hint" onClick={()=>notify('')}><span role="status">{hint}</span> ×</button>}
  </>
}

function Player({a,send}) {
  const [now,tick]=useState(()=>clock(a))
  const [dialog,open]=useState('')
  const [calc,toggle]=useState(false)
  const [report,setReport]=useState(false)
  const [filter,select]=useState('all')
  const sec=sections[a.section], q=rows[a.index], base=startAt[a.section], current=a.index-base
  const slice=rows.slice(base,base+sizes[a.section])
  const ids=slice.map(x=>x.id)
  const incomplete=slice.filter((x,i)=>!complete(x,a.answers[i+base])).length
  const wall=useRef(null)
  wall.current=()=>clock(a)
  const checkpoint=useQuestionTiming(a.id,q.id,a.deadline,true,wall)
  const expired=a.timed && now>=a.deadline
  useEffect(()=>{
    const sync=()=>tick(clock(a))
    sync()
    const timer=setInterval(sync,250)
    window.addEventListener('focus',sync)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',sync)}
  },[a])
  useEffect(()=>{if (expired) send({type:'expire'})},[expired])
  const move=i=>{open('');send({type:'go',index:base+i})}
  const close=()=>open('')
  const final=a.section===3
  const end=final?'SUBMIT MOCK':'END SECTION'
  if (expired) return <p role="status">Locking section…</p>
  return <div className="exam-screen">
    <header className="exam-header">
      <div className="exam-title">Full Mock 1 · {sectionNames[sec]}</div>
      <div className="exam-status"><span className="exam-timer" role="timer">{a.timed?'Time remaining '+elapsed(a.deadline-now):'Time elapsed '+elapsed(now-a.began)}</span><span>{current+1} of {slice.length}</span></div>
    </header>
    <div className="exam-toolbar">
      <button aria-keyshortcuts="Alt+C" onClick={()=>toggle(!calc)}><ExamCalculatorIcon className="exam-glyph exam-calculator-icon"/> Calculator</button>
      <Markers key={q.id} q={q} attempt={a.id}/>
      <button type="button" className="p1-clear" disabled={!Object.hasOwn(a.answers,a.index)}
        aria-label="Clear answer for this question" onClick={()=>send({type:'clear',index:a.index})}>
        {q.statements?'Clear responses':'Clear answer'}
      </button>
      <button aria-keyshortcuts="Alt+F" aria-pressed={a.flags.includes(a.index)} className={a.flags.includes(a.index)?'active':''} onClick={()=>send({type:'flag'})}><ExamFlagIcon className="exam-glyph exam-flag-icon"/> Flag for review</button>
    </div>
    <main className="exam-body">
      <Content key={q.groupId || q.id} q={q} value={a.answers[a.index]} media={media}
        change={(value,slot)=>send({type:'answer',value,slot,index:a.index})} attemptId={a.id}/>
    </main>
    <QuestionTiming id={a.id} ids={ids} current={current} section={sec} jump={move} question={q.id} checkpoint={checkpoint} reportOpen={report} setReportOpen={setReport}/>
    <footer className="exam-footer">
      <button className="exit-button" onClick={()=>open('exit')}>Save and exit</button>
      <div>
        <button aria-keyshortcuts="Alt+P" disabled={!current} onClick={()=>move(current-1)}><ExamArrowLeftIcon className="exam-glyph exam-arrow-icon"/> Previous</button>
        <button className="navigator-button" aria-keyshortcuts="Alt+V" onClick={()=>{select('all');open('nav')}}><ExamNavigatorIcon className="exam-glyph exam-navigator-icon"/> Navigator</button>
        <button className="next-button" aria-keyshortcuts="Alt+N" onClick={()=>current+1<slice.length?move(current+1):(select('all'),open('nav'))}>Next <ExamArrowRightIcon className="exam-glyph exam-arrow-icon"/></button>
      </div>
    </footer>
    {calc&&<CalculatorPanel onClose={()=>toggle(false)}/>}
    {dialog==='nav'&&<Dialog title="Question Navigator" close={close}>
      <div className="p1-buttons">{['all','incomplete','flagged'].map(k=><button className={'button '+(filter===k?'primary':'outline')} key={k} onClick={()=>select(k)}>{k.toUpperCase()}</button>)}</div>
      <p>{incomplete} incomplete · {slice.length-incomplete} answered</p>
      <div className="p1-grid">{slice.map((x,i)=>{
        const flag=a.flags.includes(base+i), done=complete(x,a.answers[base+i])
        if ((filter==='flagged'&&!flag)||(filter==='incomplete'&&done)) return null
        return <button key={x.id} aria-current={current===i?'page':undefined} className={done?'correct':''}
          aria-label={'Question '+(i+1)+(done?', answered':', incomplete')+(flag?', flagged':'')} onClick={()=>move(i)}>{i+1}{flag?' ⚑':''}</button>
      })}</div><div className="p1-buttons"><button className="button outline" onClick={close}>CLOSE</button>
      <button className="button primary" onClick={()=>open('finish')}>{end}</button></div>
    </Dialog>}
    {dialog==='finish'&&<Dialog title={final?'Submit Full Mock 1?':'End section?'} close={close}>
      <p>{incomplete} incomplete. Your responses in this section will be locked.</p>
      <div className="p1-buttons"><button className="button outline" onClick={()=>open('nav')}>BACK</button>
        <button className="button primary" onClick={()=>send({type:'finish'})}>{end}</button></div></Dialog>}
    {dialog==='exit'&&<Dialog title="Save and exit?" close={close}>
      <p>Your progress is saved on this device.{a.timed?' The section timer will keep running.':''}</p>
      <div className="p1-buttons"><button className="button outline" onClick={close}>CONTINUE</button><Link className="button primary" to={home}>SAVE AND EXIT</Link></div></Dialog>}
  </div>
}

const filters=['all','correct','partial','incorrect','unanswered','flagged']
function Results({a}) {
  const result=useMemo(()=>totals(rows,a.answers,oneHit),[a])
  const [params,setParams]=useSearchParams()
  const filter=filters.includes(params.get('filter'))?params.get('filter'):'all'
  const visible=rows.map((x,k)=>k).filter(k=>filter==='all'||filter===result.items[k].state||(filter==='flagged'&&a.flags.includes(k)))
  const requested=params.get('review')
  const i=/^[1-9]\d{0,2}$/.test(requested)&&visible.includes(Number(requested)-1)?Number(requested)-1:null
  const select=next=>setParams(next==='all'?{}:{filter:next},{replace:true})
  const show=index=>setParams({...filter==='all'?{}:{filter},...index===null?{}:{review:String(index+1)}},{replace:true})
  const times=readDurations(a.id)
  const q=rows[i]
  // Some browsers return a promise from scrollTo. React effect cleanup
  // must be a function or undefined when a result opens or changes.
  useLayoutEffect(()=>{ window.scrollTo(0,0) },[i])
  return <Shell><main className="page-card p1-overview">
    <Link to={home}>‹ Full Mocks</Link><h1>Full Mock 1 · {q?'Review':'Results'}</h1>
    {q?<><div className="p1-buttons">
      <button className="button outline" onClick={()=>show(null)}>ALL RESULTS</button>
      <button className="button outline" disabled={visible.indexOf(i)<=0} onClick={()=>show(visible[visible.indexOf(i)-1])}>PREVIOUS</button>
      <button className="button primary" disabled={visible.indexOf(i)>=visible.length-1} onClick={()=>show(visible[visible.indexOf(i)+1])}>NEXT</button>
    </div><p>{sectionNames[q.section]} · Question {q.sectionNumber} · Time {displayDuration(times[q.id])}{a.flags.includes(i)?' · Flagged':''}</p>
    <Content key={i} q={q} media={media} value={a.answers[i]} review oneHit={oneHit}/></>:<>
      <h2>{result.all.points} / {result.all.max} raw marks</h2>
      <p>{result.all.correct} correct · {result.all.partial} partial · {result.all.incorrect} incorrect · {result.all.unanswered} unanswered</p>
      <p>{policy} Select a question to review your answer and explanation.</p>
      <label>Show <select value={filter} onChange={e=>select(e.target.value)}>{filters.map(k=><option key={k}>{k}</option>)}</select></label>
      {!visible.length&&<p>No questions match this filter.</p>}
      {sections.map((s,n)=><section key={s}>
        <div className="p1-line"><strong>{sectionNames[s]}</strong><span>{result.by[s].points} / {result.by[s].max} marks</span></div>
        <div className="p1-grid">{visible.filter(k=>rows[k].section===s).map(k=><button key={k}
          className={result.items[k].state} aria-label={s+' '+rows[k].sectionNumber+', '+result.items[k].state}
          title={result.items[k].state} onClick={()=>show(k)}>{k-startAt[n]+1}{a.flags.includes(k)?' ⚑':''}</button>)}</div>
      </section>)}
      <StartMock>RETAKE</StartMock>
    </>}
  </main></Shell>
}
