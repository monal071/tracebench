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
  await assert.rejects(validateExercise({...project,cases:project.cases.slice(1)}),/isolating/)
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
  assert.equal(d.files['index.js'],project.index)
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
