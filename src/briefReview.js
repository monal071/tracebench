// Compare explicit quantities, independent of currency formatting and grouping.
// Notes can include nonessential examples, so omissions are review prompts only.
function quantities(copy=''){
  return new Set((copy.replace(/(\d),(?=\d{3}\b)/g,'$1').match(/\d+(?:\.\d+)?/g)||[])
    .map(n=>String(Number(n))))
}
export function reviewBrief(brief,notes){
  const present=quantities([brief.contract,...brief.rules].join(' '))
  const missing=[...quantities(notes)].filter(n=>!present.has(n)).slice(0,12)
  const mismatch=[...brief.contract.matchAll(/\bsolve\s*\(([^)]*)\)/gi)]
    .some(m=>!/^input$/i.test(m[1].trim()))
  return {missing,mismatch}
}
export const signatureHelp='Use solve(input) with one object. Describe the fields and types inside that object and specify the return value.'
