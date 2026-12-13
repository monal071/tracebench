import {observeMarker} from './monitor'
import Trial from './trial'
import React,{useState,useEffect,useRef,lazy,Suspense} from 'react'
import {BookOpen, Bot, Check, ChevronRight, CircleCheck, Clock3, Code2, FileText, LockKeyhole, MessageSquareText, Monitor, MonitorUp, Play, RefreshCw, Send, ShieldCheck, Sparkles, Terminal, Timer, X} from 'lucide-react'
import {api,Logo,Loading,ErrorBox,Spinner,Brief,Modal,fmt,duration} from './ui'
import {RunDetails} from './report'
const Editor=lazy(()=>import('./editor'))
const names={candidate:'You',manager:'Engineering Manager',architect:'Senior Architect',coach:'Assistant',system:'Session'}
const initials={candidate:'You',manager:'EM',architect:'SA',coach:'AI',system:'•'}

function Chat({coach=false,items,send,busy,paste}){
  const area=useRef(null),[value,set]=useState('')
  const [to,choose]=useState('architect')
  const max=coach?650:1200
  useEffect(()=>{if(area.current)area.current.scrollTop=area.current.scrollHeight},[items.length,busy])
  async function submit(e){
    e?.preventDefault()
    if(!value.trim()||busy)return
    const text=value.trim()
    set('')
    if(!await send(text,to))set(v=>v||text)
  }
  return <section className={'pane chat-pane '+(coach?'coach':'interview')}>
    <div className="panel-title">
      <span>{coach?<Sparkles/>:<MessageSquareText/>}{coach?'Coding assistant':'Interview'}</span>
      {coach?<small><ShieldCheck size={13}/>Guided</small>:<small className="live-dot">Live</small>}
    </div>
    <div className="messages" ref={area} aria-live="polite">
      {!items.length&&coach&&<div className="coach-empty"><Bot size={21}/><b>Ask about one issue</b>
        <p>Share what you expected and what you tried. Full solutions and bulk code pastes are blocked. Prompts are logged.</p></div>}
      {items.map((m,i)=><div key={i} className={'msg '+m.by+(m.scope?' changed':'')}>
        <div className="sender"><b>{initials[m.by]}</b><strong>{m.scope?'Scope change':names[m.by]}{m.to&&' → '+initials[m.to]}</strong><small>{fmt(m.at,true)}</small></div>
        <p>{m.text}</p>{m.flag&&<small>Request blocked</small>}
      </div>)}
      {busy&&<div className="row muted"><Spinner/>{coach?'Thinking…':'Waiting for interviewer…'}</div>}
    </div>
    {!coach&&<div className="recipient"><span>Reply to</span>{['architect','manager'].map(k=><button key={k} aria-pressed={to===k} onClick={()=>choose(k)}>{k==='manager'?'Manager':'Architect'}</button>)}</div>}
    <form className="composer" onSubmit={submit}>
      <textarea rows={2} maxLength={max} value={value} onChange={e=>set(e.target.value)}
        onPaste={coach?paste:undefined} onDrop={coach?paste:undefined}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing)submit(e)}}
        aria-label={coach?'Ask the assistant':'Interview response'}
        placeholder={coach?'Ask for guidance…':'Explain your thinking…'}/>
      <button className="primary square" disabled={!value.trim()||busy} aria-label={coach?'Send prompt':'Send response'}><Send/></button>
    </form>
  </section>
}
function Start({session,connect,waiting,error}){
  const [name,setName]=useState(''),[consent,agree]=useState(false)
  const resume=session.state==='live'
  return <div className="entry-page">
    <header className="simple-head"><Logo/><span>Candidate assessment</span></header>
    <main className="entry-center"><section className="card onboarding">
      <div className="kicker">DEBUGGING INTERVIEW</div>
      <h1>{session.title}</h1>
      <div className="row meta"><Clock3/>{session.minutes} minutes <Code2/>JavaScript <Monitor/>Desktop</div>
      <hr/>
      <h2>{resume?'Resume your interview':'Before you begin'}</h2>
      <p>{resume?'Your timer is still running. Share your screen again to return to your saved work.':'Inspect a project, run its tests and explain your decisions to two AI interviewers. A requirement will change during the session.'}</p>
      <div className="notice row start"><ShieldCheck/><div><b>Screen sharing is required</b>
        <p>Please share this tab. A local check looks for a small colored marker on a shared browser tab. No images leave your device. Your manager can see your code and activity as you work. We log sharing, marker checks, focus, tab switches, code copy sizes, paste attempts, runs and chats. AI processes assessment content for review.</p></div></div>
      <form onSubmit={e=>{e.preventDefault();connect(name)}}>
        {!resume&&<label>Your name<input value={name} autoComplete="name" placeholder="Full name" onChange={e=>setName(e.target.value)} required minLength={2} maxLength={90}/></label>}
        <label className="checklabel"><input type="checkbox" checked={consent} onChange={e=>agree(e.target.checked)}/>I agree to the monitoring and AI processing described above.</label>
        <ErrorBox message={error}/>
        <button className="primary full" disabled={waiting||!consent||(!resume&&name.trim().length<2)}>{waiting?<Spinner/>:<MonitorUp/>}Share screen & {resume?'resume':'start'}</button>
        <p className="tiny center">{resume?'Resume in the same browser.':'Your timer starts after sharing begins. Use this browser to resume.'}</p>
      </form>
    </section></main>
  </div>
}
export function Room({id,invite}){
  const [session,update]=useState(null),[error,fail]=useState(''),[waiting,wait]=useState(false)
  const [sharing,share]=useState(false),[busy,work]=useState(''),[left,tick]=useState(0)
  const [modal,show]=useState(''),[saved,save]=useState('Saved'),[tab,select]=useState(0)
  const [warn,alertUser]=useState(''),[running,enter]=useState(false)
  const [newScope,showChange]=useState(false)
  const cur=useRef(null),files=useRef({}),stream=useRef(null),timer=useRef(null),dirty=useRef(false)
  const queue=useRef(Promise.resolve()),pending=useRef([]),offset=useRef(0),finished=useRef(false)
  const expiryAttempt=useRef(0),active=useRef(false),revision=useRef(0)
  const marker=useRef(null)
  useEffect(()=>{
    if(sharing&&running&&!session?.preview)return observeMarker(stream.current,marker.current,track)
  },[sharing,running,session?.preview])
  function stop(){
    const old=stream.current;stream.current=null
    old?.getTracks().forEach(t=>t.stop())
  }
  function accept(next){
    if(!cur.current?.changed&&next.changed){showChange(true);show('')}
    if(next.preview&&next.state==='live'&&!active.current){
      files.current={...next.files}
      active.current=true;enter(true);share(true)
    }
    cur.current=next;update(next)
    offset.current=next.now-Date.now()
    if(next.deadline)tick(Math.max(0,Math.ceil((next.deadline-next.now)/1000)))
    if(next.state==='finished'){
      finished.current=true;active.current=false;stop();share(false);enter(false);show('')
    }
  }
  const refresh=()=>{fail('');api('room',{id,invite}).then(accept).catch(e=>fail(e.message))}
  useEffect(()=>{refresh();return()=>{active.current=false;stop();clearTimeout(timer.current)}},[])
  function task(action,params={}){
    async function request(){
      if(finished.current)return true
      const at=revision.current
      const sendFiles=active.current&&(dirty.current||['finish','run'].includes(action))
      const events=pending.current.splice(0,24)
      if(action!=='sync')work(action)
      if(sendFiles)save('Saving…')
      try{
        const result=await api(action,{id,invite,...params,events,files:sendFiles?{...files.current}:undefined})
        if(at===revision.current&&sendFiles){dirty.current=false;save('Saved')}
        accept(result);fail('')
        return true
      }catch(e){
        pending.current.unshift(...events)
        if(sendFiles)save('Unsaved')
        fail(e.message)
        return false
      }finally{if(action!=='sync')work('')}
    }
    const run=queue.current.then(request,request)
    queue.current=run
    return run
  }
  function track(type,size){
    pending.current.push({type,size})
    if(active.current)task('sync')
  }
  async function connect(name){
    wait(true);fail('')
    try{
      if(!navigator.mediaDevices?.getDisplayMedia)throw Error('Use an up-to-date desktop browser with screen sharing on an HTTPS connection.')
      const media=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false,preferCurrentTab:true,selfBrowserSurface:"include"})
      const video=media.getVideoTracks()[0]
      if(!video||video.readyState!=='live'){media.getTracks().forEach(t=>t.stop());throw Error('Screen sharing did not start. Try again.')}
      stop();stream.current=media
      video.onended=()=>{if(stream.current!==media)return;share(false);show('');track('sharing_stopped')}
      video.onmute=()=>{if(stream.current===media){share(false);show('');track('screen_muted')}}
      video.onunmute=()=>{if(stream.current===media){share(true);track('screen_unmuted')}}
      if(cur.current.state==='ready'){
        const opened=await api('start',{id,invite,name,consent:true,surface:video.getSettings().displaySurface})
        accept(opened)
      }else{
        pending.current.push({type:'sharing_resumed'})
        if(!await task('sync')){stop();return}
      }
      if(finished.current){stop();return}
      if(!active.current){
        files.current={...cur.current.files}
        if(cur.current.changed)showChange(true)
      }
      active.current=true;enter(true)
      const live=video.readyState==='live'&&!video.muted
      share(live)
      if(!live)track('sharing_stopped')
      if(document.hidden)track('tab_hidden')
    }catch(e){
      stop();share(false)
      fail(e.name==='NotAllowedError'?'Screen sharing was cancelled. You can retry when ready.':e.message)
    }finally{wait(false)}
  }
  function edit(path,value){
    files.current[path]=value
    revision.current++;dirty.current=true;save('Unsaved')
    clearTimeout(timer.current)
    timer.current=setTimeout(()=>{if(active.current&&dirty.current)task('sync')},1200)
  }
  useEffect(()=>{
    if(session?.state!=='live')return
    function clock(){
      const seconds=Math.max(0,Math.ceil((cur.current.deadline-Date.now()-offset.current)/1000))
      tick(seconds)
      if(seconds===0&&!finished.current&&Date.now()-expiryAttempt.current>15000){
        expiryAttempt.current=Date.now()
        task('sync')
      }
    }
    const id=setInterval(clock,1000)
    const beat=setInterval(()=>{if(active.current)task('sync')},20000)
    return()=>{clearInterval(id);clearInterval(beat)}
  },[session?.state])
  useEffect(()=>{
    if(!running)return
    const visibility=()=>{if(active.current)track(document.hidden?'tab_hidden':'tab_visible')}
    const closing=()=>{
      if(!active.current)return
      navigator.sendBeacon('/api/assessment',new Blob([JSON.stringify({action:'sync',id,invite,
        files:dirty.current?files.current:undefined,events:[...pending.current,{type:'page_left'}]})],{type:'application/json'}))
    }
    const unload=e=>{if(active.current&&dirty.current){e.preventDefault();e.returnValue=''}}
    const blur=()=>{if(active.current)track('focus_lost')}
    const focus=()=>{if(active.current)track('focus_returned')}
    const copy=e=>{
      if(!active.current||!e.target.closest?.('.editor-pane'))return
      const size=e.clipboardData?.getData('text/plain')?.length||window.getSelection()?.toString().length||0
      if(size>0)track('code_copy',size)
    }
    addEventListener('blur',blur);addEventListener('focus',focus);document.addEventListener('copy',copy)
    document.addEventListener('visibilitychange',visibility)
    addEventListener('pagehide',closing);addEventListener('beforeunload',unload)
    return()=>{removeEventListener('blur',blur);removeEventListener('focus',focus);document.removeEventListener('copy',copy);document.removeEventListener('visibilitychange',visibility);removeEventListener('pagehide',closing);removeEventListener('beforeunload',unload)}
  },[running])
  function guard(e){
    const raw=(e.clipboardData||e.dataTransfer)?.getData('text/plain')||''
    const compact=raw.replace(/\s/g,'')
    if(raw.length>180||raw.split(/\r?\n/).length>=5||compact.length>=40&&Object.values(files.current).some(s=>s.replace(/\s/g,'').includes(compact))){
      e.preventDefault();track('bulk_paste_blocked',raw.length)
      alertUser('Bulk code paste blocked and logged. Describe one issue in your own words.')
    }else if(raw){
      e.preventDefault();track('paste_blocked',raw.length)
      alertUser('Type your own question. Pasting into the assistant is disabled.')
    }
  }
  function run(){
    if(busy||!sharing||left<=0)return
    select(2);task('run')
  }
  if(!session)return error?<main className="standalone card"><Logo/><h2>Unable to open this session</h2><ErrorBox message={error}/><button className="secondary" onClick={refresh}><RefreshCw/>Try again</button></main>:<Loading>Opening assessment…</Loading>
  if(session.state==='finished')return <main className="standalone card"><Logo/><span className="tile big good"><CircleCheck/></span>
    <h1>{session.preview?'Rehearsal complete':'Assessment submitted'}</h1><p>{session.title}</p><p>{session.reason==='timeout'?'Time expired. Your last saved work was submitted.':'Your code, test results and interview responses were saved.'} You can close this tab.</p>
    {session.preview&&<a className="getkey" href={'#assessment/'+id}>View rehearsal report →</a>}</main>
  if(!running)return <Start session={session} connect={connect} waiting={waiting} error={error}/>
  return <div className="room">
    <header className="room-header" inert={!sharing||left<=0}>
      <Logo small/><div className="room-name" title={session.title}>{session.title}</div>
      <button className="plain" onClick={()=>show('brief')}><BookOpen/>Brief</button>
      {!session.preview&&<span className="frame-marker" aria-hidden="true" ref={marker}/>}
      <span className="screen-label"><MonitorUp size={15}/>{session.preview?'Manager rehearsal':sharing?'Sharing':'Paused'}</span>
      <span className={'clock '+(left<300?'urgent':'')}><Timer size={16}/>{duration(left)}</span>
      <button className="run" onClick={run} disabled={!!busy||!sharing}>{busy==='run'?<Spinner/>:<Play/>}Run tests</button>
      <button className="primary" disabled={!!busy} onClick={()=>show('finish')}>Submit</button>
    </header>
    {session.change&&newScope&&<div className="scope-alert"><RefreshCw size={16}/><b>Requirement changed</b><span>{session.change}</span>
      <button className="icon" aria-label="Dismiss change" onClick={()=>showChange(false)}><X/></button></div>}
    {(error||warn)&&<ErrorBox message={error||warn} clear={()=>{fail('');alertUser('')}}/>}
    <div className="room-tabs">{['Code','Interview','Tests','Assistant'].map((v,i)=><button className={tab===i?'selected':''} key={v} onClick={()=>select(i)}>{v}</button>)}</div>
    <main className={'panels tab-'+tab} inert={!sharing||left<=0||busy==='finish'}>
      <Suspense fallback={<Loading>Opening editor…</Loading>}><Editor files={files} onChange={edit} run={run} saveLabel={saved}/></Suspense>
      <Chat items={session.chat} send={(text,to)=>task('respond',{text,to})} busy={busy==='respond'}/>
      <section className="pane output">
        <div className="panel-title"><span><Terminal/>Test runner</span><button className="open-invite" onClick={()=>show('trial')} disabled={!!busy||!sharing}>Try input ↗</button></div>
        <div className="terminal" aria-live="polite">
          <div className="command">$ run-tests {session.change?'--updated':''}</div>
          {busy==='run'?<div className="row"><Spinner/>Running tests and reviewing changes…</div>:session.latest?
            <RunDetails key={session.latest.at} run={session.latest} terminal/>:<><p>Ready. Run the tests to see failures and console output.</p><button className="run" onClick={run} disabled={!!busy}><Play/>Run tests</button></>}
          {session.changed&&session.latest?.phase==='original'&&<p>Run again to test the new requirement.</p>}
        </div>
      </section>
      <Chat coach items={session.assistant} send={text=>task('assistant',{text})} busy={busy==='assistant'} paste={guard}/>
    </main>
    {modal==='trial'&&sharing&&<Trial {...{session,busy,error}} run={input=>task('trial',{input})} close={()=>show('')}/>}
    {modal==='brief'&&<Modal title="Assessment brief" close={()=>show('')}><Brief brief={session.brief} change={session.change}/></Modal>}
    {modal==='finish'&&<Modal title="Submit assessment?" close={()=>{if(!busy)show('')}}>
      <p>We’ll run the current tests on your latest code. You won’t be able to edit after submitting.</p>
      {!session.changed&&<p className="notice">You haven’t reached the scope change yet. Continue the interview to complete that part.</p>}
      <ErrorBox message={error}/>
      <div className="actions"><button className="plain" disabled={!!busy} onClick={()=>show('')}>Keep working</button>
        <button className="primary" disabled={!!busy} onClick={()=>{stop();task('finish').then(ok=>{if(!ok){share(!!session.preview);show('')}})}}>{busy?<><Spinner/>Submitting…</>:'Submit & finish'}</button></div>
    </Modal>}
    {!sharing&&left>0&&modal!=='finish'&&<div className="blocker"><div className="card block">
      <MonitorUp/><h2>Screen sharing paused</h2><p>Sharing stopped or was interrupted. Your timer is still running.</p>
      <ErrorBox message={error}/><button className="primary" disabled={waiting} onClick={()=>connect()}>{waiting?<Spinner/>:<Monitor/>}Resume sharing</button></div></div>}
    {left===0&&<div className="blocker"><div className="card block"><h2>Time is up</h2><p>Submitting your last saved work…</p><ErrorBox message={error}/></div></div>}
  </div>
}
