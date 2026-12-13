import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto'
import {assert,hash,unique,Problem} from './common.js'
import {readSettings,writeSettings} from './store.js'
import {ask,gemini} from './ai.js'

// Independent keys for link recovery and inference. No raw manager or invite
// credential, or decryptable API key, lives in an assessment document.
function derive(secret,label){
  assert(typeof secret==='string'&&secret.length>=16,'Missing workspace credentials.',401)
  return Buffer.from(hkdfSync('sha256',secret,process.env.KEY_PEPPER||'Tracebench/v1',label,32))
}
export function seal(key,plaintext,aad){
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(aad))
  const buf=Buffer.concat([cipher.update(plaintext),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),buf]).toString('base64url')
}
export function unseal(key,token,aad){
  try{
    const data=Buffer.from(token,'base64url')
    const decipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
    decipher.setAuthTag(data.subarray(12,28))
    decipher.setAAD(Buffer.from(aad))
    return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()])
  }catch{throw new Problem('The workspace key was rotated. Reconnect Gemini and create a new invitation.',409)}
}
export const aiKey=secret=>derive(secret,'workspace-inference')
export function issue(d,credential,inferenceKey=aiKey(credential)){
  const token=unique(24)
  d.inviteHash=hash(token)
  d.sealedInvite=seal(derive(credential,'manager-invite'),token,d.id)
  d.sealedAI=seal(derive(token,'session-inference'),inferenceKey,d.id)
}
export function managerView(d,credential){
  const {sealedInvite,sealedAI,device,inviteHash,pendingSource,lastRunFiles,probeFiles,lastEdits,scopeFiles,workspace,...out}=d
  if(sealedInvite&&['ready','live'].includes(d.state)){
    try{out.invite=unseal(derive(credential,'manager-invite'),sealedInvite,d.id).toString()}
    catch{out.keyChanged=true}
  }
  return out
}
export const sessionKey=(d,token)=>unseal(derive(token,'session-inference'),d.sealedAI,d.id)
const models=['gemini-3.5-flash','gemini-3.1-flash-lite','gemini-3.8-flash','gemini-2.5-flash']
function info(entry){
  return {connected:!!(entry?.encrypted||process.env.GEMINI_API_KEY||process.env.OPENAI_API_KEY||process.env.AI_GATEWAY_API_KEY),
    model:entry?.model||process.env.AI_MODEL||models[0],updated:entry?.updated,stored:!!entry?.encrypted,models}
}
export async function provider(action,params,credential,check=ask){
  const current=await readSettings()
  if(action==='provider')return info(current)
  if(action==='disconnect'){
    await writeSettings({disabled:true})
    return info(null)
  }
  assert(models.includes(params.model),'Select a supported Gemini model.')
  let secret=params.secret?.trim()
  if(!secret&&current?.encrypted)secret=unseal(aiKey(credential),current.encrypted,current.model).toString()
  assert(typeof secret==='string'&&secret.length>=20&&secret.length<=256&&!/\s/.test(secret),'Enter a valid Gemini API key.')
  const test=await check('connection tester','Respond with exactly {"status":"ready"}.',{},520,gemini(secret,params.model))
  assert(test.status==='ready','Gemini did not return a valid connection check. The existing settings are unchanged.',502)
  const entry={model:params.model,updated:Date.now(),encrypted:seal(aiKey(credential),secret,params.model)}
  await writeSettings(entry)
  const saved=await readSettings()
  assert(saved?.encrypted===entry.encrypted,'The settings could not be verified. Retry saving.',503)
  return info(saved)
}

// Resolve settings once per request and only if an inference is needed.
export function modelFor(getKey){
  let cached
  async function load(){
    const saved=await readSettings()
    if(saved?.encrypted)return gemini(unseal(getKey(),saved.encrypted,saved.model).toString(),saved.model)
    if(!process.env.GEMINI_API_KEY&&!process.env.OPENAI_API_KEY&&!process.env.AI_GATEWAY_API_KEY&&!process.env.USE_VERCEL_GATEWAY){
      throw new Problem('Connect Gemini in AI settings before generating an assessment.',503)
    }
    return null
  }
  return async(role,task,data,limit)=>ask(role,task,data,limit,await (cached??=load()))
}
