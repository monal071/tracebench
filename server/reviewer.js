import {unique,hash,stamp,assert,equal} from './common.js'
import {read,persist} from './store.js'
import {seal,unseal,aiKey} from './credentials.js'

// One revocable reviewer workspace per installation. The bearer key can open
// a separate set of assessments and has a finite budget of model calls.
const grantId=hash('tracebench/reviewer/v1').slice(0,32)
const label='guest-credits'
export const grantAction=action=>['reviewer','grant','revoke'].includes(action)
function info(g){
  if(!g||g.revoked||g.expires<=stamp())return {enabled:false}
  return {enabled:true,expires:g.expires,remaining:g.remaining}
}
export async function manageReviewer(action,auth){
  assert(auth.manager&&!auth.guest,'Owner access required.',403)
  const rec=await read(grantId)
  if(action==='reviewer')return info(rec?.data)
  if(action==='revoke'){
    if(rec)await persist({id:grantId,kind:'grant',revoked:true},rec.tag)
    return {enabled:false}
  }
  const token='review_'+unique(24)
  const g={id:grantId,kind:'grant',workspace:unique(16),digest:hash(token),remaining:45,expires:stamp()+72*3600000,
    wrapped:seal(aiKey(token),aiKey(auth.credential),label)}
  await persist(g,rec?.tag)
  return {...info(g),token}
}
export async function reviewer(credential){
  if(!credential?.startsWith('review_'))return null
  const g=(await read(grantId))?.data
  if(!info(g).enabled||!equal(g.digest,hash(credential)))return null
  return {workspace:g.workspace,key:unseal(aiKey(credential),g.wrapped,label),...info(g)}
}
export async function checkWorkspace(id,consume=false,retries=3){
  const rec=await read(grantId)
  const g=rec?.data
  assert(info(g).enabled&&g.workspace===id,'Reviewer workspace expired or revoked.',403)
  if(consume){
    assert(g.remaining>0,'Reviewer AI allowance used. Existing evidence is still available.',503)
    g.remaining--
    try{await persist(g,rec.tag)}catch(e){
      if(e.status!==409||!retries)throw e
      return checkWorkspace(id,true,retries-1)
    }
  }
}
