export const sections = ['VR', 'DM', 'QR', 'SJT']
export const limits = [1320, 2220, 1560, 1560]
export const sizes = [44, 35, 36, 69]
export const startAt = [0, 44, 79, 115]
const empty = a => a === undefined || (record(a) && !Object.keys(a).length)
const record = a => !!a && typeof a === 'object' && !Array.isArray(a)
function require(ok) { if (!ok) throw new Error('Invalid attempt or marking data') }
export function complete(q, a) {
  return !empty(a) && (!q.statements || q.statements.every(s => Object.hasOwn(a, s.id)))
}
export function validate(q, a) {
  if (a === undefined) return
  if (q.options) return require(q.options.some(o => a === o.id))
  require(record(a))
  for (const [id, choice] of Object.entries(a))
    require(q.statements.find(s => s.id === id)?.choices.includes(choice))
  if (q.renderer === 'sjt-statements') require(new Set(Object.values(a)).size === Object.keys(a).length)
}
export function award(q, a, oneHit) {
  validate(q, a)
  validate(q, q.correct)
  require(complete(q, q.correct))
  const max = q.renderer === 'yesno' ? 2 : 1
  let points = 0
  if (q.renderer === 'sjt-statements') {
    require([0, 0.5].includes(oneHit) && q.statements.length === 2)
    if (complete(q, a)) {
      const hits = q.statements.filter(s => q.correct[s.id] === a[s.id]).length
      points = [0, oneHit, 1][hits]
    }
  } else if (q.renderer === 'yesno') {
    require(q.statements.length === 5)
    const hits = q.statements.filter(s => q.correct[s.id] === a?.[s.id]).length
    points = hits === 5 ? 2 : hits === 4 ? 1 : 0
  } else if (q.renderer === 'sjt') {
    require(q.optionCredit[q.correct] === 1 && q.options.every(o => [0, .5, 1].includes(q.optionCredit[o.id])))
    if (!empty(a)) points = q.optionCredit[a]
  } else {
    require(q.options && ['single', 'tfct', 'table'].includes(q.renderer))
    points = a === q.correct ? 1 : 0
  }
  const state = empty(a) ? 'unanswered' : points === max ? 'correct' : points ? 'partial' : 'incorrect'
  return {points, max, state}
}
export function totals(rows, answers, oneHit) {
  const blank = () => ({points:0, max:0, correct:0, partial:0, incorrect:0, unanswered:0})
  const all = blank(), by = Object.fromEntries(sections.map(s => [s, blank()]))
  const items = rows.map((q,i) => {
    const result = award(q,answers[i],oneHit)
    for (const target of [all,by[q.section]]) {
      target.points += result.points
      target.max += result.max
      target[result.state]++
    }
    return result
  })
  return {all,by,items}
}
export function start(id, timed, now) {
  return {id,timed,created:now,updated:now,end:null,phase:'active',section:0,index:0,
    deadline:timed ? now + limits[0]*1000 : null, began:now, answers:{}, flags:[], revision:0}
}
export function check(rows, a) {
  require(record(a) && /^[a-f0-9-]{36}$/.test(a.id) && typeof a.timed === 'boolean')
  require(Number.isSafeInteger(a.revision) && a.revision >= 0 && Number.isSafeInteger(a.created) && a.created > 0)
  require(Number.isSafeInteger(a.updated) && Number.isSafeInteger(a.began) && a.updated >= a.began && a.began >= a.created)
  require(Number.isInteger(a.section) && sections[a.section] && ['active','break','submitted'].includes(a.phase))
  const from = startAt[a.section], to = from + sizes[a.section]
  require(Number.isInteger(a.index) && a.index >= from && a.index < to)
  require(a.phase === 'submitted' ? a.section === 3 && a.end === a.updated : a.end === null)
  require(a.phase !== 'break' || a.section < 3)
  require(a.deadline === (a.timed && a.phase === 'active' ? a.began + limits[a.section]*1000 : null))
  require(record(a.answers) && Array.isArray(a.flags) && a.flags.every(i => Number.isInteger(i) && i>=0 && i<to))
  require(new Set(a.flags).size === a.flags.length)
  for (const [k,answer] of Object.entries(a.answers)) {
    require(Number.isInteger(+k) && String(+k)===k && +k>=0 && +k<to)
    validate(rows[k],answer)
  }
  return a
}
export function update(rows, a, action, time) {
  check(rows,a)
  if (a.phase === 'submitted') return a
  require(Number.isSafeInteger(time) && action.section === a.section)
  const now = Math.max(time,a.updated)
  const b = {...a,revision:a.revision+1,updated:now}
  if (a.phase === 'break') {
    require(action.type === 'begin')
    b.section++
    b.phase='active'
    b.index=startAt[b.section]
    b.began=now
    b.deadline=a.timed ? now+limits[b.section]*1000 : null
  } else if ((a.deadline !== null && now >= a.deadline) || action.type === 'finish') {
    b.deadline=null
    b.phase = b.section === 3 ? 'submitted' : 'break'
    if (b.phase === 'submitted') b.end=now
  } else if (action.type === 'expire') return a
  else if (action.type === 'go') b.index=action.index
  else if (action.type === 'flag') b.flags=a.flags.includes(a.index) ? a.flags.filter(i=>i!==a.index) : [...a.flags,a.index]
  else if (action.type === 'clear') {
    require(action.index === a.index)
    if (!Object.hasOwn(a.answers,a.index)) return a
    b.answers={...a.answers}
    delete b.answers[a.index]
  }
  else if (action.type === 'answer') {
    require(action.index === a.index)
    const q=rows[a.index]
    let value=action.value
    require(typeof value === 'string')
    if (q.statements) {
      require(q.statements.some(s=>s.id===action.slot))
      value={...a.answers[a.index]}
      if (q.renderer === 'sjt-statements') {
        for (const k of Object.keys(value)) if (value[k]===action.value) delete value[k]
      }
      if (action.value === '') delete value[action.slot]
      else value[action.slot]=action.value
    }
    b.answers={...a.answers}
    if (empty(value)) delete b.answers[a.index]
    else { validate(q,value); b.answers[a.index]=value }
  } else throw new Error('Unknown action')
  return check(rows,b)
}

export function storeFor(storage, version, rows) {
  const name = 'local-full-1:'+version
  // Ranking choices in the source are sentences. Store indices only in the
  // browser and reject stale or invalid indices before restoring a session.
  function translate(a,encode) {
    require(record(a) && record(a.answers))
    const answers={...a.answers}
    for(const [index,value] of Object.entries(answers)) {
      const q=rows[index]
      if(q?.renderer!=='sjt-statements') continue
      require(record(value))
      answers[index]=Object.fromEntries(Object.entries(value).map(([slot,choice])=>{
        const choices=q.statements.find(s=>s.id===slot)?.choices
        require(choices && (encode ? choices.includes(choice) :
          Number.isInteger(choice) && choice>=0 && choice<choices.length))
        return [slot,encode?choices.indexOf(choice):choices[choice]]
      }))
    }
    return {...a,answers}
  }
  function load() {
    const raw=storage.getItem(name)
    if (raw===null) return []
    const list=JSON.parse(raw)
    require(Array.isArray(list) && new Set(list.map(a=>a.id)).size===list.length)
    require(list.slice(1).every(a=>a.phase==='submitted'))
    return list.map(a=>check(rows,translate(a,false)))
  }
  function save(next,previous) {
    const list=load()
    check(rows,next)
    if (!previous) {
      require(!list.length || list[0].phase==='submitted')
      require(!list.some(a=>a.id===next.id) && next.revision===0)
      list.unshift(next)
    } else {
      require(list.length && list[0].id===previous.id && previous.id===next.id &&
        list[0].revision===previous.revision && previous.phase!=='submitted' &&
        next.revision===previous.revision+1 && next.section>=previous.section)
      list[0]=next
    }
    storage.setItem(name,JSON.stringify(list.map(a=>translate(a,true))))
    return next
  }
  return {load,save}
}
