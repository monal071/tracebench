import React,{useEffect,useState} from 'react'
import {ExternalLink, KeyRound, LockKeyhole, ShieldCheck, Check, Sparkles, Settings2} from 'lucide-react'
import {Modal,Spinner,ErrorBox,api,fmt,Loading} from './ui'

export default function Settings({close,onSaved}){
  const [info,set]=useState(null), [model,choose]=useState(''), [secret,type]=useState('')
  const [busy,wait]=useState(false),[error,fail]=useState(''),[message,done]=useState(''),[confirm,warn]=useState(false)
  function load(r){set(r);choose(r.models.includes(r.model)?r.model:r.models[0]);onSaved(r)}
  useEffect(()=>{api('provider').then(load).catch(e=>fail(e.message))},[])
  async function change(action){
    wait(true);fail('');done('')
    try{
      const r=await api(action,action==='connect'?{secret,model}:{})
      load(r);type('');warn(false)
      done(action==='connect'?'Gemini responded successfully. Your settings are saved.':'Saved Gemini key removed.')
    }catch(e){fail(e.message)}
    finally{wait(false)}
  }
  return <Modal title="AI settings" close={close}>
    <form className="settings-form" onSubmit={e=>{e.preventDefault();change('connect')}}>
      {!info&&!error&&<Loading>Checking configuration…</Loading>}
      {info&&<>
        <div className="between provider-name"><div className="row"><span className="tile"><Sparkles size={18}/></span><b>Google Gemini</b></div>
          {info.stored?<span className="badge finished"><i/>Connected</span>:<span className="badge">{info.connected?'Server configured':'Not connected'}</span>}</div>
        <p>Use one key for assessment generation, interviewer questions, coaching and evaluation.</p>
        <label>Model<select value={model} onChange={e=>choose(e.target.value)}>{info.models.map(m=><option key={m}>{m}</option>)}</select></label>
        <label>Gemini API key
          <div className="keyinput"><KeyRound size={16}/><input type="password" autoComplete="off" placeholder={info.stored?'Leave blank to reuse your saved key':'Paste your Gemini API key'} value={secret} onChange={e=>type(e.target.value)} required={!info.stored} maxLength={256}/></div></label>
        <div className="between"><a className="getkey row" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get a key in Google AI Studio <ExternalLink size={13}/></a></div>
        <div className="notice"><LockKeyhole/><span>The server encrypts your key. Google receives interview content for AI features. Use a plan suited to your data and check its usage limits.</span></div>
        {info.updated&&<p className="tiny">Last verified {fmt(info.updated)}</p>}
        {message&&<p role="status" className="success row"><Check size={16}/>{message}</p>}
        {confirm&&<p>Removing the key interrupts AI features for current interviews.</p>}
      </>}
      <ErrorBox message={error}/>
      <div className="actions">
        {info?.stored&&<button className="plain" type="button" disabled={busy} onClick={()=>confirm?change('disconnect'):warn(true)}>{confirm?'Confirm removal':'Remove key'}</button>}
        <button type="button" className="secondary" onClick={close}>{message?'Done':'Close'}</button>
        {info&&<button className="primary" disabled={busy}>{busy?<Spinner/>:<ShieldCheck/>}Test & save</button>}
      </div>
    </form>
  </Modal>
}
