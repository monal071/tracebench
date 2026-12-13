import React,{useState} from 'react'
import {evidenceBeforeRun} from './evidence'
import {Check, CircleAlert, Clock3, Download, FileCode2, MessageSquare, Printer, RefreshCw, ShieldCheck, Sparkles, X} from 'lucide-react'
import {fmt,Brief,Spinner} from './ui'

const people={manager:'Engineering manager',architect:'Senior architect',candidate:'Candidate',system:'System',coach:'Coding assistant'}
export function RunDetails({run,terminal=false}){
  return <div className={terminal?'terminal-results':'run-results'}>
    <div className="test-summary between"><strong>{run.passed} / {run.total} passed</strong><span>{run.phase==='original'?'Original':'Updated'} · {run.ms} ms</span></div>
    {run.syntax?<pre className="failtext">{run.syntax}</pre>:run.rows.map((r,i)=>
      <details key={i} className={'result '+(r.ok?'pass':'fail')} open={!r.ok&&i===run.rows.findIndex(x=>!x.ok)}>
        <summary><span>{r.ok?<Check size={14}/>:<X size={14}/>} {r.name}</span></summary>
        <pre>{'Input     '+JSON.stringify(r.input)+'\nExpected  '+JSON.stringify(r.expected)+'\n'+(r.error?'Error     '+r.error:'Received  '+JSON.stringify(r.actual))}
          {r.logs.length>0&&'\nConsole   '+r.logs.join('\n          ')}</pre>
      </details>)}
  </div>
}
function Transcript({messages}){
  return messages.length?messages.map((m,i)=><div key={i} className="transcript">
    <div className="row"><b>{people[m.by]}{m.to&&" → "+people[m.to]}</b>{m.flag&&<span className="flag">Blocked · {m.flag}</span>}<small>{fmt(m.at,true)}</small></div>
    <p>{m.text}</p>
  </div>):<p>No messages were recorded.</p>
}
function RunEvidence({d,index}){
  const run=d.runs[index]
  const entries=evidenceBeforeRun(d,index)
  if(!entries.length&&!run.modified)return null
  return <details className="before-run">
    <summary>{index?'Since run '+index:'Before the first run'} · {entries.length} messages and custom runs{run.modified?' · '+run.modified.length+' files changed':''}</summary>
    {entries.map((m,i)=>m.by==='trial'?<div key={i} className="transcript">
      <b>Custom input</b> <small>{fmt(m.at,true)}</small>
      <pre className="patch">{JSON.stringify(m.input,null,2)+'\n'+(m.error||'Output  '+JSON.stringify(m.actual))}</pre>
    </div>:<Transcript key={i} messages={[m]}/>)}
    {run.patch&&<><h3>Code changes for this run</h3><pre className="patch">{run.patch}</pre></>}
    {run.modified?.length===0&&<p>No code changes since {index?'the previous run':'the start'}.</p>}
  </details>
}
export function Report({d,busy,act}){
  const [tab,view]=useState(0)
  const run=d.runs.at(-1),report=d.report
  function download(){
    const {invite,device,exercise,context,...evidence}=d
    const blob=new Blob([JSON.stringify({...evidence,change:d.changed?exercise.change:undefined},null,2)],{type:'application/json'})
    const url=URL.createObjectURL(blob),a=document.createElement('a')
    a.href=url;a.download='tracebench-'+d.id+'.json';a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return <>
    <div className="between report-name"><div><h2>{d.candidate}</h2><p>{fmt(d.finished)} · {d.reason==='timeout'?'Time expired':'Submitted'} · {Math.ceil((d.finished-d.started)/60000)} min</p></div>
      <div className="row noprint"><button className="secondary" onClick={()=>window.print()}><Printer/>Print</button>
        <button className="secondary" onClick={download}><Download/>Export evidence</button></div>
    </div>
    <div className="metrics card">
      {[[run.passed+' / '+run.total,'Final tests passed'],[d.runs.filter(r=>r.kind==='manual').length,'Manual test runs'],
        [d.assistant.filter(m=>m.by==='candidate').length,'Assistant prompts'],[d.events.filter(e=>e.type==='tab_hidden').length,'Tab switches'],
        [d.events.filter(e=>['bulk_paste_blocked','assistant_bulk_blocked'].includes(e.type)).length,'Bulk attempts']].map(([v,title])=>
        <div key={title}><small>{title}</small><h2>{v}</h2></div>)}
    </div>
    <section className="card report">
      <div className="tabs">{['Evaluation','Interview','Assistant','Activity','Code diff','Test runs','Brief','Scope change'].map((v,i)=>
        <button key={i} className={tab===i?'selected':''} onClick={()=>view(i)}>{v}</button>)}</div>
      <div className="block">
        {tab===0&&(report?<div className="analysis">
          <h2 className="row"><Sparkles size={18}/>AI evaluation</h2><p>{report.summary}</p>
          {Object.entries({reasoning:'Engineering reasoning',implementation:'Implementation',prompting:'Prompt quality & efficiency',adaptability:'Adaptability'}).map(([k,title])=>
            <section key={k}><h3>{title}</h3><p>{report[k]}</p></section>)}
          {report.strengths.length>0&&<><h3>Observed strengths</h3><ul>{report.strengths.map((s,i)=><li key={i}>{s}</li>)}</ul></>}
          <h3>Follow-up questions</h3><ul>{report.followUps.map((s,i)=><li key={i}>{s}</li>)}</ul>
          <div className="notice"><ShieldCheck size={18}/>Review the source evidence before drawing conclusions. Activity flags do not establish misconduct.</div>
        </div>:<div><h2>Submission saved</h2><p>{d.reportError||'Evaluation is being prepared. You can already inspect the evidence.'}</p>
          <button className="secondary" disabled={!!busy} onClick={()=>act(d.reportError?'report':'detail')}>{busy?<Spinner/>:<RefreshCw/>}{d.reportError?'Retry analysis':'Refresh'}</button></div>)}
        {tab===7&&<><h2>Adaptation to the requirement change</h2>
          {d.changed?<><div className="scope"><h3>{fmt(d.changed,true)} · {d.changeTrigger||'Requirement announced'}</h3><p>{d.exercise.change}</p></div>
          <div className="row paths">{d.runs.map((r,i)=><div className="tile-run" key={i}><b>{r.passed} / {r.total}</b><small>{r.kind==='final'?'Final':r.phase==='original'?'Original':'Revised'} · {fmt(r.at,true)}</small></div>)}</div>
          {d.adaptationDiff!==undefined?<><h3>Edits after announcement</h3><pre className="patch">{d.adaptationDiff||'No further edits.'}</pre><h3>Edits before announcement</h3><pre className="patch">{d.beforeDiff||'No prior edits.'}</pre></>:<p>This earlier session has only a final diff.</p>}</>:<p>This interview ended before the requirement change.</p>}
        </>}
        {tab===1&&<Transcript messages={d.chat}/>}
        {tab===2&&<Transcript messages={d.assistant}/>}
        {tab===3&&<>
          {d.trials?.length>0&&<details><summary>Custom inputs and outputs ({d.trials.length})</summary><pre className="patch">{JSON.stringify(d.trials,null,2)}</pre></details>}
          <h2>Session timeline</h2><p>Events come from the browser. No recording or screen images are retained.</p>
          {[...d.events,...d.editLog.map(e=>({...e,type:'code_saved',info:e.files.join(', ')})),...d.runs.map(r=>({type:r.kind+'_test_run',at:r.at,info:r.passed+'/'+r.total+' passed'})),
            ...(d.changed?[{type:'scope_change',at:d.changed,info:d.exercise.change}]:[]),{at:d.finished,type:d.reason}].sort((a,b)=>a.at-b.at)
            .map((e,i)=><div className="event" key={i}><small>{fmt(e.at,true)}</small><span>{e.type.replaceAll('_',' ')}</span><p>{e.info}</p></div>)}
        </>}
        {tab===4&&<>
          <h2>Changes from starter</h2>
          {d.diff?<pre className="patch">{d.diff.split('\n').map((l,i)=><span key={i} className={l[0]==='+'?'added':l[0]==='-'?'removed':''}>{l+'\n'}</span>)}</pre>:<p>No code changes.</p>}
          <h3>Final files</h3>{Object.entries(d.files).map(([name,code])=><details key={name} className="testline"><summary>{name}</summary><pre>{code}</pre></details>)}</>}
        {tab===5&&d.runs.slice().reverse().map((r,i)=><details className="testline" key={i} open={i===0}>
          <summary>Run {d.runs.length-i} · {r.kind} · {r.passed}/{r.total} · {fmt(r.at,true)}</summary>
          <RunEvidence d={d} index={d.runs.length-i-1}/>
          <RunDetails run={r}/></details>)}
        {tab===6&&<Brief brief={d.brief} change={d.changed?d.exercise.change:null}/>}
      </div>
    </section>
  </>
}
