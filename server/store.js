import {get,put,list,head,BlobPreconditionFailedError} from '@vercel/blob'
import {mkdir,readFile,readdir,writeFile,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {assert,Problem,unique,hash} from './common.js'

const dataPath=()=>process.env.LOCAL_DIR || '.local'
const remote=()=>Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)
function localOnly(){
  assert(!process.env.VERCEL,'Connect a private Vercel Blob store and redeploy.',503)
}
const prefix='tracebench/v1/'
const settingsPath='tracebench/config/gemini.json'
export async function readSettings(){
  if(remote()){
    const result=await get(settingsPath,{access:'private',useCache:false})
    return result?new Response(result.stream).json():null
  }
  localOnly()
  try{return JSON.parse(await readFile(join(dataPath(),settingsPath),'utf8'))}
  catch(e){if(e.code==='ENOENT')return null;throw e}
}
export async function writeSettings(value){
  const raw=JSON.stringify(value)
  if(remote())return put(settingsPath,raw,{access:'private',allowOverwrite:true,addRandomSuffix:false,contentType:'application/json'})
  localOnly()
  await mkdir(join(dataPath(),'tracebench/config'),{recursive:true})
  await writeFile(join(dataPath(),settingsPath),raw,{mode:0o600})
}
const file=id=>{
  assert(/^[a-f0-9]{32}$/.test(id),'Invalid assessment ID.')
  return prefix+id+'.json'
}
const active=new Map()
async function locked(id,write){
  const last=active.get(id)||Promise.resolve()
  const next=last.catch(()=>{}).then(write)
  active.set(id,next)
  try{return await next}finally{if(active.get(id)===next)active.delete(id)}
}

export async function read(id){
  const key=file(id)
  if(remote()){
    // JSON may be served with a weak representation ETag when compressed.
    // Request the uncompressed object and retain the exact bytes' digest.
    const found=await get(key,{access:'private',useCache:false,headers:{'accept-encoding':'identity'}})
    if(!found)return null
    const raw=await new Response(found.stream).text()
    return {data:JSON.parse(raw),tag:{etag:found.blob.etag.replace(/^W\//,''),digest:hash(raw)}}
  }
  localOnly()
  try{
    const raw=await readFile(join(dataPath(),key),'utf8')
    return {data:JSON.parse(raw),tag:hash(raw)}
  }catch(e){if(e.code==='ENOENT')return null;throw e}
}

export async function persist(data,tag){
  const key=file(data.id)
  const raw=JSON.stringify(data)
  const conflict=()=>new Problem('Another update arrived first. Refresh and try again.',409)
  if(remote()){
    const write=async etag=>{
      if(tag&&!etag)throw conflict()
      const saved=await put(key,raw,{access:'private',addRandomSuffix:false,contentType:'application/json',
        ...(etag?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false})})
      return {etag:saved.etag,digest:hash(raw)}
    }
    try{return await write(tag?.etag)}
    catch(e){
      if(!(e instanceof BlobPreconditionFailedError)&&e.status!==409)throw e
      if(!tag)throw conflict()
      // Reconcile metadata only if the stored document is still byte-for-byte
      // identical. A competing writer must always win over stale client state.
      const metadata=await head(key)
      const current=await read(data.id)
      if(current?.tag.digest!==tag.digest||!metadata.etag)throw conflict()
      try{return await write(metadata.etag)}
      catch(retry){if(retry instanceof BlobPreconditionFailedError)throw conflict();throw retry}
    }
  }
  localOnly()
  return locked(data.id,async()=>{
    await mkdir(join(dataPath(),prefix),{recursive:true})
    if((await read(data.id))?.tag!==tag)throw conflict()
    const dest=join(dataPath(),key),temp=dest+'.'+unique(6)
    await writeFile(temp,raw,{mode:0o600})
    await rename(temp,dest)
    return hash(raw)
  })
}

export async function assessments(){
  let ids=[]
  if(remote()){
    let cursor
    do{
      const page=await list({prefix,cursor,limit:100})
      ids.push(...page.blobs.map(b=>b.pathname.slice(prefix.length)))
      cursor=page.hasMore?page.cursor:undefined
    }while(cursor)
  }else{
    localOnly()
    await mkdir(join(dataPath(),prefix),{recursive:true})
    ids=await readdir(join(dataPath(),prefix))
  }
  const names=ids.filter(n=>/^[a-f0-9]{32}\.json$/.test(n))
  const records=[]
  for(let i=0;i<names.length;i+=8){
    const group=await Promise.all(names.slice(i,i+8).map(name=>read(name.slice(0,32))))
    records.push(...group.filter(r=>r&&r.data.kind!=='grant'))
  }
  return records.sort((a,b)=>b.data.created-a.data.created)
}
