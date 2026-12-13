import {z} from 'zod'
import {issue,managerView,aiKey,sessionKey,modelFor,provider} from './credentials.js'
import {ask,plan,briefSchema,promptRule,refused,hint,architect,reporter} from './ai.js'
import {generate} from './generate.js'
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
  return {id,created,state,preview:!!d.preview,title:brief.title,primary:context.primary,minutes:context.minutes,candidate,finished,deadline,
    report:!!d.report,passed:last?.passed,total:last?.total}
}
export function candidateView(d){
  const {state,brief,context,started,deadline,changed,finished,reason}=d
  const view={state,title:brief.title,minutes:context.minutes,now:stamp(),finished,reason,preview:!!d.preview}
  if(state!=='live')return view
  return {...view,started,deadline,brief,files:d.files,chat:d.chat,assistant:d.assistant,
    change:changed?d.exercise.change:undefined,latest:d.runs.at(-1),runCount:d.runs.length,changed,
    testCount:(changed?d.exercise.updated:d.exercise.base).length}
}
const eventTypes=['tab_hidden','tab_visible','sharing_stopped','sharing_resumed','page_left','bulk_paste_blocked','screen_muted','screen_unmuted']
function event(d,type,info=''){
  if(d.events.length<450)d.events.push({at:stamp(),type,info})
}
function sync(d,b){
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
      const info=ev.type==='bulk_paste_blocked'?Math.max(0,Math.min(1e6,Number(ev.size)||0))+' characters':''
      event(d,ev.type,info)
      if(ev.type==='sharing_stopped')d.sharing=false
      if(ev.type==='sharing_resumed')d.sharing=true
    }
  }
}
function addChange(d){
  if(d.changed)return
  d.changed=stamp()
  d.changeAfterRun=d.runs.length
  d.chat.push({...entry('manager',d.exercise.announcement),scope:true})
}
async function execute(d,kind='manual'){
  const cases=d.changed?d.exercise.updated:d.exercise.base
  const results=await runTests(d.files,cases)
  const logs=results.rows
  for(const t of logs)t.logs=t.logs.slice(0,4).map(l=>l.slice(0,120))
  const run={...results,at:stamp(),phase:d.changed?'revised':'original',kind}
  d.runs.push(run)
  return run
}
async function probe(d,llm){
  if(d.asked.length>=12)return
  try{
    const q=await architect(d,changes(d.exercise.starter,d.files),llm)
    d.lastProbe=stamp()
    d.probedEdits=d.edits
    d.chat.push(entry('architect',q))
  }catch(e){
    if(!(e instanceof Problem))throw e
    d.chat.push(entry('system','The architect is temporarily unavailable. Your work is saved.'))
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
  Object.assign(d,{state:'live',candidate:name,device:hash(device),started:start,
    deadline:start+d.context.minutes*60000,files:{...d.exercise.starter},events:[],runs:[],assistant:[],
    chat:[entry('manager',d.exercise.welcome)],editLog:[],edits:0,asked:[],probedEdits:0,lastProbe:0,sharing:true})
}
const configActions=new Set(['provider','connect','disconnect'])
const staff=new Set(['list','detail','propose','approve','release','report','archive','restore','rehearse',...configActions])
export async function service(b,auth,override){
  const action=b.action
  if(staff.has(action))assert(auth.manager,'Please sign in with your manager key.',401)
  if(configActions.has(action))return provider(action,b,auth.credential,override)
  let llm=override||modelFor(()=>aiKey(auth.credential))
  if(action==='list'){
    const rows=await assessments()
    const out=[]
    for(const rec of rows)out.push(summary((await expire(rec,llm)).data))
    return out
  }
  if(action==='propose'){
    const ctx=parse(context,b.context)
    const brief=await plan(ctx,llm)
    const d={id:unique(16),state:'draft',created:stamp(),context:ctx,brief}
    await persist(d)
    return d
  }
  assert(typeof b.id==='string','Missing assessment ID.')
  let rec=await read(b.id)
  assert(rec,'Assessment not found.',404)
  if(rec.data.preview){
    assert(auth.manager,'Manager access is required for a rehearsal.',403)
  }else if(!staff.has(action)){
    assert(typeof b.invite==='string'&&equal(rec.data.inviteHash,hash(b.invite)),'This invitation is invalid or no longer available.',404)
    const initial=rec.data
    llm=override||modelFor(()=>sessionKey(initial,b.invite))
    if(rec.data.state==='live')assert(equal(rec.data.device,hash(auth.device||'')),'This session is already active in another browser.',403)
  }
  rec=await expire(rec,llm)
  const {data:d,tag}=rec
  if(staff.has(action)){
    if(action==='detail')return managerView(d,auth.credential)
    if(action==='rehearse'){
      assert(['validated','ready'].includes(d.state)&&d.validated,'Validate the exercise before rehearsal.')
      const rehearsal={id:unique(16),preview:true,created:stamp(),context:d.context,brief:d.brief,exercise:d.exercise}
      begin(rehearsal,'Manager rehearsal',auth.device||unique())
      event(rehearsal,'manager_rehearsal','No candidate invitation or screen sharing')
      await persist(rehearsal)
      return {id:rehearsal.id}
    }
    if(action==='report'){
      assert(d.state==='finished','This session is still open.')
      if(!d.report)await analyze(d,tag,llm)
      return managerView(d,auth.credential)
    }
    if(action==='approve'){
      assert(d.state==='draft','Only drafts can be edited.')
      d.brief=parse(briefSchema,b.brief)
      d.exercise=await generate(d,llm)
      d.validated=stamp()
      d.state='validated'
    }else if(action==='release'){
      assert(d.state==='validated'&&d.validated,'Validate the exercise before creating a link.')
      issue(d,auth.credential)
      d.state='ready'
    }else if(action==='archive'){
      assert(['draft','finished','ready','validated'].includes(d.state),'A live session cannot be archived.')
      d.previous=d.state
      d.state='archived'
    }else if(action==='restore'){
      assert(d.state==='archived','Not archived.')
      d.state=d.previous
      delete d.previous
    }
    await persist(d,tag)
    return managerView(d,auth.credential)
  }

  assert(['ready','live','finished'].includes(d.state),'This invitation is unavailable.',410)
  if(action==='room'||d.state==='finished')return candidateView(d)
  if(action==='start'){
    assert(d.state==='ready'&&b.consent===true&&auth.device,'Consent and screen sharing are required.')
    begin(d,text(b.name,90,2),auth.device)
    event(d,'consent_and_screen_share', ['monitor','window','browser'].includes(b.surface)?b.surface:'selected surface')
    await persist(d,tag)
    return candidateView(d)
  }
  assert(d.state==='live','Start the assessment first.')
  assert(['sync','run','assistant','respond','finish'].includes(action),'Unknown operation.')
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
    const madeProgress=r.passed>d.exercise.startingPass
    if(!d.changed&&(madeProgress||d.runs.length>=2)){
      addChange(d)
      await execute(d,'scope')
    }
    if(d.asked.length===0||d.runs.length%2===1&&stamp()-d.lastProbe>20000)await probe(d,llm)
  }else if(action==='respond'){
    assert(d.chat.length<88,'Interview message limit reached.')
    d.chat.push(entry('candidate',text(b.text,1200)))
    await probe(d,llm)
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
  }else if(!b.files&&!b.events?.length&&!timedChange){
    return candidateView(d)
  }
  const next=await persist(d,tag)
  if(stamp()>=d.deadline)await finish(d,next,'timeout',llm)
  return candidateView(d)
}
