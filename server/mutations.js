// If the proposed bugs cover every input or mask one another, look for a
// smaller mutation of an existing expression. Never rewrite the reference,
// the changed requirement or a test expectation to make a draft pass.
import {parse} from 'acorn'
import {runTests} from './runner.js'

function* expressions(node){
  if(!node?.type)return
  if(node.type==='BinaryExpression')yield node
  for(const value of Object.values(node)){
    if(Array.isArray(value)){
      for(const child of value)yield* expressions(child)
    }else if(value?.type)yield* expressions(value)
  }
}

function* alternatives(module){
  const {code}=module
  const text=node=>code.slice(node.start,node.end)
  for(const node of expressions(parse(code,{ecmaVersion:2022}))){
    const correct=text(node)
    if(correct.length>240||code.split(correct).length!==2)continue
    const change=(broken,cause)=>({...module,correct,broken,cause})
    const op=node.operator,left=text(node.left),right=text(node.right)
    if(['<','<=','>','>='].includes(op)){
      const swapped=op.length===1?op+'=':op[0]
      yield change(`(${left}) ${swapped} (${right})`,'The comparison handles equality on the wrong side of the boundary.')
      for(const sign of ['+','-']){
        yield change(`(${left}) ${op} ((${right}) ${sign} 1)`,'The comparison uses a threshold shifted by one unit.')
      }
    }else if(op==='*'){
      yield change(`Math.min(1, ${left}) * (${right})`,'The first factor in the calculation is incorrectly capped at one.')
      yield change(`(${left}) * Math.min(1, ${right})`,'The second factor in the calculation is incorrectly capped at one.')
      yield change(`(${right})`,'A flat amount replaces the quantity-dependent calculation.')
    }else if(op==='-'){
      yield change(`Math.abs(${correct})`,'Taking an absolute difference loses the sign of the result.')
      yield change(`Math.min(1, ${correct})`,'The calculated difference is incorrectly capped at one.')
      yield change(`(${correct} - 1)`,'The calculation subtracts one unit too many.')
    }else if(op==='+'){
      yield change(`(${left})`,'The second term is missing from the total.')
      yield change(`(${right})`,'The first term is missing from the total.')
    }
  }
}

// Compare the effects of each individual mutation in QuickJS before trying
// pairs. This is a shortlisting step only. The full validator runs again on
// the selected source, including both mutations together and the revised suite.
export async function mutationPairs(spec,tests){
  const files=Object.fromEntries(spec.modules.map(m=>[m.name,m.code]))
  files['index.js']=spec.index
  const baseline=(await runTests(files,tests)).rows
  const groups=[]
  for(const m of spec.modules){
    const group=[]
    const options=[m,...alternatives(m)].slice(0,10)
    for(const option of options){
      const code=m.code.replace(option.correct,()=>option.broken)
      const {rows}=await runTests({...files,[m.name]:code},tests)
      const failures=rows.map((row,i)=>{
        if(row.actual===undefined||baseline[i].actual===undefined)return null
        return row.actual!==baseline[i].actual
      })
      if(!failures.includes(true)||!failures.includes(false))continue
      group.push({option,failures})
    }
    if(!group.length)return []
    groups.push(group)
  }
  const pairs=[]
  for(const a of groups[0])for(const b of groups[1]){
    const modules=[a.option,b.option]
    const edits=modules.filter((m,i)=>m!==spec.modules[i]).length
    if(!edits)continue
    const match=(x,y)=>a.failures.some((v,i)=>v===x&&b.failures[i]===y)
    if(match(false,false)&&match(true,false)&&match(false,true))pairs.push({edits,modules})
  }
  return pairs.sort((a,b)=>a.edits-b.edits).slice(0,4).map(pair=>pair.modules)
}
