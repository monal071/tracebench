import {Batch,Observe,Dispatch} from './operations'
import React,{useEffect,useState} from 'react'
import {Archive,ArchiveRestore,ArrowRight,ArrowUpRight,BarChart3,BookOpen,Braces,Check,ChevronRight,CircleCheck,Clock3,Code2,Copy,FileCode2,FileText,FolderOpen,Link2,ListChecks,MessageSquareText,MonitorCheck,Plus,RefreshCw,Search,Send,ShieldCheck,Sparkles,SquareTerminal,Timer,Users,WandSparkles} from 'lucide-react'
import {api,go,Logo,ErrorBox,Spinner,Loading,Modal,Back,CopyButton,Brief,Badge,fmt,Illustration} from './ui'
import {Report} from './report'
import {reviewBrief,signatureHelp} from './briefReview'
const seed={
  job:'Backend engineer on the commerce team. Maintain JavaScript services for order pricing and write regression tests for boundary conditions.',
  primary:'JavaScript, business logic',secondary:'Unit testing, edge cases',
  notes:'Customers report that delivery fees are wrong on some checkouts. Orders of at least ₹500 ship free. Otherwise shipping costs ₹50. Express adds a separate ₹30 surcharge even when shipping is free. Use whole rupees.',
  minutes:30
}
const blank={job:'',primary:'',secondary:'',notes:'',minutes:45}
export function Dashboard({reports}){
  const [list,set]=useState(null),[busy,setBusy]=useState(false),[error,fail]=useState('')
  const [query,search]=useState(''),[filter,select]=useState('all')
  const refresh=()=>{setBusy(true);fail('');api('list').then(set).catch(e=>fail(e.message)).finally(()=>setBusy(false))}
  useEffect(()=>{refresh()},[])
  useEffect(()=>{
    if(!list?.some(d=>d.state==='live'))return
    const timer=setInterval(()=>{if(!document.hidden)refresh()},30000)
    return()=>clearInterval(timer)
  },[list])
  const items=list?.filter(d=>(reports?d.state==='finished':filter==='all'?d.state!=='archived':d.state===filter)&&
    [d.candidate,d.assigned,d.title,d.primary].join(' ').toLowerCase().includes(query.toLowerCase()))
  const total=list?.filter(d=>reports?d.state==='finished':d.state!=='archived').length
  return <>
    <div className="page-heading between">
      <div><h1>{reports?'Evaluation reports':'Assessments'}</h1>
        <p>{reports?'Review completed interviews and the evidence behind each summary.':'Create debugging interviews and track candidate progress.'}</p></div>
      {!reports&&<button onClick={()=>go('new')} className="primary"><Plus/>New assessment</button>}
    </div>
    <ErrorBox message={error} clear={()=>fail('')}/>
    {list&&total===0&&!list.some(d=>d.state==='archived')&&!reports?
      <div className="card empty"><div className="empty-text"><div className="kicker">YOUR WORKSPACE</div>
        <h2>Create your first assessment</h2><p>Turn a role and a real business problem into a timed coding interview with tested bugs and a mid-session requirement change.</p>
        <button className="primary" onClick={()=>go('new')}><Plus/>Create assessment</button>
      </div><div className="empty-art"><Illustration/></div></div>:
      <section className="card tablecard">
        <div className="tabletop between">
          <label className="search"><Search size={17}/><input aria-label="Search" type="search" placeholder="Search by title, skill or candidate" value={query} onChange={e=>search(e.target.value)}/></label>
          <div className="row">
            {!reports&&<select aria-label="Filter by status" value={filter} onChange={e=>select(e.target.value)}>
              {Object.entries({all:'All statuses',draft:'Draft',review:'Code review',validated:'Validated',ready:'Invited',live:'In progress',finished:'Completed',archived:'Archived'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}
            </select>}
            <button className="secondary square" onClick={refresh} aria-label="Refresh" disabled={busy}><RefreshCw className={busy?'spin':''}/></button>
          </div>
        </div>
        {!list?(busy?<Loading/>:<div className="muted center">Could not load assessments. Refresh to retry.</div>):!items.length?
          <div className="center no-items"><span className="tile big">{reports?<BarChart3/>:<FolderOpen/>}</span><h2>{reports&&!query?'No reports yet':'No matching assessments'}</h2>
            <p>{reports&&!query?'Completed interviews will appear here.':'Try another search or status filter.'}</p></div>:
          <div className="scroll-x"><table><thead><tr><th>Assessment</th><th>Candidate</th><th>{reports?'Tests passed':'Status'}</th><th>{reports?'Submitted':'Created'}</th><th/></tr></thead>
            <tbody>{items.map(d=><tr key={d.id} onClick={()=>go('assessment/'+d.id)}>
              <td><a href={'#assessment/'+d.id} className="row"><span className="tile"><FileCode2 size={18}/></span><span className="title-cell"><b>{d.title}</b><small>JavaScript · {d.minutes} min</small></span></a></td>
              <td>{d.candidate||d.assigned||<span className="muted">Unassigned</span>}</td>
              <td>{reports?<b>{d.passed} / {d.total}</b>:<Badge state={d.state}/>}</td>
              <td className="muted">{fmt(reports?d.finished:d.created)}</td><td><ChevronRight size={17}/></td>
            </tr>)}</tbody>
          </table></div>}
      </section>}
  </>
}
function Steps({at}){
  return <div className="steps">{['Role details','Problem brief','Code review','Validation','Candidate link'].map((v,i)=>
    <div className={i===at?'active':i<at?'complete':''} key={v}>
      <span>{i<at?<Check size={14}/>:i+1}</span><b>{v}</b>{i<4&&<i/>}
    </div>)}</div>
}
function SessionSettings({value,change}){
  return <aside className="card side">
    <h2>Session settings</h2>
    <label>Duration<select value={value} onChange={e=>change(Number(e.target.value))}>
      {[15,30,45,60,90,120].map(n=><option key={n} value={n}>{n} minutes</option>)}
    </select></label>
    <div className="between runtime"><span>Runtime</span><b><span className="js">JS</span>JavaScript</b></div>
    <hr/>
    <h3>Included in every session</h3>
    {[[Users,'Two AI interviewers'],[SquareTerminal,'Isolated code runner'],[MessageSquareText,'Guided coding assistant'],[RefreshCw,'Mid-interview scope change'],[MonitorCheck,'Screen and tab monitoring']].map(([Icon,t])=>
      <div key={t} className="row feature"><Icon size={16}/>{t}</div>)}
  </aside>
}
export function Setup({source}){
  const [data,set]=useState(blank),[busy,wait]=useState(false),[error,fail]=useState('')
  useEffect(()=>{if(source)api('detail',{id:source}).then(d=>set(d.context)).catch(e=>fail(e.message))},[source])
  function field(k){return {value:data[k],onChange:e=>set({...data,[k]:e.target.value})}}
  async function submit(e){
    e.preventDefault()
    wait(true);fail('')
    try{const d=await api('propose',{context:data});go('assessment/'+d.id)}
    catch(e){fail(e.message);wait(false)}
  }
  return <div className="setup">
    <Back/>
    <div className="between page-heading"><h1>{source?'New variation':'New assessment'}</h1>
      <button className="secondary" onClick={()=>set(seed)} disabled={busy}><WandSparkles/>Use example</button></div>
    <Steps at={0}/>
    <form className="cols" onSubmit={submit}>
      <section className="card form-card">
        <h2>Role details</h2><p>Describe the role and the kind of problem the candidate should solve.</p>
        <label>Job description <em>*</em><textarea {...field('job')} placeholder="What will this engineer build, own and maintain?" rows={5} required minLength={8} maxLength={6000}/></label>
        <div className="pair">
          <label>Primary skills <em>*</em><input {...field('primary')} placeholder="e.g. JavaScript, data structures" required minLength={2} maxLength={240}/></label>
          <label>Secondary skills<input {...field('secondary')} placeholder="e.g. Testing, performance" maxLength={240}/></label>
        </div>
        <label>Business context <span className="optional">Optional</span><textarea {...field('notes')} placeholder="Describe a workflow, a recurring bug or a rough idea for the challenge…" rows={4} maxLength={2600}/></label>
        <ErrorBox message={error}/>
        <div className="actions"><button type="button" className="plain" onClick={()=>go('')} disabled={busy}>Cancel</button>
          <button className="primary" disabled={busy}>{busy?<><Spinner/>Writing brief…</>:<><Sparkles/>Generate brief</>}</button></div>
      </section>
      <SessionSettings value={data.minutes} change={minutes=>set({...data,minutes})}/>
    </form>
  </div>
}
function EditorBrief({d,act,busy,error}){
  const [brief,set]=useState(d.brief)
  const {mismatch,missing}=reviewBrief(brief,d.context.notes)
  const fl=k=>({value:brief[k],onChange:e=>set({...brief,[k]:e.target.value}),required:true,maxLength:k==='title'?90:k==='summary'?850:480})
  return <>
    <Steps at={1}/>
    <form className="cols" onSubmit={e=>{e.preventDefault();act('approve',{brief})}}>
      <section className="card form-card">
        <h2>Problem brief</h2><p>Review and edit what the candidate will see.</p>
        <label>Title<input {...fl('title')}/></label>
        <label>Scenario<textarea rows={3} {...fl('summary')}/></label>
        <label>Reported issue<textarea rows={2} {...fl('symptom')}/></label>
        <label>Function contract<textarea rows={2} aria-invalid={mismatch} {...fl('contract')}/></label>
        {mismatch&&<ErrorBox message={signatureHelp}/>}
        {brief.rules.map((rule,i)=><label key={i}>Requirement {i+1}<textarea rows={2} required maxLength={480} value={rule} onChange={e=>set({...brief,rules:brief.rules.map((text,j)=>i===j?e.target.value:text)})}/></label>)}
        <ErrorBox message={error}/>
        <div className="actions"><button type="button" className="secondary" disabled={busy} onClick={()=>go('new/'+d.id)}>Revise role</button>
          <button className="primary" disabled={!!busy||mismatch}>{busy?<><Spinner/>Generating project…</>:<>Approve & generate code <ArrowRight/></>}</button>
        </div>
      </section>
      <aside className="card side"><h2>Review checklist</h2><div className="row feature"><Clock3/>{d.context.minutes} min · JavaScript</div>
        <hr/>
        {missing.length>0&&<div className="notice" role="status">Check the numbers from your notes. These values are missing from the contract and requirements — {missing.join(', ')}. Add any that affect the expected result.</div>}
        {d.context.notes&&<details open={!!missing.length}><summary>Original business notes</summary><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{d.context.notes}</p></details>}
        <p>Check the business rules, inputs and expected behavior. The candidate should have enough information to diagnose the problem.</p>
        <p>Inspect the generated starter files, defects and test cases before approving the project for independent validation.</p>
        {busy&&<div role="status" className="notice"><Spinner/>Generating the project and running tests. Tracebench automatically retries if it can’t verify a working example and a separate failure for each bug.</div>}</aside>
    </form></>
}
function Review({d,busy,act,error}){
  const e=d.exercise,approved=d.state==='validated'
  const [file,select]=useState('index.js'),[phase,switchPhase]=useState(false)
  return <>
    <Steps at={approved?3:2}/>
    <div className="cols review">
      <section className="card">
        <div className="block"><div className="between"><h2>Starter code</h2><span className="muted">{Object.keys(e.starter).length} files · JavaScript</span></div></div>
        <div className="tabs files">{Object.keys(e.starter).map(f=><button key={f} className={file===f?'selected':''} onClick={()=>select(f)}><FileCode2/>{f}</button>)}</div>
        <pre className="code-view">{e.starter[file]}</pre>
        <div className="block">
          <h2>Intentional defects</h2>
          {e.bugs.map(b=><div className="bug" key={b.file}><b>{b.file}</b><p>{b.cause}</p><small>Isolated by “{b.witness}”</small></div>)}
          <div className="scope"><h3>Mid-interview change</h3><p>{e.change}</p></div>
          <h2>Test cases</h2>
          <p>The starter passes {e.startingPass} of {e.base.length} original tests before any fixes. Each bug has a separate failing test.</p>
          <div className="tabs"><button className={!phase?'selected':''} onClick={()=>switchPhase(false)}>Original</button>
            <button className={phase?'selected':''} onClick={()=>switchPhase(true)}>Updated</button></div>
          {(phase?e.updated:e.base).map(c=><details key={c.name} className="testline"><summary>{c.name}</summary>
            <pre>Input  {JSON.stringify(c.input)}{'\n'}Expect {JSON.stringify(c.expected)}</pre></details>)}
        </div>
      </section>
      <aside className="card side">
        {!approved?<><h2>Review generated project</h2>
          <p>Inspect the files, both defects and the revised requirement. Approval runs the test suites again and requests an independent AI review.</p>
          <ErrorBox message={error||d.validationError}/>
          <button className="primary full" disabled={!!busy} onClick={()=>act('validate')}>{busy==='validate'?<><Spinner/>Validating…</>:<><ShieldCheck/>Approve & validate</>}</button>
          <button className="plain full" disabled={!!busy} onClick={()=>act('regenerate')}>{busy==='regenerate'?<><Spinner/>Generating…</>:'Regenerate project'}</button>
          <button className="plain full" onClick={()=>go('new/'+d.id)}>Revise role</button>
        </>:<>
        <div className="row success"><CircleCheck size={19}/><h2>100% Validated</h2></div>
        <p>All configured checks passed.</p>
        {[Object.keys(e.starter).length+' modules execute','Both bugs independently reproduced',e.base.length+' original reference tests passed',e.updated.length+' revised reference tests passed','Independent AI review complete'].map(t=>
          <div className="row feature" key={t}><Check className="success" size={16}/>{t}</div>)}
        <p className="tiny">{e.audit}</p>
        <hr/>
        <p className="tiny">Validation covers these cases. Additional defects may still exist.</p>
        <ErrorBox message={error}/>
        <button className="primary full" disabled={busy} onClick={()=>act('release')}>{busy?<Spinner/>:<Link2/>}Create candidate link</button>
        <button className="secondary full" style={{marginTop:12}} disabled={!!busy} onClick={()=>act('rehearse')}><SquareTerminal/>Rehearse interview</button>
        <p className="tiny">Try this exercise in a private manager session. It has its own report and does not use a candidate invitation.</p>
        <button className="plain full" onClick={()=>go('new/'+d.id)}>Create another variation</button></>}
      </aside>
    </div>
  </>
}
function Invitation({d,act,busy}){
  if(!d.invite)return <ErrorBox message="The workspace key changed. Create a new variation for this candidate."/>
  const link=location.origin+'/#invite/'+d.id+'/'+d.invite
  return <>
    {d.state==='ready'&&<Steps at={4}/>}
    <section className="card share">
      <span className="tile big good">{d.state==='live'?<Timer/>:<CircleCheck/>}</span>
      <h2>{d.state==='live'?d.candidate+' is working':'Candidate link ready'}</h2>
      <p>{d.state==='live'?'Started '+fmt(d.started)+' · Ends '+fmt(d.deadline):'Send this private link to one candidate. The timer starts when they begin sharing.'}</p>
      {d.state==='ready'&&<Dispatch {...{d,act,busy,link}}/>}
      <div className="center row"><Clock3 size={15}/>{d.context.minutes} min <span>·</span><Code2 size={15}/>JavaScript <span>·</span><ShieldCheck size={15}/>Proctored</div>
    </section>
    {d.state==='ready'&&<div className="card block between row"><div><h2>Private rehearsal</h2><p>Test the interview without starting the candidate’s timer or sharing your screen.</p></div>
      <button className="secondary" disabled={!!busy} onClick={()=>act('rehearse')}><SquareTerminal/>Rehearse interview</button></div>}
    {d.state==='live'&&<Observe d={d}/>}
    <details className="card block"><summary>View assessment brief</summary><Brief brief={d.brief} change={d.exercise.change}/></details>
  </>
}
export function Detail({id,guest}){
  const [d,set]=useState(null),[busy,wait]=useState(''),[error,fail]=useState(''),[archive,confirm]=useState(false)
  async function act(action,params={}){
    if(action!=='detail')wait(action)
    fail('')
    try{
      const r=await api(action,{id,...params})
      if(action==='rehearse'){go('rehearsal/'+r.id);return}
      set(r)
      if(action!=='detail')scrollTo(0,0)
    }
    catch(e){fail(e.message)}
    finally{wait('')}
  }
  useEffect(()=>{act('detail')},[id])
  useEffect(()=>{
    if(d?.state!=='live')return
    const t=setInterval(()=>{if(!document.hidden)act('detail')},20000)
    return()=>clearInterval(t)
  },[d?.state])
  if(!d)return error?<><Back/><ErrorBox message={error}/><button className="secondary" onClick={()=>act('detail')}>Retry</button></>:<Loading/>
  return <div className="detail">
    <div className="between">
      <Back/>
      <div className="row">
        {d.state!=='draft'&&d.state!=='archived'&&<button className="plain" onClick={()=>go('new/'+id)}><Copy/>New variation</button>}
        {d.state==='archived'?<button className="plain" disabled={!!busy} onClick={()=>act('restore')}><ArchiveRestore/>Restore</button>:
          d.state!=='live'&&<button className="icon" disabled={!!busy} title="Archive" aria-label="Archive" onClick={()=>confirm(true)}><Archive/></button>}
        {d.state==='live'&&<button className="secondary" onClick={()=>act('detail')}><RefreshCw/>Refresh</button>}
      </div>
    </div>
    <div className="page-heading row"><h1>{d.state==='draft'?'Review brief':d.brief.title}</h1><Badge state={d.state}/></div>
    {d.assigned&&<div className="notice">Assigned to {d.assigned}</div>}
    {!['draft','review'].includes(d.state)&&<ErrorBox message={error}/>}
    {d.state==='draft'&&<EditorBrief {...{d,act,busy,error}}/>}
    {['review','validated'].includes(d.state)&&<Review key={d.state+d.exercise.bugs.map(b=>b.file).join()} {...{d,busy,act,error}}/>}
    {['ready','live'].includes(d.state)&&!d.preview&&<Invitation {...{d,act,busy}}/>}
    {!guest&&!d.origin&&!d.preview&&['validated','ready'].includes(d.state)&&<Batch d={d}/>}
    {d.preview&&d.state==='live'&&<div className="card block"><h2>Private rehearsal</h2><button className="primary" onClick={()=>go('rehearsal/'+d.id)}>Resume rehearsal</button></div>}
    {d.state==='finished'&&<Report {...{d,busy,act}}/>}
    {d.state==='archived'&&<div className="card block"><p>This assessment is archived. Restore it to access its details.</p></div>}
    {archive&&<Modal title="Archive assessment?" close={()=>confirm(false)}>
      <p>It will move to the Archived filter. Any unused invitation will be paused until you restore it.</p>
      <div className="actions"><button className="plain" onClick={()=>confirm(false)}>Cancel</button>
        <button className="primary" onClick={()=>{confirm(false);act('archive')}}>Archive</button></div></Modal>}
  </div>
}
