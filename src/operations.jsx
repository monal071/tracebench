import React,{useState,useEffect,useRef} from 'react'
import {Mail,ShieldCheck,Users,MonitorCheck} from 'lucide-react'
import {api,Modal,ErrorBox,CopyButton,Spinner,fmt} from './ui'

export function Reviewer({close}){
  const [data,set]=useState(null),[busy,wait]=useState(false),[err,fail]=useState('')
  async function update(action){
    wait(true);fail('')
    try{set(await api(action))}
    catch(e){fail(e.message)}
    finally{wait(false)}
  }
  useEffect(()=>{update('reviewer')},[])
  return <Modal title="Reviewer workspace" close={close}>
    <p>Share a separate workspace for a hands-on review. Reviewers can create and run assessments, invite a test candidate by link, and view their own reports.</p>
    <div className="notice"><ShieldCheck/>Access lasts 72 hours and includes 45 AI requests against your configured provider. Your assessments, key and settings stay private.</div>
    {data?.enabled&&<>
      <p>{data.remaining} requests left · Expires {fmt(data.expires)}</p>
      {data.token?<><p>Copy this link now. It is shown only once. Use another browser profile if testing the link yourself.</p>
        <CopyButton value={location.origin+'/#unlock/'+data.token} label="Copy reviewer link"/></>:<p>Revoke the active link before creating another. Revoking ends access to this workspace and its invitations.</p>}
    </>}
    <ErrorBox message={err}/>
    <div className="actions">{busy?<Spinner/>:data?.enabled?<button className="secondary" onClick={()=>update('revoke')}>Revoke reviewer access</button>:data&&<button className="primary" onClick={()=>update('grant')}>Create reviewer link</button>}</div>
  </Modal>
}

export function Dispatch({d,link,act,busy}){
  const [email,change]=useState(''),[reveal,show]=useState(false)
  const subject='Debugging interview · '+d.brief.title
  const message='You are invited to a '+d.context.minutes+' minute JavaScript interview. Open the private link in a desktop browser. Please review the screen sharing and AI notice before starting.\n\n'+link
  return <>
    <div className="row linkbox">
      <input readOnly value={reveal?link:'Private invitation  ••••••••••••••••••••••••'} onFocus={e=>{if(reveal)e.target.select()}} aria-label="Assessment link"/>
      <button className="secondary" onClick={()=>show(!reveal)}>{reveal?'Hide':'Reveal'}</button>
      <CopyButton value={link}/>
    </div>
    <div className="row center" style={{marginBottom:20}}>
      <a className="secondary open-invite" href={link} target="_blank" rel="noreferrer">Open candidate view ↗</a>
      <a className="row open-invite" href={'mailto:?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message)}><Mail size={15}/>Open email draft</a>
    </div>
    {d.delivery?<p className="success">Invitation accepted by the email provider for {d.delivery.to} · {fmt(d.delivery.at)}</p>:d.emailAvailable&&
      <form className="row linkbox" onSubmit={e=>{e.preventDefault();act('email',{to:email.trim()})}}>
        <input type="email" aria-label="Candidate email" placeholder="Candidate email" value={email} required onChange={e=>change(e.target.value)}/>
        <button className="secondary" disabled={!!busy}>{busy?<Spinner/>:<Mail/>}Send invitation</button>
      </form>}
  </>
}

export function Observe({d}){
  const [file,select]=useState(Object.keys(d.files)[0])
  const row=d.runs.at(-1)
  return <div className="card block observe">
    <h2 className="row"><MonitorCheck/>Session activity</h2>
    <p>Updates every 20 seconds. Last contact {fmt(d.lastSeen||d.started,true)}. Screen pixels stay on the candidate’s device.</p>
    <div className="notice">{Date.now()-(d.lastSeen||d.started)>60000?'No recent contact':!d.sharing?'Sharing paused':d.hidden?'Tab hidden':'Sharing active'} · {d.capture?.replaceAll('_',' ')||'No frame check yet'} · {d.edits} saves · {row?row.passed+' / '+row.total+' tests passed':'No runs yet'}</div>
    <div className="tabs">{Object.keys(d.files).map(f=><button key={f} className={file===f?'selected':''} onClick={()=>select(f)}>{f}</button>)}</div>
    <pre className="code-view">{d.files[file]}</pre>
    <h3>Recent events</h3>
    {d.events.slice(-6).reverse().map((e,i)=><div className="event" key={i}><small>{fmt(e.at,true)}</small><span>{e.type.replaceAll('_',' ')}</span><p>{e.info}</p></div>)}
    <details><summary>Interview and assistant transcripts</summary>
      {[...d.chat,...d.assistant].sort((a,b)=>a.at-b.at).map((m,i)=><div className="transcript" key={i}><b>{m.by}</b> · {fmt(m.at,true)}<p>{m.text}</p></div>)}
    </details>
  </div>
}

export function Batch({d}){
  const [names,set]=useState(''),[results,update]=useState([]),[busy,wait]=useState(false),[error,fail]=useState('')
  const stop=useRef(false)
  useEffect(()=>()=>{stop.current=true},[])
  async function run(e){
    e.preventDefault()
    const items=[...new Set(names.split(/\r?\n/).map(s=>s.trim()).filter(Boolean))]
    if(!items.length||items.length>15)return fail('Enter 1 to 15 different candidate labels.')
    stop.current=false;wait(true);update([]);fail('')
    for(const assigned of items){
      if(stop.current)break
      try{
        const result=await api('variation',{id:d.id,assigned})
        update(list=>[...list,{assigned,result}])
      }catch(e){update(list=>[...list,{assigned,error:e.message}]);if(e.status===503)break}
    }
    wait(false)
  }
  return <details className="card block batch">
    <summary><Users size={16}/> Create candidate variations</summary>
    <p>Use one label per line, up to 15. The same role generates a separate brief for each label. Keep this page open until the queue finishes. Reusing a label resumes its existing draft.</p>
    <form onSubmit={run}>
      <textarea placeholder={'Candidate A\nCandidate B'} aria-label="Candidate labels" rows={3} value={names} onChange={e=>set(e.target.value)} maxLength={1400} disabled={busy}/>
      <ErrorBox message={error}/>
      <div className="row"><button className="secondary" disabled={busy}>{busy&&<Spinner/>}Generate variations</button>{busy&&<button type="button" className="plain" onClick={()=>{stop.current=true}}>Stop after current draft</button>}</div>
    </form>
    {results.map(({assigned,result,error})=><div className="transcript" key={assigned}>{assigned} · {error||<a className="open-invite" href={'#assessment/'+result.id}>{result.brief.title} ↗</a>}</div>)}
    <p className="tiny">Each draft needs its own brief approval, code review and validation. No invitations are sent automatically.</p>
  </details>
}
