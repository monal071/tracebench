import {z} from 'zod'
import {reviewBrief,signatureHelp} from '../src/briefReview.js'
import {issue,managerView,aiKey,sessionKey,modelFor,provider} from './credentials.js'
import {ask,plan,briefSchema,promptRule,refused,hint,architect,reporter} from './ai.js'
import {grantAction,manageReviewer,checkWorkspace} from './reviewer.js'
import {canEmail,sendInvite} from './delivery.js'
import {generate,certify} from './generate.js'
import {runTests,changes} from './runner.js'
import {assessments,persist,read} from './store.js'
import {Problem,assert,stamp,unique,text,parse,hash,equal} from './common.js'

const context=z.object({
  job:z.string().trim().min(8).max(6000),
  primary:z.string().trim().min(2).max(240),
  secondary:z.string().trim().max(240),
  notes:z.string().trim().max(2600),
  minutes:z.number().int().min(10).max(120)
})
const entry=(by,body)=>({by,text:body,at:stamp()})
function summary(d){
  const {id,created,state,brief,context,candidate,finished,deadline}=d
  const last=d.runs?.at(-1)
  return {id,created,state,assigned:d.assigned,preview:!!d.preview,title:brief.title,primary:context.primary,minutes:context.minutes,candidate,finished,deadline,
    report:!!d.report,passed:last?.passed,total:last?.total}
}
export function candidateView(d,resuming=false){
  const {state,brief,context,started,deadline,changed,finished,reason}=d
  const view={state,title:brief.title,minutes:context.minutes,now:stamp(),finished,reason,preview:!!d.preview}
  if(state!=='live')return view
  if(resuming&&!d.preview)return {...view,started,deadline}
  return {...view,started,deadline,brief,files:d.files,chat:d.chat,assistant:d.assistant,
    example:d.example||d.exercise.base[0].input,trial:d.trials?.at(-1),change:changed?d.exercise.change:undefined,latest:d.runs.at(-1),runCount:d.runs.length,changed,
    testCount:(changed?d.exercise.updated:d.exercise.base).length}
}
const eventTypes=['tab_hidden','tab_visible','sharing_stopped','sharing_resumed','page_left','bulk_paste_blocked','screen_muted','screen_unmuted','focus_lost','focus_returned','capture_verified','capture_mismatch','capture_unavailable','code_copy','paste_blocked']
function event(d,type,info=''){
  if(d.events.length<450)d.events.push({at:stamp(),type,info})
}
function sync(d,b){
  d.lastSeen=stamp()
  if(b.files){
    const names=Object.keys(d.exercise.starter)
    assert(Object.keys(b.files).length===names.length&&names.every(k=>typeof b.files[k]==='string'&&b.files[k].length<=16000),'Invalid project files.')
    const modified=names.filter(k=>b.files[k]!==d.files[k])
    if(modified.length){
      d.files=Object.fromEntries(names.map(k=>[k,b.files[k]]))
      d.edits+=1
      if(d.editLog.length<200)d.editLog.push({at:stamp(),files:modified})
    }
  }
  if(Array.isArray(b.events)){
    for(const ev of b.events.slice(0,24)){
      if(!eventTypes.includes(ev?.type))continue
      const info=['code_copy','bulk_paste_blocked','paste_blocked'].includes(ev.type)?Math.max(0,Math.min(1e6,Number(ev.size)||0))+' characters':''
      event(d,ev.type,info)
      if(['sharing_stopped','screen_muted'].includes(ev.type))d.sharing=false
      if(['sharing_resumed','screen_unmuted'].includes(ev.type))d.sharing=true
      if(ev.type.startsWith('capture_'))d.capture=ev.type
      if(ev.type==='tab_hidden'||ev.type==='tab_visible')d.hidden=ev.type==='tab_hidden'
    }
  }
}
function addChange(d,trigger='55% of session time'){
  if(d.changed)return
  d.changed=stamp()
  d.changeAfterRun=d.runs.length
  d.changeTrigger=trigger
  d.scopeFiles={...d.files}
  d.beforeDiff=changes(d.exercise.starter,d.files)
  event(d,'requirement_changed',trigger)
  d.chat.push({...entry('manager',d.exercise.announcement),scope:true})
}
async function execute(d,kind='manual'){
  const cases=d.changed?d.exercise.updated:d.exercise.base
  const results=await runTests(d.files,cases)
  const logs=results.rows
  for(const t of logs)t.logs=t.logs.slice(0,4).map(l=>l.slice(0,120))
  const run={...results,at:stamp(),phase:d.changed?'revised':'original',kind,
    counts:{chat:d.chat.length,assistant:d.assistant.length,trials:d.trials?.length||0}}
  // Keep the previous files server-side. Only retain a bounded diff for each run.
  const previous=d.lastRunFiles||(d.runs.length===0?d.exercise.starter:null)
  if(previous){
    run.modified=Object.keys(previous).filter(k=>previous[k]!==d.files[k])
    if(run.modified.length){
      const patch=changes(previous,d.files)
      run.patch=patch.length>5000?patch.slice(0,5000)+'\n… excerpt ends here':patch
    }
  }
  if(kind==='final')delete d.lastRunFiles
  else d.lastRunFiles={...d.files}
  d.runs.push(run)
  return run
}
async function probe(d,llm,by='architect'){
  if(d.asked.length>=12)return
  try{
    const q=await architect(d,changes(d.exercise.starter,d.files),llm,by)
    d.lastProbe=stamp()
    if(by==='architect')d.probedEdits=d.edits
    d.chat.push(entry(by,q))
  }catch(e){
    if(!(e instanceof Problem))throw e
    d.chat.push(entry('system','The interviewer is temporarily unavailable. Your work is saved.'))
  }
}
async function analyze(d,tag,llm){
  try{
    d.report=await reporter(d,d.diff,llm)
    delete d.reportError
  }catch(e){
    d.reportError=e instanceof Problem?e.message:'Analysis is temporarily unavailable. Retry from the report.'
  }
  return persist(d,tag)
}
async function finish(d,tag,reason,llm){
  d.state='finished'
  d.reason=reason
  d.finished=reason==='timeout'?d.deadline:stamp()
  d.diff=changes(d.exercise.starter,d.files)
  if(d.scopeFiles)d.adaptationDiff=changes(d.scopeFiles,d.files)
  await execute(d,'final')
  const committed=await persist(d,tag)
  // A provider outage must never prevent submission or lose the final code.
  await analyze(d,committed,llm)
}
async function expire(rec,llm){
  const d=rec.data
  if(d.state==='live'&&stamp()>=d.deadline){
    try{await finish(d,rec.tag,'timeout',llm)}
    catch(e){if(e.status!==409)throw e;return read(d.id)}
    return read(d.id)
  }
  return rec
}
function begin(d,name,device){
  const start=stamp()
  Object.assign(d,{state:'live',lastSeen:start,candidate:name,device:hash(device),started:start,
    deadline:start+d.context.minutes*60000,files:{...d.exercise.starter},events:[],runs:[],assistant:[],
    chat:[entry('manager',d.exercise.welcome+' What will you check first?')],editLog:[],edits:0,asked:[],probedEdits:0,lastProbe:0,sharing:true})
}
const configActions=new Set(['provider','connect','disconnect'])
const staff=new Set(['list','detail','propose','approve','validate','regenerate','variation','email','release','report','archive','restore','rehearse',...configActions])
export async function service(b,auth,override){
  const action=b.action
  if(grantAction(action))return manageReviewer(action,auth)
  if(auth.guest)assert(!['connect','disconnect','email','variation'].includes(action),'Only the owner can use this action.',403)
  if(staff.has(action))assert(auth.manager,'Please sign in with your manager key.',401)
  if(configActions.has(action))return provider(action,b,auth.credential,override)
  const workspace=auth.guest?.workspace
  const getKey=()=>auth.guest?.key||aiKey(auth.credential)
  const limited=(model,id)=>id?async(...args)=>{await checkWorkspace(id,true);return model(...args)}:model
  let llm=limited(override||modelFor(getKey),workspace)
  function view(d){return {...managerView(d,auth.credential),emailAvailable:!auth.guest&&canEmail()}}
  if(action==='list'){
    const rows=await assessments()
    const out=[]
    for(const rec of rows.filter(r=>r.data.workspace===workspace))out.push(summary((await expire(rec,llm)).data))
    return out
  }
  if(action==='propose'){
    const ctx=parse(context,b.context)
    const brief=await plan(ctx,llm)
    const d={id:unique(16),state:'draft',workspace,created:stamp(),context:ctx,brief}
    await persist(d)
    return d
  }
  assert(typeof b.id==='string','Missing assessment ID.')
  let rec=await read(b.id)
  assert(rec,'Assessment not found.',404)
  assert(rec.data.kind!=='grant','Assessment not found.',404)
  if(staff.has(action)||rec.data.preview)assert(rec.data.workspace===workspace,'Assessment not found.',404)
  if(rec.data.preview){
    assert(auth.manager,'Manager access is required for a rehearsal.',403)
  }else if(!staff.has(action)){
    assert(typeof b.invite==='string'&&equal(rec.data.inviteHash,hash(b.invite)),'This invitation is invalid or no longer available.',404)
    const initial=rec.data
    if(initial.workspace)await checkWorkspace(initial.workspace)
    llm=limited(override||modelFor(()=>sessionKey(initial,b.invite)),initial.workspace)
    if(rec.data.state==='live')assert(equal(rec.data.device,hash(auth.device||'')),'This session is already active in another browser.',403)
  }
  rec=await expire(rec,llm)
  const {data:d,tag}=rec
  if(staff.has(action)){
    if(action==='detail')return view(d)
    if(action==='variation'){
      assert(d.validated&&!d.preview&&!d.origin&&['validated','ready','live','finished'].includes(d.state),'Choose an approved original assessment.')
      const assigned=text(b.assigned,90,1)
      const siblings=(await assessments()).map(r=>r.data).filter(x=>x.origin===d.id)
      const prior=siblings.find(x=>x.assigned===assigned)
      if(prior)return view(prior)
      assert(siblings.length<15,'This batch already has 15 variations.')
      const others=[d,...siblings]
      const brief=await plan({...d.context,variation:unique(6),exclude:others.map(x=>x.brief.title)},llm)
      assert(!others.some(x=>x.brief.title.toLowerCase()===brief.title.toLowerCase()),'Repeated brief. Retry this candidate.',422)
      const next={id:unique(16),origin:d.id,assigned,state:'draft',created:stamp(),context:d.context,brief}
      await persist(next)
      return view(next)
    }
    if(action==='rehearse'){
      assert(['validated','ready'].includes(d.state)&&d.validated,'Validate the exercise before rehearsal.')
      const rehearsal={id:unique(16),workspace,preview:true,created:stamp(),context:d.context,brief:d.brief,exercise:d.exercise}
      begin(rehearsal,'Manager rehearsal',auth.device||unique())
      event(rehearsal,'manager_rehearsal','No candidate invitation or screen sharing')
      await persist(rehearsal)
      return {id:rehearsal.id}
    }
    if(action==='report'){
      assert(d.state==='finished','This session is still open.')
      if(!d.report)await analyze(d,tag,llm)
      return view(d)
    }
    if(action==='approve'||action==='regenerate'){
      assert(d.state===(action==='approve'?'draft':'review'),'This project is no longer editable.')
      if(action==='approve'){
        d.brief=parse(briefSchema,b.brief)
        assert(!reviewBrief(d.brief,d.context.notes).mismatch,signatureHelp)
      }
      const built=await generate(d,llm)
      if(d.origin){
        const peers=(await assessments()).map(r=>r.data).filter(x=>x.id!==d.id&&(x.origin===d.origin||x.id===d.origin))
        const fingerprint=ex=>hash(Object.values(ex.starter).join('').replace(/\s/g,''))
        assert(!peers.some(x=>x.exercise&&fingerprint(x.exercise)===fingerprint(built.exercise)),'Duplicate project. Regenerate this variation.',422)
      }
      d.exercise=built.exercise
      d.pendingSource=built.source
      d.state='review'
      delete d.validationError
    }else if(action==='validate'){
      assert(d.state==='review'&&d.pendingSource,'Generate a project for review first.')
      try{d.exercise=await certify(d,llm)}
      catch(e){
        if(e instanceof Problem){d.validationError=e.message;await persist(d,tag)}
        throw e
      }
      delete d.pendingSource
      delete d.validationError
      d.validated=stamp()
      d.state='validated'
    }else if(action==='email'){
      assert(!d.delivery,'An invitation was already sent.')
      d.delivery=await sendInvite(view(d),b.to)
    }else if(action==='release'){
      assert(d.state==='validated'&&d.validated,'Validate the exercise before creating a link.')
      issue(d,auth.credential,getKey())
      d.state='ready'
    }else if(action==='archive'){
      assert(['draft','review','finished','ready','validated'].includes(d.state),'A live session cannot be archived.')
      d.previous=d.state
      d.state='archived'
    }else if(action==='restore'){
      assert(d.state==='archived','Not archived.')
      d.state=d.previous
      delete d.previous
    }
    await persist(d,tag)
    return view(d)
  }

  assert(['ready','live','finished'].includes(d.state),'This invitation is unavailable.',410)
  if(action==='room'||d.state==='finished')return candidateView(d,action==='room')
  if(action==='start'){
    assert(d.state==='ready'&&b.consent===true&&auth.device,'Consent and screen sharing are required.')
    assert(['monitor','window','browser'].includes(b.surface),'Choose a screen, window or tab before starting.')
    begin(d,text(b.name,90,2),auth.device)
    event(d,'consent_and_screen_share', ['monitor','window','browser'].includes(b.surface)?b.surface:'selected surface')
    await persist(d,tag)
    return candidateView(d)
  }
  assert(d.state==='live','Start the assessment first.')
  assert(['sync','run','trial','assistant','respond','finish'].includes(action),'Unknown operation.')
  const lastSeen=d.lastSeen||0
  if(!d.sharing&&!d.preview)assert(action==='sync'&&!b.files||action==='finish'&&!b.files||b.events?.some(ev=>ev.type==='sharing_resumed'||ev.type==='screen_unmuted'),'Resume sharing to edit.',403)
  sync(d,b)
  if(action==='finish'){
    await finish(d,tag,'submitted',llm)
    return candidateView(d)
  }
  if(action!=='sync')assert(d.sharing,'Resume screen sharing to continue.',403)
  const fraction=(stamp()-d.started)/(d.deadline-d.started)
  const timedChange=!d.changed && fraction>=0.55
  if(timedChange)addChange(d)
  if(action==='run'){
    assert(d.runs.length<80,'Run limit reached. The final submission includes a fresh run.')
    const r=await execute(d)
    const witnesses=d.exercise.bugs.map(bug=>r.rows[bug.caseIndex]||r.rows.find(t=>t.name===bug.witness))
    const fixed=witnesses.filter(t=>t?.ok).length
    if(!d.changed&&fixed>=Math.ceil(witnesses.length/2)&&r.passed>d.exercise.startingPass){
      addChange(d,fixed+' of '+witnesses.length+' isolated cases fixed')
      await execute(d,'scope')
    }
    if(d.asked.length===0||d.edits>d.probedEdits||d.runs.length%2===1&&stamp()-d.lastProbe>20000)await probe(d,llm)
  }else if(action==='trial'){
    const input=parse(z.record(z.string().regex(/^[a-zA-Z_][\w-]{0,60}$/),z.union([z.string().max(140),z.number(),z.boolean()])),b.input)
    assert(Object.keys(input).length<=30,'Use up to 30 input fields.')
    d.trials??=[]
    assert(d.trials.length<40,'Custom input limit reached.')
    const {rows}=await runTests(d.files,[{input,name:'Custom input'}])
    const {actual,error,logs}=rows[0]
    d.trials.push({at:stamp(),afterRun:d.runs.length,phase:d.changed?'revised':'original',input,actual,error,logs})
    event(d,'custom_input',error?'Execution error':'Completed')
  }else if(action==='respond'){
    assert(d.chat.length<88,'Interview message limit reached.')
    const to=b.to==='manager'?'manager':'architect'
    d.chat.push({...entry('candidate',text(b.text,1200)),to})
    await probe(d,llm,to)
  }else if(action==='assistant'){
    assert(d.assistant.length<60,'You have used all 30 assistant prompts.')
    const prompt=text(b.text,4000)
    const reason=promptRule(prompt,d.files,d.assistant)||promptRule(prompt,d.exercise.starter,d.assistant)
    const request=entry('candidate',prompt)
    if(reason){
      event(d,'assistant_'+reason+'_blocked')
      d.assistant.push({...request,flag:reason},entry('coach',reason==='bulk'?'That includes too much source. Ask a specific question in your own words.':refused))
    }else{
      try{
        const answer=await hint(d,prompt,llm)
        if(answer.blocked)event(d,'coach_response_filtered')
        d.assistant.push(request,entry('coach',answer.text))
      }catch(e){
        d.assistant.push(request,entry('system','The assistant could not respond. Your prompt has been logged.'))
      }
    }
  }else if(!timedChange&&d.sharing&&d.edits>d.probedEdits&&stamp()-d.lastProbe>65000&&stamp()-d.started>25000){
    await probe(d,llm)
  }else if(!b.files&&!b.events?.length&&!timedChange&&stamp()-lastSeen<18000){
    return candidateView(d)
  }
  const next=await persist(d,tag)
  if(stamp()>=d.deadline)await finish(d,next,'timeout',llm)
  return candidateView(d)
}
