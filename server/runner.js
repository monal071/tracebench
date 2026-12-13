import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core'
import variant from '@jitl/quickjs-singlefile-mjs-release-sync'
import { parse } from 'acorn'
import { isDeepStrictEqual } from 'node:util'
import { createTwoFilesPatch } from 'diff'

let engine
const vm = () => engine ??= newQuickJSWASMModuleFromVariant(variant)
const serialize = JSON.stringify
export function checkSyntax(files) {
  for (const [name, source] of Object.entries(files)) {
    if (!/^[a-z][a-z0-9_-]{0,39}\.js$/i.test(name) || typeof source !== 'string' || source.length>16000)
      return 'Invalid JavaScript module.'
    try { parse(source, { ecmaVersion:2022, sourceType:'script' }) }
    catch(e){ return name+' • '+e.message.slice(0,180) }
  }
}

// This source is interpreted only inside QuickJS/WASM. There are no host callbacks,
// Node modules, system calls, timers, network, credentials, or test oracles in the VM.
function program(files, input) {
  const entries = Object.entries(files).map(([name,src]) =>
    serialize(name)+':function(module,exports,require){\n"use strict";\n'+src+'\n}').join(',\n')
  return [
    '(function(){',
    'const print=JSON.stringify.bind(JSON), logs=[];',
    'const log=(...xs)=>{ if(logs.length<6) logs.push(xs.map(x=>typeof x==="string"?x:print(x)).join(" ").slice(0,180)) };',
    'const console={log,info:log,warn:log,error:log};',
    'const modules={'+entries+'},cache=Object.create(null);',
    'function load(path){',
    'const name=path.replace(/^\\.\\//,"").replace(/\\.js$/,"")+".js";',
    'if(!Object.hasOwn(modules,name))throw new Error("Unknown project file: "+path);',
    'if(!cache[name]){const mod=cache[name]={exports:{}};modules[name](mod,mod.exports,load)}',
    'return cache[name].exports}',
    'try { const value=load("index.js")(JSON.parse('+serialize(serialize(input))+'));',
    'if(!["boolean","number","string"].includes(typeof value)|| (typeof value==="number"&&!Number.isFinite(value))|| (typeof value==="string"&&value.length>256))throw Error("Return a finite number, boolean or short string.");',
    'return print({value,logs}) } catch(e){return print({error:String(e).slice(0,280),logs})}',
    '})()'
  ].join('\n')
}

async function execute(files,input) {
  const q=await vm()
  const ctx=q.newContext()
  const stop=Date.now()+160
  ctx.runtime.setMemoryLimit(12*1024*1024)
  ctx.runtime.setMaxStackSize(384*1024)
  ctx.runtime.setInterruptHandler(()=>Date.now()>stop)
  try {
    const result=ctx.evalCode(program(files,input),'assessment.js',{type:'global'})
    if (result.error) {
      result.error.dispose()
      return {error:Date.now()>=stop?'Time limit exceeded':'Runtime error or memory limit exceeded',logs:[]}
    }
    try {
      if(ctx.typeof(result.value)!=='string') throw Error()
      const payload=ctx.getString(result.value)
      if(payload.length>5000) throw Error()
      const {value,logs,error}=JSON.parse(payload)
      return {value,error:typeof error==='string'?error.slice(0,280):undefined,
        logs:Array.isArray(logs)?logs.filter(l=>typeof l==='string').slice(0,6).map(l=>l.slice(0,180)):[]}
    } finally {result.value.dispose()}
  } catch {return {error:'Invalid output or runtime limit exceeded',logs:[]}}
  finally {ctx.dispose()}
}

export async function runTests(files,cases) {
  const start=Date.now()
  const syntax=checkSyntax(files)
  const rows=[]
  let failure=syntax
  for(const c of cases){
    const out = failure ? {error:failure,logs:[]} : await execute(files,c.input)
    if(out.error?.includes('limit exceeded')) failure='Interrupted after resource limit'
    rows.push({name:c.name,input:c.input,expected:c.expected,actual:out.value,logs:out.logs,error:out.error,
      ok:!out.error && c.expected!==undefined && isDeepStrictEqual(out.value,c.expected)})
  }
  return {rows,passed:rows.filter(t=>t.ok).length,total:rows.length,ms:Date.now()-start,syntax}
}

export function changes(original,files) {
  return Object.keys(original).filter(n=>original[n]!==files[n])
    .map(name=>createTwoFilesPatch('a/'+name,'b/'+name,original[name],files[name],undefined,undefined,{context:3,timeout:120})
      ?? ('Changes to '+name+'\n'+files[name])).join('\n')
}
