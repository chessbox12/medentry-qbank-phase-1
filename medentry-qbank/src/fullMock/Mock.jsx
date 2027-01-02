import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Info, Calculator, ArrowLeft, ArrowRight, Eye, EyeOff, Maximize2, Minimize2, X } from 'lucide-react'
import { ReviewPicker } from './ReviewPicker.jsx'
import { sectionNames, Shell, ReviewHeader } from '../components/Shell'
import { ReviewReport } from '../components/ReviewReport'
import {
  ShellAnalyticsIcon, ShellCalendarIcon, ShellChatIcon, ShellCommunityIcon,
  ShellHomeIcon, ShellInterviewsIcon, ShellLearnIcon, ShellLiveTeachingIcon,
  ShellQBankIcon, ShellSkillTrainersIcon, ShellUniversityIcon,
} from '../components/ShellIcons';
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

function attemptDate(timestamp) {
  const time=new Date(timestamp)
  const day=time.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}).replace(/ (\d{4})$/,', $1')
  return day+', '+time.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
}

function ordinal(n) {
  const suffix=n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]??'th')
  return n+suffix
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
    const result=a?.end&&totals(rows,a.answers,oneHit)
    const grade=result&&cognitive(result)
    return <div key={a?.id??'fresh'} className={'mock-row p1-row official'+(history?' p1-history':'')}>
      <div><strong>Full Mock 1</strong><span className="mock-reference">Mock Ref. #E15
        {!history&&<Link className="mock-info" to={route+'/new'} aria-label="Full Mock 1 instructions and untimed practice"><Info size={14} aria-hidden="true"/></Link>}
        {!history&&' · Adapted practice'}</span>
        {history&&<p>{ordinal(list.length-list.indexOf(a))} attempt / {attemptDate(a.created)}</p>}</div>
      <div className="mock-actions">
        {result&&<><span>Overall {grade.points}/{grade.max} · SJ {result.by.SJT.points}/{result.by.SJT.max}</span>
          {history?<Link className="text-button green" to={route+'/'+a.id}>REVIEW</Link>:<CatalogueReview id={a.id}/>}</>}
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
    const s=scope==='Overall'?cognitive(result):result.by[scope]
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

function CatalogueReview({id}) {
  const [open,setOpen]=useState(false)
  const navigate=useNavigate()
  return <>
    <button type="button" className="text-button green" aria-label="Review exam" aria-haspopup="dialog" onClick={()=>setOpen(true)}>REVIEW</button>
    {open&&<Dialog title="Review Attempt" className="mock-review-choice p1-review-choice" close={()=>setOpen(false)}>
      <button type="button" className="p1-close" aria-label="Close review options" onClick={()=>setOpen(false)}><X size={16}/></button>
      <p className="mock-review-advice">Review this attempt to see your results, answers and explanations. The <Link to="/ucat/learn/how-to-gain-the-most-from-your-practice-attempts/1" target="_blank" rel="noopener">guide</Link> explains how to use your results. You can retake the full paper from Full Mocks. Retrying only missed questions is unavailable for this private set.</p>
      <p>What would you like to do?</p>
      <div className="mock-review-actions">
        <button type="button" disabled title="Missed-question retry is unavailable for this private set">RETRY</button>
        <button type="button" onClick={()=>navigate(route+'/'+id)}>REVIEW</button>
      </div>
    </Dialog>}
  </>
}

function Dialog({close,children,title,className='p1-dialog'}) {
  const ref=useRef(null)
  useLayoutEffect(()=>{
    const el=ref.current
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog className={className} ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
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
const reviewFilters={'over-time':'Over-Time',incorrect:'Incorrect',flagged:'Flagged','not-reviewed':'Not yet reviewed'}
const historyPath='/ucat/qbank/history/full-exam'
function cognitive({all,by}) {
  return {points:all.points-by.SJT.points,max:all.max-by.SJT.max}
}

function ReviewNotes({storageKey}) {
  const [saved,setSaved]=useState(()=>{
    try {return localStorage.getItem(storageKey)??''} catch {return null}
  })
  const [note,edit]=useState(saved??'')
  const [failed,fail]=useState(false)
  const field=useRef(null)
  useEffect(()=>{field.current?.focus()},[])
  function save(event) {
    event.preventDefault()
    try {
      if(note.trim())localStorage.setItem(storageKey,note)
      else localStorage.removeItem(storageKey)
      setSaved(note)
      fail(false)
    } catch {fail(true)}
  }
  return <form className="p1-notes" onSubmit={save}>
    <label>My Notes<textarea ref={field} disabled={saved===null} value={note} onChange={e=>edit(e.target.value)}/></label>
    <button className="button primary" disabled={saved===null||saved===note}>{saved?'SAVE NOTE':'ADD NOTE'}</button>
    {failed||saved===null?<span role="alert">Cannot access notes on this device.</span>:saved===note&&saved&&<span role="status">Saved on this device</span>}
  </form>
}

function QuestionReview({a,i,result,visible,show,filter,times}) {
  const key='ucat.full-1.review.'+a.id+'.'
  const [hidden,hide]=useState(()=>{
    try{return sessionStorage.getItem(key+'hidden')==='1'}catch{return false}
  })
  function toggleAnswers() {
    try{sessionStorage.setItem(key+'hidden',hidden?'0':'1')}catch{/* Still works in memory. */}
    hide(!hidden)
  }
  const [report,openReport]=useState(false)
  const [notes,openNotes]=useState(false)
  const [calc,toggle]=useState(false)
  const [modes,setModes]=useState([])
  const [ucat,setUcat]=useState(false)
  const [expanded,expand]=useState(false)
  const screen=useRef(null)
  useEffect(()=>{
    const sync=()=>expand(document.fullscreenElement===screen.current)
    document.addEventListener('fullscreenchange',sync)
    return ()=>document.removeEventListener('fullscreenchange',sync)
  },[])
  async function toggleExpanded() {
    const element=screen.current
    if (!element)return
    if (document.fullscreenElement===element) {
      try { await document.exitFullscreen() } catch { /* Escape also exits native fullscreen. */ }
    } else if (expanded)expand(false)
    else if(document.fullscreenEnabled&&element.requestFullscreen) {
      try { await element.requestFullscreen() } catch { expand(true) }
    } else expand(true)
  }
  const [unseen,setUnseen]=useState([])
  const pane=useRef(null), current=useRef(null)
  const positions=useRef({})
  const q=rows[i]
  function matches(k,next,pending) {
    if(next==='flagged')return a.flags.includes(k)
    if(next==='incorrect')return ['incorrect','unanswered'].includes(result.items[k].state)
    if(next==='not-reviewed')return pending.includes(k)
    if(next==='over-time'){
      const s=sections.indexOf(rows[k].section)
      return times[rows[k].id]>1000*limits[s]/sizes[s]
    }
    return true
  }
  const filtered=(conditions,pending)=>visible.filter(k=>conditions.every(m=>matches(k,m,pending)))
  const pool=filtered(modes,unseen)
  const rail=pool.filter(k=>rows[k].section===q.section)
  const at=pool.indexOf(i)
  // A filter may temporarily move the reader. Only explicit navigation
  // replaces the position to return to when that filter is removed.
  useLayoutEffect(()=>{
    positions.current[q.section]??=i
  },[i,q.section])
  function visit(k) {
    positions.current[rows[k].section]=k
    show(k)
  }
  const move=delta=>{if(at!==-1&&pool[at+delta]!==undefined)visit(pool[at+delta])}
  function switchSection(section,candidates=pool) {
    const inSection=k=>rows[k].section===section
    const saved=positions.current[section]
    const target=candidates.includes(saved)?saved:candidates.find(inSection)??saved??visible.find(inSection)
    if(target!==undefined&&target!==i)show(target)
  }
  function apply(name) {
    const next=!name?[]:modes.includes(name)?modes.filter(m=>m!==name):[...modes,name]
    // Freeze the unread queue until deselected so opening a question
    // doesn't immediately remove it or advance the reader.
    let pending=unseen
    if(next.includes('not-reviewed')&&!modes.includes('not-reviewed')){
      pending=visible.filter(k=>{
        try {return !localStorage.getItem(key+k)}catch{return k!==i}
      })
      setUnseen(pending)
    }
    setModes(next)
    switchSection(q.section,filtered(next,pending))
  }
  const empty=at===-1
  useLayoutEffect(()=>{
    if(empty)return
    if(pane.current)pane.current.scrollTop=0
    current.current?.scrollIntoView({block:'nearest',inline:'nearest'})
    try {localStorage.setItem(key+i,'1')}catch{/* Review remains available without storage. */}
  },[i,empty,key])
  useEffect(()=>{
    function shortcut(e){
      if(e.key==='Escape'&&expanded&&!report&&!calc&&!document.fullscreenElement)expand(false)
      if(report||e.defaultPrevented||!e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||e.isComposing||e.repeat||
        e.target.closest?.('textarea,input:not([type=checkbox]),[contenteditable=true],[role=listbox]'))return
      const letter=(e.code?.replace(/^Key/,'')||e.key).toLowerCase()
      if(!['n','p','c'].includes(letter))return
      e.preventDefault()
      if(letter==='c'&&!empty)toggle(true)
      else if(letter!=='c')move(letter==='n'?1:-1)
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  })
  return <div ref={screen} className={'review-screen p1-review'+(expanded?' review-expanded':'')}>
    <ReviewHeader/>
    <aside className="review-icon-rail" aria-label="Compact navigation"><Link aria-label="Home" to="/"><ShellHomeIcon /></Link><Link aria-label="Calendar" to="/ucat/calendar"><ShellCalendarIcon /></Link><Link aria-label="Chat with Mai" to="/ucat/chatbot"><ShellChatIcon /></Link><Link aria-label="Live Teaching" to="/teaching/classes/bookings"><ShellLiveTeachingIcon /></Link><Link aria-label="Learn" to="/ucat/learn"><ShellLearnIcon /></Link><Link aria-label="QBank" to="/ucat/qbank/practice/subtest"><ShellQBankIcon className="active" /></Link><Link aria-label="Analytics" to="/ucat/analytics/performance"><ShellAnalyticsIcon /></Link><Link aria-label="Skill Trainers" to="/ucat/skill-trainers"><ShellSkillTrainersIcon /></Link><Link aria-label="Interviews" to="/interviews"><ShellInterviewsIcon /></Link><Link aria-label="University Admissions" to="/university-admission/new-guide"><ShellUniversityIcon /></Link><Link aria-label="Community" to="/community"><ShellCommunityIcon /></Link></aside>
    <main className="review-main">
      {!expanded&&<div className="review-heading">
        <div><div className="breadcrumb"><Link to={historyPath}>History</Link> / <Link to={route+'/'+a.id+(filter==='all'?'':'?filter='+filter)}>Exam Review</Link> / Full Mock 1</div>
          <h1>Full Mock 1</h1></div>
        <div className="p1-controls">
          <div className="review-display-group">
            <label className="toggle-control">
              <input type="checkbox" role="switch" aria-label="UCAT View" checked={ucat} onChange={e=>setUcat(e.target.checked)}/>
              <i aria-hidden="true"/>UCAT View
            </label>
            <span aria-hidden="true"/>
            <button className="p1-visibility" onClick={toggleAnswers} aria-pressed={hidden} aria-label={hidden?'Show Answers':'Hide Answers'}>
              {hidden?<EyeOff size={16}/>:<Eye size={16}/>}<span>{hidden?'Show Answers':'Hide Answers'}</span>
            </button>
          </div>
          <ReviewPicker label={sectionNames[q.section]} selected={[q.section]} choose={switchSection}
            options={sections.map(s=>({key:s,label:sectionNames[s],disabled:!visible.some(k=>rows[k].section===s)}))}/>
          <ReviewPicker multiple label={(modes.length===1?'Filter':'Filters')+' ('+modes.length+')'}
            selected={modes} choose={apply} options={Object.entries(reviewFilters).map(([key,label])=>({key,label}))}/>
        </div>
      </div>}
      <div className={'review-questionbar'+(ucat?' review-ucat':'')}>
        <div>{!empty&&<><strong>Question {q.sectionNumber}{!hidden&&' · Time '+displayDuration(times[q.id])}{a.flags.includes(i)?' · Flagged':''}</strong>
          <button aria-label="Open calculator" aria-keyshortcuts="Alt+C" onClick={()=>toggle(!calc)}><Calculator size={17}/></button></>}</div>
        <div>{!empty&&<><button onClick={()=>openNotes(!notes)} aria-expanded={notes}>My Notes</button>
          <button className="report-button" onClick={()=>openReport(true)}>Report</button></>}
          {!expanded&&<button onClick={()=>show(null)}>ALL RESULTS</button>}
          <button type="button" aria-label={expanded?'Exit full screen':'Full screen'} onClick={toggleExpanded}>
            {expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}
          </button></div>
      </div>
      <div className="p1-reading" ref={pane}>
        {filter!=='all'&&<p>Results filter · {filter}</p>}
        {empty?<div role="status"><h2>No Questions Found</h2>No questions were found using the provided criteria.
          <button className="text-button" onClick={()=>apply('')}>Clear filters</button></div>:
          <><Content key={i} q={q} media={media} value={a.answers[i]} review oneHit={oneHit} hideAnswers={hidden}/>
            {notes&&<ReviewNotes key={'note'+i} storageKey={key+i+'.note'}/>}</>}
      </div>
      {!empty&&<nav className="review-pagination scrollable" aria-label="Question navigation">
        <button disabled={at<=0} aria-keyshortcuts="Alt+P" onClick={()=>move(-1)}><ArrowLeft size={16}/>PREV</button>
        <div>{rail.map(k=><button key={k} onClick={()=>visit(k)} ref={i===k?current:null}
          aria-current={i===k?'step':undefined} className={(hidden?'':result.items[k].state)+(i===k?' selected':'')}>{rows[k].sectionNumber}</button>)}</div>
        <button disabled={empty||at===pool.length-1} aria-keyshortcuts="Alt+N" onClick={()=>move(1)}>NEXT<ArrowRight size={16}/></button>
      </nav>}
    </main>
    {report&&<ReviewReport onClose={()=>openReport(false)}/>}
    {calc&&<CalculatorPanel onClose={()=>toggle(false)}/>}
  </div>
}

function ReportTabs({label,items,value,select}) {
  function onKey(e,index){
    const next={ArrowLeft:(index+items.length-1)%items.length,ArrowRight:(index+1)%items.length,Home:0,End:items.length-1}[e.key]
    if(next===undefined||e.altKey||e.ctrlKey||e.metaKey)return
    e.preventDefault()
    select(items[next])
    e.currentTarget.parentElement.children[next].focus()
  }
  return <div className="p1-tabs" role="tablist" aria-label={label}>
    {items.map((s,j)=><button key={s} role="tab" aria-selected={value===s} tabIndex={value===s?0:-1}
      onKeyDown={e=>onKey(e,j)} onClick={()=>select(s)}>{s==='SJT'?'SJ':s}</button>)}
  </div>
}

function Performance({result,times}) {
  const [scopes,setScopes]=useState({})
  const [timing,choose]=useState('VR')
  const [group,groupByUnit]=useState(false)
  const [metric,change]=useState('YOUR SCORE')
  const scope=scopes[metric]??'Overall'
  const select=section=>setScopes(prev=>({...prev,[metric]:section}))
  const grade=scope==='Overall'?cognitive(result):result.by[scope]
  const grouped=group&&timing!=='DM'
  const data=rows.flatMap((row,i)=>row.section===timing?[{row,i,ms:times[row.id]}]:[])
  const hasTiming=data.some(d=>d.ms!==undefined)
  const peak=Math.max(0,...data.map(d=>d.ms??0))
  const units=[]
  for(const d of data){
    if(!grouped||!d.row.groupId||units.at(-1)?.id!==d.row.groupId)
      units.push({id:d.row.groupId,members:[]})
    units.at(-1).members.push(d)
  }
  return <>
    <section className="p1-performance">
      <h2>Performance</h2>
      <ReportTabs label="Performance" items={['YOUR SCORE','PERCENTILE CHART']} value={metric} select={change}/>
      <ReportTabs label="Grade by subtest" items={['Overall',...sections]} value={scope} select={select}/>
      {metric==='YOUR SCORE'?<div className="p1-grade" aria-live="polite">
        <span>Grade</span><strong>{grade.points} / {grade.max}</strong>
        {scope==='Overall'&&<span>Based on cognitive subtests only (VR, DM &amp; QR)</span>}
      </div>:<p role="status">Percentiles require comparison data that is unavailable for private attempts.</p>}
    </section>
    <section className="p1-performance">
      <div className="p1-timing-head"><h2>Timing</h2>
        {timing!=='DM'&&<div className="segmented result-segment" role="group" aria-label="Timing grouping">
          <button aria-pressed={!group} className={!group?'selected':''} onClick={()=>groupByUnit(false)}>QUESTION</button>
          <button aria-pressed={group} className={group?'selected':''} onClick={()=>groupByUnit(true)}>GROUP BY UNIT</button>
        </div>}
      </div>
      <ReportTabs label="Timing by subtest" items={sections} value={timing} select={choose}/>
      {hasTiming?<div className="p1-times">
        <span className="p1-axis">{displayDuration(peak)}</span>
        <div className="p1-bars" aria-label={sectionNames[timing]+' time by question'} role="list" style={{minWidth:data.length*12}}>
          {units.map(({members},u)=><div className={grouped?'p1-unit':''} key={u} style={{flex:members.length}}
            role={grouped?'group':'presentation'} aria-label={grouped?'Unit '+(u+1):undefined}>
            {members.map(({row,i,ms})=>{
              const state=result.items[i].state
              const title='Question '+row.sectionNumber+' · '+state+' · '+displayDuration(ms)
              return <div role="listitem" key={i} className={'p1-bar '+state} aria-label={title} title={title}>
                <span style={{height:(peak ? 100*(ms??0)/peak : 0)+'%'}}/>
                {row.sectionNumber%2===1&&<small>{row.sectionNumber}</small>}
              </div>
            })}
          </div>)}
        </div>
      </div>:<p role="status">Per-question timing is unavailable for this subtest.</p>}
      {hasTiming&&<div className="p1-legend"><span>Correct</span><span>Partially Correct</span><span>Incorrect</span><span>Unanswered</span></div>}
    </section>
  </>
}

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
  useLayoutEffect(()=>{window.scrollTo(0,0)},[i])
  if(q)return <QuestionReview a={a} i={i} result={result} visible={visible} show={show} filter={filter} times={times}/>
  const overall=cognitive(result)
  const grades=[overall,...sections.map(s=>result.by[s])]
  const duration=rows.reduce((sum,row)=>times[row.id]===undefined ? sum : (sum??0)+times[row.id],undefined)
  return <Shell><section className="page-card p1-overview p1-results">
    <div className="breadcrumb"><Link to={historyPath}>History</Link> / Exam Review</div>
    <h1>Full Mock 1</h1><div className="mock-reference">Mock Ref. #E15</div>
    <div className="p1-summary">
      <aside>
        <h2>Attempt Details</h2>
        <p>Date<br/>{attemptDate(a.end)}</p>
        <p>Time Taken<br/><strong>{displayDuration(Number.isSafeInteger(duration)?duration:undefined)}</strong></p>
        <button className="button primary" onClick={()=>{setParams({review:'1'},{replace:true})}}>REVIEW QUESTIONS</button>
        <StartMock>RETAKE</StartMock>
        <Link to={home}>Full Mocks</Link>
      </aside>
      <div>
        <h2>Results Overview</h2>
        <div className="p1-grades"><table><thead><tr><th scope="col">Subtest</th><th scope="col">Overall</th>
          {sections.map(s=><th key={s} scope="col">{sectionNames[s]}</th>)}</tr></thead>
          <tbody><tr><th scope="row">Grade</th>{grades.map((g,j)=><td key={j}>{g.points} / {g.max}</td>)}</tr></tbody>
        </table></div>
        <p>{result.all.correct} correct · {result.all.partial} partial · {result.all.incorrect} incorrect · {result.all.unanswered} unanswered</p>
        <p>{policy}</p>
        <Performance result={result} times={times}/>
      </div>
    </div>
    <label>Show <select value={filter} onChange={e=>select(e.target.value)}>{filters.map(k=><option key={k}>{k}</option>)}</select></label>
    {!visible.length&&<p>No questions match this filter.</p>}
    {sections.map((s,n)=><section key={s}>
      <div className="p1-line"><strong>{sectionNames[s]}</strong><span>{result.by[s].points} / {result.by[s].max} marks</span></div>
      <div className="p1-grid">{visible.filter(k=>rows[k].section===s).map(k=><button key={k}
        className={result.items[k].state} aria-label={s+' '+rows[k].sectionNumber+', '+result.items[k].state}
        title={result.items[k].state} onClick={()=>show(k)}>{k-startAt[n]+1}{a.flags.includes(k)?' ⚑':''}</button>)}</div>
    </section>)}
  </section></Shell>
}
