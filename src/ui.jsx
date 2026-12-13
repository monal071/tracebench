import React,{useEffect,useState,useRef} from 'react'
import {ArrowLeft, Check, Copy, LoaderCircle, X, TriangleAlert, Clock3, CircleCheck, ShieldCheck, Code2, MessageSquareText, ChevronRight, Terminal, BookOpen} from 'lucide-react'

export const fmt=(t,short=false)=> t ? new Date(t).toLocaleString('en-IN',short?{hour:'2-digit',minute:'2-digit'}:{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—'
export const duration=(time)=>[Math.floor(time/60),time%60].map(v=>String(v).padStart(2,'0')).join(':')
export function go(route=''){location.hash=route}
export async function api(action,params={}){
  const response=await fetch('/api/assessment',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,...params})})
  const value=await response.json().catch(()=>null)
  if(!response.ok||value===null){
    const error=new Error(value?.error||'The server did not respond. Check your connection and retry.')
    error.status=response.status
    throw error
  }
  return value
}
export function Logo({small=false}){
  return <span className="logo"><img src="/mark.svg" alt="" width={small?26:32} height={small?26:32}/>Tracebench</span>
}
export function Spinner(){return <LoaderCircle className="spin" size={16}/>}
export function Loading({children='Loading workspace…'}){return <div className="loading"><Spinner/>{children}</div>}
export function ErrorBox({message,clear}){
  if(!message)return null
  return <div role="alert" className="error"><TriangleAlert size={17}/><span>{message}</span>{clear&&<button className="icon" aria-label="Dismiss" onClick={clear}><X size={16}/></button>}</div>
}
export function Back({children='Assessments',onClick=()=>go('')}){
  return <button className="plain back" onClick={onClick}><ArrowLeft size={15}/>{children}</button>
}
export function CopyButton({value,label='Copy link'}){
  const [copied,set]=useState(false)
  const [error,setError]=useState(false)
  async function click(){
    try{await navigator.clipboard.writeText(value); set(true);setTimeout(()=>set(false),1900)}
    catch{setError(true)}
  }
  return error?<label>Copy the private link manually<input readOnly value={value} onFocus={e=>e.target.select()}/></label>:
    <button type="button" onClick={click} className="primary">{copied?<Check/>:<Copy/>}{copied?'Copied':label}</button>
}
export function Modal({title,close,children,large}){
  const ref=useRef(null)
  useEffect(()=>{const node=ref.current;node.showModal();return()=>node.close()},[])
  return <dialog className={large?'wide-dialog':''} ref={ref} aria-label={title} onCancel={close}
    onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="dialog-inner">
      <div className="between"><h2>{title}</h2><button className="icon" aria-label="Close" onClick={close}><X/></button></div>
      {children}
    </div>
  </dialog>
}
const labels={draft:'Draft',review:'Code review',validated:'Validated',ready:'Invited',live:'In progress',finished:'Completed',archived:'Archived'}
export function Badge({state}){return <span className={'badge '+state}><i/>{labels[state]||state}</span>}
export function Brief({brief,change}){
  return <div className="brief">
    <h2>{brief.title}</h2><p>{brief.summary}</p>
    <h3>Reported issue</h3><p>{brief.symptom}</p>
    <h3>Function contract</h3><p>{brief.contract}</p>
    <h3>Expected behavior</h3><ol>{brief.rules.map((r,i)=><li key={i}>{r}</li>)}</ol>
    {change&&<div className="scope"><h3>Updated requirement</h3><p>{change}</p></div>}
  </div>
}
export function Guide({close}){
  return <Modal title="How interviews work" close={close}>
    <div className="guide">
      {[[BookOpen,'Start with a role','Enter the job description, skills and a business scenario. Review and edit the AI brief before approval.'],
        [Code2,'Review the exercise','Check the project, both defects, tests and change, then approve it for validation. A new link is for one candidate.'],
        [ShieldCheck,'Run a monitored session','A desktop browser and screen share are required. Only event metadata is kept from screen sharing. The session timer continues if a candidate leaves.'],
        [MessageSquareText,'Review the evidence','The report contains the interview, coaching prompts, code diff and executions. Check the evidence yourself before making decisions.']
      ].map(([Icon,title,info])=><div key={title} className="row start"><span className="tile"><Icon size={18}/></span><div><h3>{title}</h3><p>{info}</p></div></div>)}
    </div>
  </Modal>
}
export function Illustration(){
  return <svg viewBox="0 0 440 322" className="illustration" aria-hidden="true" fill="none">
    <defs>
      <pattern id="dots" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#7972cf" opacity=".36"/></pattern>
      <linearGradient id="win" x2=".9" y2="1"><stop stopColor="#383362"/><stop offset="1" stopColor="#23203f"/></linearGradient>
      <filter id="shadow" x="-40%" y="-40%" width="190%" height="195%"><feDropShadow dx="1" dy="12" stdDeviation="11" floodColor="#302680" floodOpacity=".15"/></filter>
    </defs>
    <rect height="322" width="440" fill="url(#dots)"/>
    <path d="M26 187h42q9 0 9 9v80q0 9 9 9h78M287 31h80q9 0 9 9v65q0 9 9 9h31" stroke="#aaa0ff" strokeWidth="1.6" strokeDasharray="4 5"/>
    <circle cx="26" cy="187" r="4" fill="#9081fa"/><circle cx="416" cy="114" r="4" fill="#9081fa"/>
    <g transform="rotate(-5 219 158)" filter="url(#shadow)">
      <rect x="77" y="60" width="285" height="189" rx="14" fill="url(#win)"/>
      <path d="M77 92h285" stroke="#ffffff" strokeOpacity=".14"/>
      {[0,1,2].map(i=><circle key={i} cx={95+i*11} cy="76" r="3.1" fill={['#ff9d8e','#f8d885','#7ee3c8'][i]}/>)}
      {[['#b49aff',0,47,64],['#8bd7e7',14,70,38],['#ffbd8e',14,42,93],['#b49aff',14,60,30],['#7cdace',29,29,68],['#8bd7e7',14,66,54],['#b49aff',0,24,0]].map(([color,pad,n,w],i)=>
        <g key={i} transform={'translate(99,'+(112+i*18)+')'}>
          <rect width="7" height="4" rx="2" fill="#746d9d"/>
          <rect x={25+pad} width={n} height="5" rx="2.5" fill={color}/>
          <rect x={58+pad+n-25} width={w} height="5" rx="2.5" fill="#e3e1fc" opacity=".8"/>
        </g>)}
    </g>
    <g filter="url(#shadow)" transform="rotate(5 327 226)">
      <rect x="244" y="191" width="145" height="89" rx="11" fill="#fff"/>
      {[0,1,2].map(i=><g key={i} transform={'translate(265,'+(214+i*22)+')'}>
        <circle r="6.8" fill="#D4F6E9"/><path d="M-3 0l2 2 4-4" stroke="#1a9367" strokeWidth="1.7" strokeLinecap="round"/>
        <rect x="16" y="-2.5" rx="2.5" width={65+i*12} height="5" fill="#c4c1dc"/></g>)}
    </g>
    <g filter="url(#shadow)" transform="rotate(7 86 74)">
      <path d="M47 46q0-10 11-10h55q11 0 11 11v34q0 11-11 11H88L70 107V92H58q-11 0-11-11Z" fill="#6757ef"/>
      <path d="M72 58l-7 7 7 7m26-14 7 7-7 7M89 54l-7 22" stroke="white" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"/>
    </g>
    <path d="M358 37v24m-12-12h24M45 218v16m-8-8h16" stroke="#8575ee" strokeWidth="3" strokeLinecap="round"/>
  </svg>
}
