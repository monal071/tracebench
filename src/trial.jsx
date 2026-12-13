import React,{useState} from 'react'
import {Spinner,Modal,ErrorBox} from './ui'

export default function Trial({session,busy,run,close,error}){
  const [input,update]=useState(session.trial?.input||session.example||{})
  const trial=session.trial
  return <Modal title="Try a custom input" close={close}>
    <p>Follow one request through this project. Custom runs use your current code and stay separate from the assessment tests.</p>
    <form className="try-input" onSubmit={e=>{e.preventDefault();run(input)}}>
      {Object.entries(input).map(([k,v])=>{
        const change=value=>update({...input,[k]:value})
        return <label key={k}>{k}
          {typeof v==='boolean'?<select value={String(v)} onChange={e=>change(e.target.value==='true')}><option>true</option><option>false</option></select>:
            <input type={typeof v==='number'?'number':'text'} step="any" value={v} maxLength={140} onChange={e=>change(typeof v==='number'?Number(e.target.value):e.target.value)}/>}
        </label>
      })}
      <button type="submit" className="primary" disabled={!!busy}>{busy?<Spinner/>:'Run input'}</button>
    </form>
    <ErrorBox message={error}/>
    {trial&&<><h3>Last result</h3><pre className="patch">{JSON.stringify(trial.input,null,2)+'\n\n'+(trial.error||'Output  '+JSON.stringify(trial.actual))+'\n'+trial.logs.join('\n')}</pre></>}
  </Modal>
}
