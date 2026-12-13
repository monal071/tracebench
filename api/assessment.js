import {reviewer} from '../server/reviewer.js'
import {service} from '../server/service.js'
import {hash,unique,equal,Problem,assert} from '../server/common.js'
import {managerDigest} from '../server/access.js'

function cookies(req){
  const parts=(req.headers.cookie||'').split(/;\s*/).map(s=>s.split('='))
  return Object.fromEntries(parts)
}
function cookie(name,val,expires){
  return name+'='+val+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+expires+(process.env.VERCEL?'; Secure':'')
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Type','application/json')
  res.setHeader('X-Content-Type-Options','nosniff')
  const answer=(status,data)=>{res.statusCode=status;res.end(JSON.stringify(data))}
  try{
    const origin=req.headers.origin
    assert(!origin||new URL(origin).host===req.headers.host,'Invalid request origin.',403)
    assert(req.method==='POST'&&req.headers['content-type']?.startsWith('application/json'),'Expected a JSON POST.',405)
    assert(Number(req.headers['content-length']||0)<245760,'Request too large.',413)
    const b=typeof req.body==='string'?JSON.parse(req.body):req.body
    assert(b&&typeof b.action==='string','Missing action.')
    const c=cookies(req)
    const digest=process.env.MANAGER_KEY?hash(process.env.MANAGER_KEY):managerDigest
    let credential=''
    try{credential=decodeURIComponent(c.tb_manager||'')}catch{}
    const guest=await reviewer(credential)
    const manager=equal(digest,hash(credential))||!!guest
    if(b.action==='identity')return answer(200,{manager,guest:!!guest})
    if(b.action==='login'){
      assert(typeof b.key==='string'&&b.key.length>=16&&b.key.length<=128&&(equal(digest,hash(b.key))||await reviewer(b.key)),'Invalid or expired workspace key.',401)
      res.setHeader('Set-Cookie',cookie('tb_manager',encodeURIComponent(b.key),604800))
      return answer(200,{manager:true,guest:!equal(digest,hash(b.key))})
    }
    if(b.action==='logout'){
      res.setHeader('Set-Cookie',cookie('tb_manager','',0))
      return answer(200,{manager:false})
    }
    const device=c.tb_device||unique(24)
    if(!c.tb_device&&(b.action==='start'||b.action==='room'))
      res.setHeader('Set-Cookie',cookie('tb_device',device,86400))
    const data=await service(b,{manager,guest,device,credential:manager?credential:undefined})
    return answer(200,data)
  }catch(e){
    if(e instanceof Problem)return answer(e.status,{error:e.message})
    if(e instanceof SyntaxError)return answer(400,{error:'Invalid JSON.'})
    console.error('Tracebench API:',e.name,String(e.message).replace(/(?:Bearer|vercel_blob_rw_)\S+/gi,'[redacted]').slice(0,180))
    return answer(500,{error:'Could not complete this action. Retry, or check the project’s private storage connection.'})
  }
}
