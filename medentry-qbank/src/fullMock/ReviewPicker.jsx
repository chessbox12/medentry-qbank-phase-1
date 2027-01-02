import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

// Both controls use the same menu. Picking a section closes it, while the
// filter list stays open so several conditions can be applied together.
export function ReviewPicker({label,options,selected,choose,multiple=false}) {
  const id=useId()
  const root=useRef(null)
  const trigger=useRef(null)
  const menu=useRef(null)
  const [cursor,point]=useState(-1)
  const open=cursor>=0
  const enabled=options.filter(item=>!item.disabled)
  function close() {
    point(-1)
    trigger.current?.focus({preventScroll:true})
  }
  function pick(key) {
    choose(key)
    if (!multiple) close()
  }
  useLayoutEffect(()=>{
    if (!open) return
    const outside=e=>{if(!root.current?.contains(e.target))point(-1)}
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside,true)
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside,true)
    }
  },[open])
  useLayoutEffect(()=>{
    if(open)menu.current?.querySelectorAll('button:enabled')[cursor]?.focus({preventScroll:true})
  },[open,cursor])
  function keys(e) {
    if(e.altKey||e.ctrlKey||e.metaKey)return
    const n=enabled.length
    if(!n)return
    switch(e.key) {
      case 'ArrowDown':point((cursor+1)%n);break
      case 'ArrowUp':point(cursor<=0?n-1:cursor-1);break
      case 'Home':if(!open)return;point(0);break
      case 'End':if(!open)return;point(n-1);break
      case 'Escape':if(!open)return;close();break
      case 'Tab':if(open)point(-1);return
      default:return
    }
    e.preventDefault()
    e.stopPropagation()
  }
  return <div className={'p1-picker'+(multiple?' p1-filters':'')} ref={root} onKeyDown={keys}>
    <button type="button" ref={trigger} aria-haspopup="listbox" aria-expanded={open}
      aria-controls={open?id:undefined} onClick={()=>point(open?-1:Math.max(0,enabled.findIndex(x=>selected.includes(x.key))))}>
      <span>{label}</span><ChevronDown size={13} aria-hidden="true"/>
      {multiple&&selected.length>0&&<b aria-hidden="true">{selected.length}</b>}
    </button>
    {open&&<div id={id} ref={menu} role="listbox" aria-label={label} aria-multiselectable={multiple}>
      {options.map(item=>{
        const active=selected.includes(item.key)
        return <button key={item.key} type="button" role="option" aria-selected={active}
          tabIndex={-1} disabled={item.disabled} onFocus={()=>point(enabled.indexOf(item))}
          onClick={()=>pick(item.key)}>
          {item.label}{active&&<Check size={16} aria-hidden="true"/>}
        </button>
      })}
    </div>}
  </div>
}
