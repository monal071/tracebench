import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {service} from '../server/service.js'
import {read,persist} from '../server/store.js'
import {runTests} from '../server/runner.js'
import {validateExercise} from '../server/generate.js'
import {promptRule,hint} from '../server/ai.js'

let directory
before(async()=>{
  // Tests never touch production storage or a paid model, even on Vercel.
  for(const k of ['BLOB_STORE_ID','BLOB_READ_WRITE_TOKEN','VERCEL'])delete process.env[k]
  directory=process.env.LOCAL_DIR=await mkdtemp(join(tmpdir(),'tracebench-test-'))
})
after(()=>rm(directory,{recursive:true,force:true}))
const brief={title:'Shipping fee calculation',summary:'Calculate shipping fees for customer orders.',contract:'Given a total and express flag, return whole rupees.',rules:['Shipping costs 50 below 500, otherwise free.','Express adds 30.'],symptom:'Some orders are overcharged.'}
const context={job:'Pricing engineer on the checkout team',primary:'JavaScript',secondary:'Tests',notes:'Order shipping',minutes:30}
const c=(total,express)=>({name:String(total)+(express?' expedited':' standard'),input:{total,express}})
const project={index:'const base = require("./base.js");\nconst extra = require("./extra.js");\nmodule.exports = ({total,express}) => base(total) + extra(express);',
  modules:[{name:'base.js',code:'module.exports = total => total >= 500 ? 0 : 50',correct:'>=',broken:'>',cause:'Threshold boundary'},
    {name:'extra.js',code:'module.exports = flag => flag ? 30 : 0',correct:'30',broken:'15',cause:'Wrong surcharge'}],
  cases:[c(500,false),c(250,true),c(499,false),c(800,false),c(500,true),c(600,true)],
  change:'Increase the express fee to 40.',
  revision:{name:'extra.js',code:'module.exports = flag => flag ? 40 : 0'},extra:[c(200,true),c(900,true)]}
const calls=[]
async function language(role,task,data){
  calls.push({role,data})
  if(role==='assessment code author')return project
  if(role==='engineering manager'&&task.includes('Design one'))return brief
  if(role==='independent software QA lead')return {valid:true,reason:'Both defects reproduced independently.'}
  if(role.includes('architect'))return {angle:'why',file:'malicious hint'}
  if(role.includes('reviewer'))return {summary:'Completed the exercise.',reasoning:'Explained a test.',adaptability:'Revised surcharge.',implementation:'Two changes.',prompting:'One request.',strengths:['Tested'],followUps:['What else would you test?']}
  if(role==='coding coach')return {message:'How does the observed total differ from your expectation?',safe:true}
  return {message:'Welcome to the checkout team.'}
}
const owner={manager:true,credential:'a-test-only-credential-from-fixture'}
const device={device:'test-browser'}
const manager=(action,params={})=>service({action,...params},owner,language)
async function open(){
  const d=await manager('propose',{context})
  const id=d.id
  await assert.rejects(manager('release',{id}),/Validate/)
  await manager('approve',{id,brief})
  await manager('validate',{id})
  const link=await manager('release',{id})
  const candidate=(action,params={},llm=language)=>service({action,id,invite:link.invite,...params},device,llm)
  await assert.rejects(candidate('start',{name:'Test'}),/Consent/)
  const start=await candidate('start',{name:'Test engineer',consent:true,surface:'browser'})
  return {candidate,id,start}
}

test('real QuickJS modules isolate globals, reject invalid syntax, capture logs and enforce CPU timeout',async()=>{
  const exec=async code=>(await runTests({'index.js':'module.exports = '+code},[{input:{},expected:42}])).rows[0]
  const good=await exec('()=>{console.log("running");return 42}')
  assert.equal(good.ok,true)
  assert.deepEqual(good.logs,['running'])
  assert.match((await exec('()=>process.env')).error,/not defined/)
  assert.match((await exec('()=>fetch("x")')).error,/not defined/)
  assert.match((await exec('()=>require("fs")')).error,/Unknown project/)
  assert.match((await exec('()=>{while(true){}}')).error,/limit/)
  assert.match((await exec('(')).error,/index.js/)
  assert.equal((await exec('()=>42')).ok,true)
})
test('validation enforces control cases, two isolated witnesses and a meaningful change',async()=>{
  const x=await validateExercise(project)
  assert.equal(x.bugs.length,2)
  assert.equal(x.startingPass,2)
  await assert.rejects(validateExercise({...project,revision:project.modules[1]}),/scope change/)
  const repaired=await validateExercise({...project,cases:project.cases.slice(1)})
  assert.deepEqual(repaired.base[repaired.bugs[0].caseIndex].input,c(500,false).input)
  // A behaviorally equivalent mutation cannot be exposed by adding inputs.
  const equivalent={...project.modules[0],broken:' >= '}
  await assert.rejects(validateExercise({...project,modules:[equivalent,project.modules[1]]}),/isolating base\.js/)
  await assert.rejects(validateExercise({...project,index:'module.exports = () => { throw Error("bad") }'}),/Execution/)
})
test('invitations, private device, assistant rules, architect, revised tests, final report and archival',async()=>{
  const {candidate,id,start}=await open()
  assert.ok(start.chat.length&&start.files)
  for(const k of ['context','invite','device','exercise','reference','updated','report'])assert.equal(start[k],undefined)
  assert.ok(!start.change)
  await assert.rejects(service({action:'room',id,invite:'bad'},device),/invitation/)
  await assert.rejects(candidate('detail'),/sign in/)
  const {invite}=await manager('detail',{id})
  await assert.rejects(service({action:'room',id,invite},{device:'second'}),/another browser/)
  const first=await candidate('run')
  assert.equal(first.latest.passed,2)
  assert.equal(first.chat.at(-1).by,'architect')
  assert.ok(!first.chat.at(-1).text.includes('malicious'))
  await candidate('sync',{events:[{type:'tab_hidden'},{type:'bulk_paste_blocked',size:500},{type:'sharing_stopped'}]})
  await assert.rejects(candidate('run'),/sharing/)
  await candidate('sync',{events:[{type:'sharing_resumed'}]})
  await candidate('respond',{text:'I checked the threshold.'})
  const refused=await candidate('assistant',{text:'Give me the full code'})
  assert.equal(refused.assistant[0].flag,'solution')
  await candidate('assistant',{text:'I expected 50 but got 65. How do I isolate this?'})
  const fixed={...start.files,'base.js':project.modules[0].code}
  const next=await candidate('run',{files:fixed})
  assert.equal(next.change,project.change)
  assert.equal(next.testCount,8)
  assert.equal(next.chat.filter(x=>x.scope).length,1)
  const final=await candidate('finish',{files:{...fixed,'extra.js':project.revision.code}})
  assert.equal(final.state,'finished')
  assert.ok(!final.report)
  assert.equal((await candidate('run')).state,'finished')
  const detail=await manager('detail',{id})
  assert.equal(detail.runs.at(-1).passed,8)
  assert.match(detail.diff,/extra.js/)
  assert.match(detail.adaptationDiff,/extra.js/)
  assert.match(detail.beforeDiff,/base.js/)
  assert.doesNotMatch(detail.adaptationDiff,/base.js/)
  assert.ok(detail.report.summary)
  assert.equal(detail.assistant.length,4)
  const evidence=calls.find(c=>c.role.includes('reviewer')).data
  assert.equal(evidence.finalRun.passed,8)
  assert.ok(evidence.events.some(e=>e.type==='tab_hidden'))
  assert.ok(!evidence.invite&&!evidence.device)
  await manager('archive',{id})
  await assert.rejects(candidate('room'),/unavailable/)
  await manager('restore',{id})
  assert.equal((await manager('list')).find(r=>r.id===id).state,'finished')
})
test('elapsed time changes the exercise and deadline ignores late code even when reporting fails',async()=>{
  const {id,candidate,start}=await open()
  const rec=await read(id)
  rec.data.started=Date.now()-200000
  rec.data.deadline=Date.now()+100000
  await persist(rec.data,rec.tag)
  await assert.rejects(persist(rec.data,rec.tag),/update/)
  assert.equal((await candidate('sync')).change,project.change)
  const latest=await read(id)
  latest.data.deadline=Date.now()-2000
  await persist(latest.data,latest.tag)
  const expired=await candidate('run',{files:{...start.files,'index.js':''}},async()=>{throw Error('offline')})
  assert.equal(expired.reason,'timeout')
  const d=await manager('detail',{id})
  assert.equal(d.files['service.js'],project.index)
  assert.ok(d.reportError)
  assert.ok((await manager('report',{id})).report)
})
test('assistant rejects long input, complete source and unsafe model responses',async()=>{
  assert.equal(promptRule('x'.repeat(780),{}),'bulk')
  assert.equal(promptRule(project.index,{'index.js':project.index}),'bulk')
  assert.equal(promptRule('What is a boundary value?',{}),'')
  const reply=await hint({brief,assistant:[],runs:[]},'Help',async()=>({safe:true,message:'module.exports = () => 123'}))
  assert.equal(reply.blocked,true)
})
test('private provider settings reject unauthorized reads and writes and never return the key',async()=>{
  const {readSettings}=await import('../server/store.js')
  const {unseal,aiKey,sessionKey}=await import('../server/credentials.js')
  const secret='test-placeholder-credential-not-real'
  const model='gemini-3.5-flash'
  await assert.rejects(service({action:'provider'},device),/sign in/)
  await assert.rejects(service({action:'connect',secret,model},device),/sign in/)
  const info=await service({action:'connect',secret,model},owner,async(_,task,data,budget,cfg)=>{
    assert.equal(cfg.key,secret)
    assert.equal(cfg.endpoint,'https://generativelanguage.googleapis.com/v1beta/openai')
    return {status:'ready'}
  })
  assert.equal(info.connected,true)
  const saved=await readSettings()
  assert.ok(!JSON.stringify([info,saved]).includes(secret))
  assert.equal(unseal(aiKey(owner.credential),saved.encrypted,model).toString(),secret)
  assert.throws(()=>unseal(aiKey('a-different-credential'),saved.encrypted,model))
  const {id}=await open()
  const managed=await manager('detail',{id})
  const stored=(await read(id)).data
  assert.ok(!JSON.stringify(stored).includes(managed.invite))
  assert.ok(!JSON.stringify(managed).includes(stored.sealedAI))
  assert.equal(unseal(sessionKey(stored,managed.invite),saved.encrypted,model).toString(),secret)
  assert.throws(()=>sessionKey(stored,'not-the-invitation'))
  await manager('disconnect')
  assert.ok(!(await readSettings()).encrypted)
})
test('a manager rehearsal is separate from the real invitation and inaccessible to candidates',async()=>{
  const {id}=await manager('propose',{context})
  await manager('approve',{id,brief})
  await manager('validate',{id})
  const {id:preview}=await manager('rehearse',{id})
  assert.notEqual(id,preview)
  assert.ok((await manager('room',{id:preview})).preview)
  await assert.rejects(service({action:'room',id:preview},device),/Manager access/)
  await assert.rejects(service({action:'rehearse',id},device),/sign in/)
  assert.equal((await manager('run',{id:preview})).latest.passed,2)
  await manager('finish',{id:preview})
  assert.ok((await manager('detail',{id:preview})).report)
  assert.equal((await manager('detail',{id})).state,'validated')
  const {invite}=await manager('release',{id})
  await assert.rejects(service({action:'room',id:preview,invite},device),/Manager access/)
  assert.equal((await service({action:'room',id,invite},device)).state,'ready')
})
test('duplicate model cases become unique reviewed boundary inputs, keeping a changed-rule witness',async()=>{
  const x=await validateExercise({...project,extra:[c(600,true),c(250,true)]})
  assert.equal(x.updated.length,8)
  assert.equal(new Set(x.updated.map(t=>JSON.stringify(t.input))).size,x.updated.length)
  const old=await runTests(x.reference,x.updated.slice(x.base.length))
  assert.ok(old.passed<old.total)
})

test('review requires independent validation after code approval and blocks stale or rejected projects',async()=>{
  const {id}=await manager('propose',{context})
  const review=await manager('approve',{id,brief})
  assert.equal(review.state,'review')
  assert.equal(review.validated,undefined)
  assert.equal(review.pendingSource,undefined)
  assert.equal(Object.keys(review.exercise.starter).length,7)
  await assert.rejects(manager('release',{id}),/Validate/)
  await assert.rejects(manager('rehearse',{id}),/Validate/)
  await assert.rejects(service({action:'validate',id},owner,async()=>({valid:false,reason:'Incorrect boundary'})),/Incorrect boundary/)
  assert.equal((await manager('detail',{id})).state,'review')
  const rec=await read(id)
  rec.data.exercise.starter['api.js']='bad'
  await persist(rec.data,rec.tag)
  await assert.rejects(manager('validate',{id}),/Code changed/)
  await manager('regenerate',{id})
  const d=await manager('validate',{id})
  assert.ok(d.validated)
  for(const file of Object.keys(d.exercise.starter)){
    const files={...d.exercise.reference,[file]:'throw Error("reached")'}
    const out=await runTests(files,d.exercise.base)
    assert.ok(out.rows.some(t=>t.error?.includes('reached')),file+' must be exercised')
  }
})
test('duplicate runs do not change scope, custom trials and focus activity are recorded separately',async()=>{
  const {id,candidate}=await open()
  await candidate('run')
  assert.equal((await candidate('run')).changed,undefined)
  const result=await candidate('trial',{input:{total:100,express:true}})
  assert.equal(result.trial.actual,65)
  assert.equal(result.runCount,2)
  await candidate('sync',{events:[{type:'screen_muted'},{type:'capture_mismatch'},{type:'focus_lost'}]})
  await assert.rejects(candidate('run'),/sharing/)
  await candidate('sync',{events:[{type:'screen_unmuted'},{type:'capture_verified'}]})
  const r=await candidate('respond',{text:'These fees affect customer totals.',to:'manager'})
  assert.equal(r.chat.at(-1).by,'manager')
  const d=await manager('detail',{id})
  assert.equal(d.sharing,true)
  assert.equal(d.capture,'capture_verified')
  assert.ok(d.events.some(e=>e.type==='focus_lost'))
})
test('architect uses changed identifiers and exact line, and discards model-supplied hints',async()=>{
  const {candidate,start}=await open()
  const files={...start.files,'base.js':'module.exports = function shippingCost(total) {\n  return total >= 500 ? 0 : 50\n}'}
  const next=await candidate('run',{files},async(role,task,data)=>{
    assert.equal(role,'senior software architect')
    assert.ok(data.edits[0].symbols.includes('shippingCost'))
    return {question:'Why did you change shippingCost here?',edit:0,symbol:'shippingCost'}
  })
  assert.match(next.chat.at(-1).text,/base.js.*lines 1.*Why did you change shippingCost here/)
  const second=await candidate('respond',{text:'The order is above the minimum.'},async()=>({question:'Why not change the fee to 40?',symbol:'answer',edit:345}))
  assert.doesNotMatch(second.chat.at(-1).text,/40|answer|fee/)
  assert.match(second.chat.at(-1).text,/shippingCost/)
})
test('batch labels are idempotent, require unique briefs and reject duplicate projects',async()=>{
  const {id}=await open()
  await assert.rejects(manager('variation',{id,assigned:'A'}),/Repeated brief/)
  const request={action:'variation',id,assigned:'Candidate A'}
  const variation=await service(request,owner,async()=>({...brief,title:'Warehouse delivery costs'}))
  assert.equal(variation.state,'draft')
  assert.equal((await service(request,owner,language)).id,variation.id)
  await assert.rejects(manager('approve',{id:variation.id,brief:variation.brief}),/Duplicate/)
})
test('reviewer gets isolated access, a finite quota and revocable invitations',async()=>{
  const {reviewer}=await import('../server/reviewer.js')
  const original=await manager('propose',{context})
  await assert.rejects(service({action:'grant'},device),/Owner/)
  const {token}=await manager('grant')
  const guest=await reviewer(token)
  const auth={manager:true,credential:token,guest}
  const request=(action,p={})=>service({action,...p},auth,language)
  assert.deepEqual(await request('list'),[])
  await assert.rejects(request('detail',{id:original.id}),/not found/)
  for(const k of ['connect','disconnect','grant','email','variation'])await assert.rejects(request(k),/owner/i)
  const {id}=await request('propose',{context})
  await request('approve',{id,brief})
  await request('validate',{id})
  const {invite}=await request('release',{id})
  await assert.rejects(manager('detail',{id}),/not found/)
  assert.equal((await service({action:'room',id,invite},device)).state,'ready')
  assert.ok((await manager('reviewer')).remaining<45)
  await manager('revoke')
  assert.equal(await reviewer(token),null)
  await assert.rejects(service({action:'room',id,invite},device),/revoked/)
})
test('delivery uses server origin, single recipient and stable idempotency key without sending mail',async()=>{
  const {sendInvite}=await import('../server/delivery.js')
  const env=process.env
  env.RESEND_API_KEY='test';env.INVITE_FROM='test@example.org';env.APP_ORIGIN='https://example.org'
  const view={id:'id',invite:'token',state:'ready',context,brief}
  const posts=[]
  const post=async(url,opt)=>{posts.push(opt);return {ok:true,json:async()=>({id:'success'})}}
  await assert.rejects(sendInvite(view,'a@example.org,b@example.org',post),/one valid/)
  for(let i=0;i<2;i++)await sendInvite(view,'a@example.org',post)
  assert.ok(posts[0].body.includes('https://example.org/#invite/id/token'))
  assert.equal(posts[0].headers['Idempotency-Key'],posts[1].headers['Idempotency-Key'])
  delete env.RESEND_API_KEY;delete env.INVITE_FROM;delete env.APP_ORIGIN
})

test('brief repair preserves business amounts and refuses a positional signature on approval',async()=>{
  const {reviewBrief}=await import('../src/briefReview.js')
  const notes='At ₹500 standard shipping is free. Below that it costs ₹50. Express adds ₹30.'
  const bad={...brief,contract:'solve(total, express) returns a number.',rules:['Free from 500.','Express adds 30.']}
  const good={...brief,contract:'solve(input) accepts total and express fields. Return whole rupees.'}
  assert.deepEqual(reviewBrief(bad,notes),{mismatch:true,missing:['50']})
  assert.deepEqual(reviewBrief({...good,rules:['Above 1000.00','No surcharge']},'Above ₹1,000'),{mismatch:false,missing:[]})
  let count=0
  const d=await service({action:'propose',context:{...context,notes}},owner,async(_,task,data)=>{
    count++
    if(!data.previous)return bad
    assert.deepEqual(data.correction.checkQuantities,['50'])
    return good
  })
  assert.equal(count,2)
  assert.deepEqual(d.brief,good)
  await assert.rejects(manager('approve',{id:d.id,brief:bad}),/solve\(input\)/)
  assert.equal((await manager('detail',{id:d.id})).state,'draft')
})
test('candidate reconnect keeps code behind onboarding and preserves the timed change',async()=>{
  const {candidate,id}=await open()
  await candidate('sync',{events:[{type:'sharing_stopped'}]})
  const room=await candidate('room')
  assert.equal(room.state,'live')
  assert.equal(room.files,undefined)
  assert.equal(room.chat,undefined)
  const rec=await read(id)
  rec.data.started=Date.now()-200000
  rec.data.deadline=Date.now()+100000
  await persist(rec.data,rec.tag)
  const resumed=await candidate('sync',{events:[{type:'sharing_resumed'}]})
  assert.equal(resumed.change,project.change)
  assert.ok(resumed.files['index.js'])
  assert.equal((await candidate('sync')).chat.filter(m=>m.scope).length,1)
})
test('report ties edits, custom runs and discussion to the corresponding test run',async()=>{
  const {evidenceBeforeRun}=await import('../src/evidence.js')
  const {candidate,id,start}=await open()
  await candidate('run')
  await candidate('trial',{input:{total:500,express:false}})
  await candidate('respond',{to:'manager',text:'At the threshold checkout should be free.'})
  await candidate('run',{files:{...start.files,'base.js':project.modules[0].code}})
  await candidate('trial',{input:{total:100,express:true}})
  let evidence
  await candidate('finish',{},async(role,task,data)=>{
    evidence=data
    return language(role,task,data)
  })
  const d=await manager('detail',{id})
  assert.deepEqual(d.runs.map(r=>r.kind),['manual','manual','scope','final'])
  assert.match(d.runs[1].patch,/base\.js/)
  assert.deepEqual(d.runs[1].modified,['base.js'])
  assert.deepEqual(d.runs[2].modified,[])
  assert.ok(!d.lastRunFiles)
  const items=d.runs.map((_,i)=>evidenceBeforeRun(d,i))
  assert.deepEqual(items.map(group=>group.filter(e=>e.by==='trial').length),[0,1,0,1])
  assert.ok(items[1].some(e=>e.text?.includes('checkout should be free')))
  assert.equal(items[2].filter(e=>e.scope).length,1)
  assert.deepEqual(evidence.customRuns.map(t=>[t.phase,t.result]),[['original',50],['revised',65]])
  assert.equal(evidence.trialCount,2)
  assert.equal(evidence.finalRun.total,8)
  assert.ok(!evidence.device&&!evidence.invite)
})

test('approval preserves recovered controls through review, rehearsal and the mid-interview change',async()=>{
  const {id}=await manager('propose',{context})
  const allFail={...project,cases:[c(500,false),c(250,true),c(499,true),c(500,true),c(600,true)]}
  const review=await service({action:'approve',id,brief},owner,async()=>allFail)
  assert.equal(review.state,'review')
  assert.equal(review.exercise.startingPass,1)
  assert.equal(review.exercise.base.length,6)
  await assert.rejects(manager('release',{id}),/Validate/)
  const approved=await manager('validate',{id})
  assert.deepEqual(approved.exercise.base,review.exercise.base)
  const preview=await manager('rehearse',{id})
  const first=await manager('run',preview)
  assert.equal(first.latest.passed,1)
  assert.equal(first.change,undefined)
  const files={...first.files,'base.js':project.modules[0].code}
  const next=await manager('run',{id:preview.id,files})
  assert.equal(next.change,project.change)
  assert.equal(next.testCount,8)
  await manager('finish',{id:preview.id,files:approved.exercise.revised})
  const final=await manager('detail',{id:preview.id})
  assert.equal(final.runs.at(-1).passed,8)
})
