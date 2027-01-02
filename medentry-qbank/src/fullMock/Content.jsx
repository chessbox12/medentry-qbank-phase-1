import { createElement, useEffect, useRef, useState } from 'react'
import { MockQuestionView as QuestionView, mockExamShortcut as examShortcut } from '../pages/Exam'
import { QuestionTable } from '../components/QuestionTable'
import { QuestionText } from '../components/QuestionText'
import { award } from './engine.mjs'

function Media({asset, media, alt}) {
  return <img className="p1-img" src={media[asset.contentDigest]} alt={alt} />
}

function Paragraphs({row, field, media}) {
  const nodes = row.formatting?.[field]
  if (!nodes) return row[field] && <QuestionText block text={row[field]} />
  const images = row.assets.filter(a=>a.view===field&&!a.optionId)
  let next=0
  function render(t,i) {
    if (typeof t==='string') return t
    if (t.kind==='image') return <Media key={i} asset={images[next++]} media={media} alt={field+' figure '+next}/>
    if (!['p','br','ol','ul','li','sup','sub','em','u','strong'].includes(t.kind)) return null
    if (t.kind==='br') return <br key={i}/>
    return createElement(t.kind,{key:i},t.children.map(render))
  }
  return nodes.map(render)
}

function Ranking({q,value={},change}) {
  const drag=useRef(null)
  const [notice,announce]=useState('')
  const items=q.statements[0].choices
  function assign(action,slot) {
    const previous=q.statements.find(s=>s.id!==slot && value[s.id]===action)
    announce(previous ? previous.text+' cleared because you moved the action.' : '')
    change(action,slot)
  }
  return <div className="p1-rank">
    <p>Assign one different action to each position. Select a button or drag an action to its position. Selecting an assigned action again clears it.</p>
    <div className="p1-positions">{q.statements.map(s=><div key={s.id}
      onDragOver={e=>{if(drag.current!==null) e.preventDefault()}}
      onDrop={e=>{e.preventDefault();if(drag.current!==null) assign(items[drag.current],s.id);drag.current=null}}>
      <strong>{s.text}</strong><div>{value[s.id] || 'Drop an action here'}</div>
      {value[s.id]&&<button className="text-button" aria-label={'Clear '+s.text} onClick={()=>assign('',s.id)}>Clear</button>}
    </div>)}</div>
    <div role="status">{notice}</div>
    {items.map((action,i)=><div className="p1-action" role="group" aria-label={action} key={i} draggable
      onDragStart={e=>{drag.current=i;e.dataTransfer.setData('text/plain',String(i))}} onDragEnd={()=>{drag.current=null}}>
      <span>{action}</span>
      {q.statements.map(s=><button key={s.id} aria-pressed={value[s.id]===action}
        onClick={()=>assign(value[s.id]===action?'':action,s.id)}>{s.text}</button>)}
    </div>)}
  </div>
}

function RankingReview({q,value,hideAnswers}) {
  const position=(answers,action)=>q.statements.find(s=>answers?.[s.id]===action)?.text
  return <ol className="p1-actions-review">{q.statements[0].choices.map((action,i)=>
    <li key={i}>{action}
      <div>Your ranking · {position(value,action)||'Not selected'}</div>
      {!hideAnswers&&<div>Correct ranking · {position(q.correct,action)||'Neither'}</div>}
    </li>)}</ol>
}

export function Content({q,media,value,change,attemptId,review=false,oneHit,hideAnswers=false}) {
  const rank=q.renderer==='sjt-statements'
  const custom=rank||q.assets.some(a=>a.role==='question')||review
  useEffect(()=>{
    if (!custom||review) return
    document.querySelectorAll('.exam-body, .p1-inline, .p1-inline .answer-pane').forEach(pane=>{pane.scrollTop=0})
    const keys=e=>examShortcut(e,()=>{})
    window.addEventListener('keydown',keys)
    return ()=>window.removeEventListener('keydown',keys)
  },[custom,review,q.id])
  if (!custom) return <QuestionView attemptId={attemptId} question={q} response={value} onChange={change}/>
  const reveal=review&&!hideAnswers
  const outcome=reveal?award(q,value,oneHit):null
  return <div className={review?'p1-detail':'question-layout p1-inline question-'+q.section.toLowerCase()}>
    <section className={review?'review-content p1-stem':'answer-pane'}>
      <div className="question-stem"><Paragraphs row={q} field="stimulus" media={media}/></div>
      {q.table&&<div className="question-table-wrap"><QuestionTable className="question-table" table={q.table}/></div>}
      <h2><QuestionText text={q.prompt}/></h2>
      {review&&rank&&<RankingReview q={q} value={value} hideAnswers={hideAnswers}/>}
      {q.options?<div className="option-list">{q.options.map(o=>{
        const selected=o.id===value
        const assets=q.assets.filter(a=>a.optionId===o.id&&a.role==='question')
        return <label className={'option-row '+(selected?'selected ':'')+(reveal&&q.correct===o.id?'p1-right':'')} key={o.id}>
          {!review&&<input name={q.id} type="radio" checked={selected} aria-keyshortcuts={o.id} onChange={()=>change(o.id)}/>}
          <span className="option-letter">{o.id}.</span>
          <span><QuestionText text={o.text}/>{assets.map((a,j)=><Media asset={a} key={j} media={media} alt={'Option '+o.id}/>)}
            {reveal&&<strong className="p1-tag">{selected?'Your choice   ':''}{o.id===q.correct?'Correct answer':q.optionCredit?.[o.id]===.5?'Half credit':''}</strong>}
          </span></label>
      })}</div>:review?q.statements.map(s=><div className="p1-statement" key={s.id}>
          <strong>{s.text}</strong><p>Your answer · {value?.[s.id]||'Unanswered'}</p>
          {reveal&&<><p>Correct answer · {q.correct[s.id]}</p>
          <QuestionText block text={q.statementExplanations[s.id]}/></>}
        </div>):<Ranking key={q.id} q={q} value={value} change={change}/>}
      {reveal&&<section className="p1-explain">
        <h3>{outcome.state.toUpperCase()} · {outcome.points} / {outcome.max}</h3>
        <Paragraphs row={q} field="explanation" media={media}/>
        {rank&&<p>Ranking credit requires both positions to be filled with different actions. One correct position earns {oneHit} out of 1.</p>}
        {q.renderer==='yesno'&&<p>Five correct statements earn 2 marks. Four earn 1 mark. Three or fewer earn 0.</p>}
      </section>}
    </section>
  </div>
}
