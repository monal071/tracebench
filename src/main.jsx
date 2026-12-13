import {Reviewer} from './operations'
import React,{useState,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowRight,BookOpen,ChevronDown,Eye,EyeOff,KeyRound,LockKeyhole,LogOut,ShieldCheck} from 'lucide-react'
import '@fontsource-variable/geist'
import {api,go,Logo,Illustration,ErrorBox,Spinner,Loading,Guide} from './ui'
import {Dashboard,Setup,Detail} from './manager'
import {Room} from './room'
import Settings from './settings'
import {Settings2} from 'lucide-react'
import './styles.css'
import './room.css'

function SignIn({onLogin,error:setErrorFromParent}){
  const [show,toggle]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(setErrorFromParent)
  async function submit(e){
    e.preventDefault()
    setBusy(true)
    try{const r=await api('login',{key:new FormData(e.target).get('key').trim()});onLogin(r)}
    catch(e){setError(e.message)}
    finally{setBusy(false)}
  }
  return <div className="entry-page">
    <header className="simple-head"><Logo/><span>Hiring workspace</span></header>
    <main className="entry-center"><section className="signin card">
      <form onSubmit={submit} className="entry-form">
        <div className="tile big"><LockKeyhole size={22}/></div>
        <h1>Manager sign in</h1><p>Access your assessments, live interviews and candidate reports.</p>
        <label>Workspace key<div className="keyinput"><KeyRound size={16}/>
          <input name="key" type={show?'text':'password'} placeholder="Enter your manager key" required autoComplete="current-password"/>
          <button type="button" onClick={()=>toggle(!show)} className="icon" aria-label={show?'Hide key':'Show key'}>{show?<EyeOff/>:<Eye/>}</button>
        </div></label>
        <ErrorBox message={error}/>
        <button className="primary full" disabled={busy}>{busy?<Spinner/>:<>Open workspace <ArrowRight/></>}</button>
        <details><summary>Where do I find my key?</summary><p>Open your private Tracebench Manager file, or use the manager key configured by your project owner.</p></details>
      </form>
      <div className="visual"><Illustration/><div><h2>Debugging interviews</h2><p>Watch how engineers investigate a bug, explain a decision and adapt to changing requirements.</p></div></div>
    </section></main>
    <footer>Taking an assessment? Open the invitation link from your hiring manager.</footer>
  </div>
}
function App(){
  const [guest,setGuest]=useState(false),[sharing,share]=useState(false)
  const signed=r=>{setGuest(!!r.guest);setAuth(r.manager);setErr('')}
  const [route,setRoute]=useState(location.hash.slice(1)), [auth,setAuth]=useState(null), [err,setErr]=useState('')
  const [menu,toggle]=useState(false),[guide,help]=useState(false)
  const [page,id,invite]=route.split('/')
  const [settings,configure]=useState(false),[provider,connected]=useState(null)
  useEffect(()=>{
    if(auth&&!guest&&page!=='invite'){
      let active=true
      api('provider').then(r=>{if(active)connected(r)}).catch(()=>{})
      return()=>{active=false}
    }
  },[auth,guest,page])
  useEffect(()=>{
    function change(){setRoute(location.hash.slice(1));toggle(false);scrollTo(0,0)}
    addEventListener('hashchange',change)
    return()=>removeEventListener('hashchange',change)
  },[])
  useEffect(()=>{
    if(page==='invite')return
    if(page==='unlock'){
      history.replaceState(null,'',location.pathname)
      api('login',{key:id}).then(signed).catch(e=>{setErr(e.message);setAuth(false)}).finally(()=>setRoute(''))
    }else api('identity').then(signed).catch(e=>{setErr(e.message);setAuth(false)})
  },[page==='invite',page==='unlock'])
  useEffect(()=>{document.title=({invite:'Interview room',new:'New assessment',reports:'Reports',assessment:'Assessment details'}[page]||'Assessments')+' · Tracebench'},[page])
  if(page==='invite'||page==='rehearsal')return <Room id={id} invite={invite} key={id}/>
  if(auth===null)return <Loading/>
  if(!auth)return <SignIn error={err} onLogin={signed}/>
  return <>
    <header className="top"><div className="top-in">
      <a href="#" className="brand"><Logo/></a>
      <nav><a href="#" className={page!=='reports'?'current':''}>Assessments</a>
        <a href="#reports" className={page==='reports'?'current':''}>Reports</a></nav>
      <div className="row user">
        {guest?<span className="muted">Reviewer</span>:<><button className="plain" onClick={()=>share(true)}><ShieldCheck/><span>Reviewer access</span></button>
        <button aria-label="AI settings" className="plain ai-settings" onClick={()=>configure(true)}><Settings2/><span>AI settings</span>{provider?.connected&&<i/>}</button></>}
        <button className="plain" aria-label="Guide" onClick={()=>help(true)}><BookOpen/><span>Guide</span></button>
        <button className="plain profile" aria-label="Account" onClick={()=>toggle(!menu)}><span className="avatar">HM</span><ChevronDown size={14}/></button>
        {menu&&<div className="menu card"><h3>{guest?'Reviewer':'Hiring manager'}</h3>
          <button className="plain" onClick={async()=>{await api('logout');signed({manager:false});connected(null);share(false);configure(false);go('');toggle(false)}}><LogOut/>Sign out</button></div>}
      </div>
    </div></header>
    <main className="wrap">
      {!guest&&provider&&!provider.connected&&page!=='reports'&&<div className="connect-alert notice"><LockKeyhole/><span>Connect Gemini to generate assessments and run AI interviews.</span><button onClick={()=>configure(true)}>Connect Gemini <ArrowRight/></button></div>}
      {page==='new'?<Setup key={id} source={id}/>:page==='assessment'?<Detail key={id} id={id} guest={guest}/>:<Dashboard key={page} reports={page==='reports'}/>}
    </main>
    {guide&&<Guide close={()=>help(false)}/>}
    {sharing&&!guest&&<Reviewer close={()=>share(false)}/>}
    {settings&&!guest&&<Settings close={()=>configure(false)} onSaved={connected}/>}
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
