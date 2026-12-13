// Counts preserve event order even when two runs share a millisecond.
// Older assessments have timestamps only.
export function evidenceBeforeRun(session,index){
  const run=session.runs[index],previous=session.runs[index-1]
  const between=key=>{
    const items=session[key]||[]
    const until=point=>point?.counts?.[key]??(point?items.filter(item=>item.at<=point.at).length:0)
    return items.slice(until(previous),until(run))
  }
  return [...between('chat'),...between('assistant'),...between('trials').map(t=>({...t,by:'trial'}))]
    .sort((a,b)=>a.at-b.at)
}
