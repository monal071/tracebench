import {layered} from './layers.js'
import { z } from 'zod'
import {ask,manager} from './ai.js'
import {runTests} from './runner.js'
import {mutationPairs} from './mutations.js'
import {assert,parse,Problem,unique} from './common.js'

const source=z.string().min(15).max(4000)
// Match the runner's local require() spelling, including optional ./ and .js.
const moduleName=z.string().trim()
  .regex(/^(?:\.\/)?[a-zA-Z][a-zA-Z0-9_-]{0,39}(?:\.js)?$/,'Use a plain JavaScript filename such as tier.js.')
  .transform(name=>name.replace(/^\.\//,'').replace(/\.js$/,'')+'.js')
const part=z.object({name:moduleName,code:source})
const defect=part.extend({correct:z.string().min(1).max(300),broken:z.string().min(1).max(300),cause:z.string().min(4).max(450)})
const test=z.object({name:z.string().min(2).max(110),input:z.record(z.string(),z.union([z.string().max(120),z.number(),z.boolean()]))})
const design=z.object({index:source,modules:z.array(defect).length(2),
  cases:z.array(test).min(5).max(10),change:z.string().min(12).max(500),revision:part,extra:z.array(test).min(2).max(4)})
const directions=[
  'Write a small, realistic, deterministic JavaScript CommonJS project implementing exactly the approved brief. Return JSON.',
  'index is the full correct index.js. It imports exactly two local helpers using require("./name.js"), and exports one synchronous function via module.exports = function solve(input) { ... }.',
  'Give each helper a short, unique filename such as tier.js or fee.js. Use the same spelling in require and revision. Each helper exports one function and contains a separate business rule. Provide readable multi-line code with indentation. No packages, side effects, randomness, dates, browser, process or IO.',
  'For each module give the full CORRECT code and ONE exact unique substring of it in correct, with a broken replacement that introduces a realistic independent logic defect. Neither mutation may throw or break syntax.',
  'Choose THREE valid inputs before writing the mutations: a normal input unaffected by either bug, one failing only with bug 1, one failing only with bug 2. Include all three in cases. Avoid unconditional errors or one bug on every branch. No giveaway comments.',
  'For tiered charges, use one helper for the boolean tier check and the other to multiply excess units by the rate. Let index.js add the base charge. Do not use a helper that only returns the base price. Possible defects: include one extra unit in eligibility, and charge only one unit instead of all excess units. Test below, at, one above and several above the limit with a positive rate. Use this pattern only when it fits the brief.',
  'Give 6 to 8 distinct base cases, each with a useful behavioral name and flat JSON input. Cover exact thresholds, both sides and combinations. Verify that fixing either bug alone still passes the normal input and fixes its own failing example. The correct code must return a finite integer, short string or boolean.',
  'Create one small but meaningful new business requirement, such as a fee or threshold adjustment. Use the existing input contract. Give a precise candidate-facing change explicitly naming the original rule, the new rule and that other rules are unchanged. Include full updated correct code for one file as revision. The other correct files stay unchanged.',
  'Extra must have 2 new distinct cases testing this change, at least one that gives a DIFFERENT result under the new rule. Use input values that never appeared in cases. Avoid including the expected outcome in names. Do not include expected values. The system computes them.',
  'Shape: {"index":"...","modules":[{"name":"first.js","code":"...","correct":"exact snippet","broken":"...","cause":"explanation"},{"name":"second.js","code":"...","correct":"...","broken":"...","cause":"..."}],"cases":[{"name":"...","input":{}}],"change":"...","revision":{"name":"first.js","code":"..."},"extra":[{"name":"...","input":{}}]}.'
].join(' ')

async function evaluate(files,cases) {
  const {rows}=await runTests(files,cases)
  const failure=rows.find(t=>t.error||t.actual===undefined)
  assert(!failure,'Execution error: '+failure?.error)
  return rows.map(t=>t.actual)
}
// A speculative input can be outside the contract. Never suppress a failure
// from the actual test suite or turn a thrown exception into a passing result.
async function tryInput(files,probe){
  const {rows:[row]}=await runTests(files,[probe])
  return row.error?undefined:row.actual
}
const inputKey=input=>JSON.stringify(Object.entries(input).sort(([a],[b])=>a.localeCompare(b)))
function distinct(cases,seen=new Set()){
  return cases.filter(({input})=>{
    const key=inputKey(input)
    if(seen.has(key))return false
    seen.add(key)
    return true
  })
}

// A model can repeat threshold cases across phases. Preserve those as
// regressions and derive extra integer boundary neighbors when needed.
// Only deterministic, executable neighbors enter the independent QA review.
function neighbors(cases,seen){
  const examples=[]
  for(const {input} of cases){
    for(const [name,value] of Object.entries(input)){
      const values=typeof value==='boolean'?[!value]:
        Number.isSafeInteger(value)?[value+1,value-1,value+2,value-2].filter(v=>v>=0&&Number.isSafeInteger(v)):[]
      for(const v of values){
        const next={...input,[name]:v}
        const key=inputKey(next)
        if(seen.has(key))continue
        seen.add(key)
        examples.push({name:'Boundary check '+(examples.length+1)+' · '+name+' = '+v,input:next})
        if(examples.length>=16)return examples
      }
    }
  }
  return examples
}

// Vary one field at a time. Keep future inputs reserved for the scope change.
// Try values on both sides of a supplied limit even if all samples are far above it.
function* probes(cases,extras){
  const seen=new Set([...cases,...extras].map(t=>inputKey(t.input)))
  let count=0
  for(const {input} of cases){
    const fields=Object.entries(input)
    const limits=fields.filter(([key,v])=>/limit|threshold|cutoff|boundary|quota/i.test(key)&&Number.isSafeInteger(v))
    for(const [key,value] of fields){
      const options=cases.map(t=>t.input[key]).filter(v=>typeof v===typeof value)
      if(typeof value==='boolean')options.unshift(!value)
      if(Number.isSafeInteger(value)){
        options.unshift(value-1,value+1)
        for(const [other,limit] of limits)if(other!==key)options.push(limit,limit-1,limit+1)
        options.push(value-2,value+2)
      }
      for(const v of new Set(options)){
        if(v===value)continue
        if(Number.isSafeInteger(value)&&(!Number.isSafeInteger(v)||v<0))continue
        const next={...input,[key]:v}
        const id=inputKey(next)
        if(seen.has(id))continue
        seen.add(id)
        yield {name:'Boundary input '+(++count)+' · '+key.slice(0,60),input:next}
        if(count===32)return
      }
    }
  }
}

class CoverageError extends Problem {}

// A control must pass with either bug on its own as well as with both.
// A witness must fail with both bugs and with exactly one single-bug build.
function evidence(expected,broken,first,second){
  if(broken===expected)return first===expected&&second===expected?'control':null
  if(first!==expected&&second===expected)return 0
  if(second!==expected&&first===expected)return 1
  return null
}

async function completeBase({cases,extras,reference,starter,revised,direct,bugs}){
  const builds=[reference,starter,...bugs.map(({file})=>({...reference,[file]:starter[file]}))]
  const [expected,broken,first,second]=await Promise.all(builds.map(files=>evaluate(files,cases)))
  const found=expected.map((value,i)=>evidence(value,broken[i],first[i],second[i]))
  const missing=new Set(['control',0,1].filter(kind=>!found.includes(kind)))
  if(missing.size){
    for(const probe of probes([...cases],extras)){
      const results=await Promise.all(builds.map(files=>tryInput(files,probe)))
      if(results.includes(undefined))continue
      const [value,both,a,b]=results
      const kind=evidence(value,both,a,b)
      if(!missing.has(kind))continue
      if(await tryInput(direct,probe)!==value||await tryInput(revised,probe)===undefined)continue
      cases.push(probe)
      expected.push(value)
      broken.push(both)
      found.push(kind)
      missing.delete(kind)
      if(!missing.size)break
    }
  }
  if(missing.size){
    const gaps=[...missing].map(k=>k==='control'?'a passing control':'a test isolating '+bugs[k].file)
    const failures=[first,second].map((values,i)=>
      bugs[i].file+' alone failed '+values.filter((v,k)=>v!==expected[k]).length+'/'+values.length)
    throw new CoverageError('Missing '+gaps.join(' and ')+'. On the original tests '+failures.join(', ')+
      '. Nearby inputs did not resolve this. Redesign the mutations, keeping the approved rules. Each bug should affect only a subset of valid inputs.')
  }
  bugs.forEach((bug,i)=>{
    bug.caseIndex=found.indexOf(i)
    bug.witness=cases[bug.caseIndex].name
  })
  return {expected,startingPass:broken.filter((v,i)=>v===expected[i]).length}
}

export async function validateExercise(raw){
  const spec=parse(design,raw)
  let reference={'index.js':spec.index}
  let starter={...reference}
  const bugs=[]
  for(const m of spec.modules){
    assert(!Object.hasOwn(reference,m.name),'Each file needs a different name.')
    assert(m.code.split(m.correct).length===2&&m.broken!==m.correct,'Mutation must match exactly once in '+m.name)
    reference[m.name]=m.code
    starter[m.name]=m.code.replace(m.correct,()=>m.broken)
    bugs.push({file:m.name,cause:m.cause})
  }
  const {revision,change}=spec
  assert(Object.hasOwn(reference,revision.name),'Revision must update one existing module.')
  let revised={...reference,[revision.name]:revision.code}
  const seen=new Set()
  const originals=distinct(spec.cases,seen)
  const extras=distinct(spec.extra,seen)
  const pool=neighbors([...spec.extra,...originals],seen)
  if(originals.length<5)originals.push(...pool.splice(0,5-originals.length))
  assert(originals.length>=5,'Give at least five unique base test inputs.')
  if(extras.length<2)extras.push(...pool.splice(0,2-extras.length))
  const cores=[reference,starter,revised]
  ;[reference,starter,revised]=cores.map(files=>layered(files,[...originals,...extras]))
  const {expected,startingPass}=await completeBase({cases:originals,extras,reference,starter,revised,direct:cores[0],bugs})
  const n=originals.length
  const all=[...originals,...extras]
  expected.push(...await evaluate(reference,extras))
  const direct=await evaluate(cores[0],all)
  assert(expected.every((v,i)=>v===direct[i]),'Transport changed outputs.')
  const changed=await evaluate(revised,all)
  if(!changed.slice(n).some((v,i)=>v!==expected[n+i])&&pool.length){
    const used=new Set(all.map(t=>inputKey(t.input)))
    for(const probe of distinct(pool,used)){
      const before=await tryInput(reference,probe),after=await tryInput(revised,probe)
      if(before===undefined||after===undefined||before===after)continue
      if(await tryInput(cores[0],probe)!==before)continue
      all.push(probe)
      changed.push(after)
      expected.push(before)
      break
    }
  }
  const base=originals.map((t,i)=>({...t,expected:expected[i]}))
  const updated=all.map((t,i)=>({...t,expected:changed[i]}))
  assert(changed.slice(n).some((v,i)=>v!==expected[n+i]),'New cases do not exercise the scope change.')
  for(const [files,tests] of [[reference,base],[revised,updated]]){
    const checked=await runTests(files,tests)
    assert(checked.passed===tests.length,'Reference outputs must be stable on repeat execution.')
  }
  return {starter,reference,revised,base,updated,change,bugs,startingPass}
}
async function build(draft){
  try{
    return {exercise:await validateExercise(draft),source:draft}
  }catch(error){
    if(!(error instanceof CoverageError))throw error
    const spec=parse(design,draft)
    const tests=[...spec.cases,...Array.from(probes(spec.cases,spec.extra)).slice(0,12)]
    for(const modules of await mutationPairs(spec,tests)){
      const source={...spec,modules}
      try{
        return {exercise:await validateExercise(source),source}
      }catch(e){
        if(!(e instanceof Problem))throw e
      }
    }
    throw error
  }
}

export async function generate(d,llm=ask){
  let problem,previous
  for(let attempt=0;attempt<3;attempt++){
    try{
      const draft=await llm('assessment code author',directions,{brief:d.brief,skills:[d.context.primary,d.context.secondary],
        variation:unique(5),previous,correction:problem||d.validationError},5000)
      previous=draft
      return await build(draft)
    }catch(e){
      if(!(e instanceof Problem)||e.status===503)throw e
      if(e instanceof CoverageError){
        if(attempt===2)throw new Problem('The generated project did not pass validation. '+e.message.split('. On the original tests')[0]+'. Try generating the project again with the same brief.',422)
        // Start fresh on the last retry instead of repeating a bad mutation pair.
        if(attempt===1)previous=undefined
      }
      problem=e.message
    }
  }
  throw new Problem('Validation stopped. '+problem+' Generate again or adjust the brief.',422)
}

export async function certify(d,llm=ask){
  // Rebuild using the immutable, server-side draft. Never trust browser code.
  const ex=await validateExercise(d.pendingSource)
  for(const key of ['starter','reference','revised','base','updated','bugs','change']){
    assert(JSON.stringify(ex[key])===JSON.stringify(d.exercise[key]),'Code changed. Generate a new project for review.',409)
  }
  const audit=await llm('independent software QA lead',[
    'There are TWO different specifications for separate stages. Independently check each stage. Phase 1: compare original.correct and original.tests to original.rules. The starter is INTENTIONALLY wrong only per the two documented bugs.',
    'Phase 2: a product manager formally OVERRIDES one of the original rules. Apply revised.override as the highest priority requirement. Compare revised.correct and revised.tests ONLY against this NEW specification, retaining other unchanged rules. A change in threshold, result or fee between phases is REQUIRED and is not a contradiction.',
    'The scenario symptom is motivation only. Test names can describe an input. Check actual input and expected values against the applicable specification. No guessing from labels.',
    'Only reject real errors: unintended failures for valid inputs, contradictory tests, a leaked solution, undisclosed defects, unsafe behavior or a revision that does not implement the change. Ignore stylistic preferences.',
    'Return {"valid":true,"reason":"short evidence"} on success, or {"valid":false,"reason":"specific correction needed"}.'
  ].join(' '),{contract:d.brief.contract,
    original:{rules:d.brief.rules,correct:ex.reference,tests:ex.base,starter:ex.starter,bugs:ex.bugs},
    revised:{override:ex.change,correct:ex.revised,tests:ex.updated}},1200)
  assert(audit.valid===true && typeof audit.reason==='string'&&audit.reason.trim(),'QA review: '+String(audit.reason||'Could not verify implementation.').slice(0,390))
  ex.audit=audit.reason.slice(0,600)
  const [welcome,announcement]=await Promise.all([manager({...d,exercise:ex},'intro',llm),manager({...d,exercise:ex},'change',llm)])
  return {...ex,welcome,announcement}
}
