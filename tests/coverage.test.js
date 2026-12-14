import {test} from 'node:test'
import assert from 'node:assert/strict'
import {certify,generate,validateExercise} from '../server/generate.js'
import {runTests} from '../server/runner.js'

const billing={
  brief:{
    title:'Tiered usage charges',
    contract:'solve(input). Integer usage_count, base_price, tier_limit and surcharge. Return an integer.',
    rules:['At or below tier_limit, return base_price.',
      'Above it, add (usage_count - tier_limit) multiplied by surcharge.']
  },
  context:{primary:'JavaScript',secondary:'Testing'}
}
const bill=(usage_count,base_price=100)=>({
  name:'Usage '+usage_count+' at base '+base_price,
  input:{usage_count,base_price,tier_limit:10,surcharge:5}
})
// A one-unit grace period and a fee charged only once. Each input
// in this model response exposes one defect, but none are unaffected.
const project={
  index:`const included = require('./tier.js')
const fee = require('./fee.js')
module.exports = ({usage_count,base_price,tier_limit,surcharge}) =>
  included(usage_count,tier_limit) ? base_price : base_price + fee(usage_count-tier_limit,surcharge)`,
  modules:[
    {name:'tier.js',code:'module.exports = (used, limit) => used <= limit',
      correct:'<= limit',broken:'<= limit + 1',cause:'One extra unit included'},
    {name:'fee.js',code:'module.exports = (units, rate) => units * rate',
      correct:'units * rate',broken:'rate',cause:'Only charges for one extra unit'}
  ],
  cases:[11,12,13,14,15,16].map(n=>bill(n)),
  change:'Double the fee per excess unit. Keep the included tier unchanged.',
  revision:{name:'fee.js',code:'module.exports = (units, rate) => units * rate * 2'},
  extra:[bill(17),bill(18)]
}

test('tiered billing recovers a real control and certifies the same tests without another generation',async()=>{
  let authors=0
  const built=await generate(billing,async()=>{authors++;return structuredClone(project)})
  assert.equal(authors,1)
  const ex=built.exercise
  assert.equal(ex.startingPass,1)
  const first=await runTests(ex.starter,ex.base)
  assert.equal(first.passed,1)
  assert.ok(first.rows.slice(0,project.cases.length).every(t=>!t.ok))
  const control=first.rows.find(t=>t.ok)
  assert.ok(control.input.usage_count<=control.input.tier_limit)
  assert.equal(control.expected,control.input.base_price)
  assert.equal(new Set(ex.updated.map(t=>JSON.stringify(t.input))).size,ex.updated.length)
  assert.deepEqual(ex.updated.slice(0,ex.base.length).map(t=>t.input),ex.base.map(t=>t.input))
  assert.equal(ex.updated.length,ex.base.length+2)
  assert.deepEqual(ex.updated.slice(-2).map(t=>t.expected),[170,180])
  for(const bug of ex.bugs){
    const fixed=await runTests({...ex.starter,[bug.file]:ex.reference[bug.file]},ex.base)
    assert.equal(fixed.passed,bug.file==='tier.js'?2:6)
    assert.ok(fixed.rows[bug.caseIndex].ok)
    assert.ok(fixed.rows.find(t=>t.name===control.name).ok)
  }
  const result=await certify({...billing,pendingSource:built.source,exercise:ex},async(role,task,data)=>{
    if(role==='independent software QA lead'){
      assert.deepEqual(data.original.tests,ex.base)
      assert.deepEqual(data.revised.tests,ex.updated)
      return {valid:true,reason:'Verified both sets of charges.'}
    }
    return {message:'Review the usage invoice.'}
  })
  assert.deepEqual(result.base,ex.base)
})

test('recovers the missing one-unit witness when every example is well above the tier',async()=>{
  const ex=await validateExercise({...project,cases:[40,50,60,70,80].map(n=>bill(n))})
  assert.equal(ex.base[ex.bugs[0].caseIndex].input.usage_count,11)
  assert.ok(ex.startingPass>=1)
})

test('reserves revision cases and skips speculative inputs that throw',async()=>{
  const draft={...project,extra:[bill(10),bill(18)],
    index:project.index.replace('included(usage_count,tier_limit)',
      'usage_count === 9 ? (()=>{ throw Error("unavailable") })() : included(usage_count,tier_limit)')}
  const ex=await validateExercise(draft)
  assert.ok(ex.base.every(t=>![9,10].includes(t.input.usage_count)))
  assert.deepEqual(ex.updated.slice(-2).map(t=>t.input),draft.extra.map(t=>t.input))
  assert.equal(ex.startingPass,1)
  await assert.rejects(validateExercise({...draft,cases:[...draft.cases,bill(9)]}),/Execution error: Error: unavailable/)
})

// Opposite pricing errors cancel at exactly 10. On every other input
// one of the two fees is wrong. There is no genuine unaffected case.
const cancellation={
  ...project,
  index:`const a=require('./low.js'), b=require('./high.js')
module.exports = input => a(input.usage_count) + b(input.usage_count)`,
  modules:[
    {name:'low.js',code:'module.exports = n => n <= 10 ? 1 : 0',correct:'? 1',broken:'? 2',cause:'Low fee too high'},
    {name:'high.js',code:'module.exports = n => n >= 10 ? 1 : 0',correct:'? 1',broken:'? 0',cause:'High fee omitted'}
  ],
  cases:[8,9,10,11,12].map(n=>bill(n)),
  revision:{name:'high.js',code:'module.exports = n => n >= 10 ? 3 : 0'}
}
test('cancelling bugs trigger targeted regeneration instead of counting a false control',async()=>{
  const attempts=[]
  const built=await generate(billing,async(role,task,data)=>{
    attempts.push(data)
    return attempts.length===1?cancellation:project
  })
  assert.equal(attempts.length,2)
  assert.match(attempts[1].correction,/passing control/)
  assert.match(attempts[1].correction,/low.js alone failed 3\/5/)
  assert.deepEqual(attempts[1].brief,billing.brief)
  assert.deepEqual(built.source,project)
})
test('unrecoverable mutations stop after three attempts without approving a broken suite',async()=>{
  const attempts=[]
  await assert.rejects(generate(billing,async(role,task,data)=>{
    attempts.push(data)
    return cancellation
  }),{status:422,message:/same brief/})
  assert.equal(attempts.length,3)
  assert.equal(attempts[2].previous,undefined)
})
