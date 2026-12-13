import { z } from 'zod'
import {ask,manager} from './ai.js'
import {runTests} from './runner.js'
import {assert,parse,Problem,unique} from './common.js'

const source=z.string().min(15).max(4000)
const part=z.object({name:z.string().regex(/^[a-z][a-z0-9_-]{0,30}\.js$/),code:source})
const defect=part.extend({correct:z.string().min(1).max(300),broken:z.string().min(1).max(300),cause:z.string().min(4).max(450)})
const test=z.object({name:z.string().min(2).max(110),input:z.record(z.string(),z.union([z.string().max(120),z.number(),z.boolean()]))})
const design=z.object({index:source,modules:z.array(defect).length(2),
  cases:z.array(test).min(5).max(10),change:z.string().min(12).max(500),revision:part,extra:z.array(test).min(2).max(4)})
const directions=[
  'Write a small, realistic, deterministic JavaScript CommonJS project implementing exactly the approved brief. Return JSON.',
  'index is the full correct index.js. It imports exactly two local helpers using require("./name.js"), and exports one synchronous function via module.exports = function solve(input) { ... }.',
  'Each helper module exports one function and contains a separate business rule. Provide readable multi-line code with indentation. No packages, side effects, randomness, dates, browser, process or IO.',
  'For each module give the full CORRECT code and ONE exact unique substring of it in correct, with a broken replacement that introduces a realistic independent logic defect. Neither mutation may throw or break syntax.',
  'The two bugs must be independently detectable. Prefer a threshold off-by-one and a wrong constant or incorrect calculation on a different conditional branch. No giveaway comments.',
  'Give 6 to 8 distinct base cases, each with a useful behavioral name and flat JSON input. Include an unaffected passing control, an input detecting ONLY bug 1, another detecting ONLY bug 2, exact thresholds, both sides, combinations. The correct code must return a finite integer, short string or boolean.',
  'Create one small but meaningful new business requirement, such as a fee or threshold adjustment. Use the existing input contract. Give a precise candidate-facing change explicitly naming the original rule, the new rule and that other rules are unchanged. Include full updated correct code for one file as revision. The other correct files stay unchanged.',
  'Extra must have 2 new distinct cases testing this change, at least one that gives a DIFFERENT result under the new rule. Do not include expected values. The system computes them.',
  'Shape: {"index":"...","modules":[{"name":"first.js","code":"...","correct":"exact snippet","broken":"...","cause":"explanation"},{"name":"second.js","code":"...","correct":"...","broken":"...","cause":"..."}],"cases":[{"name":"...","input":{}}],"change":"...","revision":{"name":"first.js","code":"..."},"extra":[{"name":"...","input":{}}]}.'
].join(' ')

async function evaluate(files,cases) {
  const {rows}=await runTests(files,cases)
  const failure=rows.find(t=>t.error)
  assert(!failure,'Execution error: '+failure?.error)
  return rows.map(t=>t.actual)
}
export async function validateExercise(raw){
  const spec=parse(design,raw)
  const reference={'index.js':spec.index}
  const starter={...reference}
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
  const revised={...reference,[revision.name]:revision.code}
  const all=[...spec.cases,...spec.extra],n=spec.cases.length
  assert(new Set(all.map(c=>JSON.stringify(Object.entries(c.input).sort()))).size===all.length,'Test inputs must be unique.')
  const expected=await evaluate(reference,all)
  const changed=await evaluate(revised,all)
  const base=spec.cases.map((t,i)=>({...t,expected:expected[i]}))
  const updated=all.map((t,i)=>({...t,expected:changed[i]}))
  const broken=await evaluate(starter,base)
  assert(broken.some((v,i)=>v===expected[i]),'Include at least one passing control case.')
  assert(broken.filter((v,i)=>v!==expected[i]).length>=2,'Starter must fail at least two tests.')
  for(const [i,bug] of bugs.entries()){
    const partial=await evaluate({...reference,[bug.file]:starter[bug.file]},base)
    const isolated=await evaluate({...starter,[bug.file]:reference[bug.file]},base)
    const witness=base.find((c,k)=>partial[k]!==c.expected&&isolated[k]===c.expected&&broken[k]!==c.expected)
    assert(witness,'Add a test isolating only the defect in '+bug.file)
    bugs[i].witness=witness.name
  }
  assert(changed.slice(n).some((v,i)=>v!==expected[n+i]),'New cases do not exercise the scope change.')
  for(const [files,tests] of [[reference,base],[revised,updated]]){
    const checked=await runTests(files,tests)
    assert(checked.passed===tests.length,'Reference outputs must be stable on repeat execution.')
  }
  return {starter,reference,revised,base,updated,change,bugs,startingPass:broken.filter((v,i)=>v===expected[i]).length}
}
export async function generate(d,llm=ask){
  let problem,previous
  for(let attempt=0;attempt<3;attempt++){
    try{
      const draft=await llm('assessment code author',directions,{brief:d.brief,skills:[d.context.primary,d.context.secondary],
        variation:unique(5),previous,correction:problem},5000)
      previous=draft
      const ex=await validateExercise(draft)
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
    }catch(e){
      if(!(e instanceof Problem)||e.status===503)throw e
      problem=e.message
    }
  }
  throw new Problem('Validation stopped. '+problem+' Generate again or adjust the brief.',422)
}
