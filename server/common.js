import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
export class Problem extends Error {
  constructor(message,status=400){super(message);this.status=status}
}
export function assert(condition,message,status=400){
  if(!condition)throw new Problem(message,status)
}
export const hash = text => createHash('sha256').update(text).digest('hex')
export const unique = (length=20)=> randomBytes(length).toString('hex')
export const equal = (a,b)=>Boolean(a&&b)&&timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)))
export const stamp=()=>Date.now()
export const text=(value,max=1000,min=1)=>{
  assert(typeof value==='string' && value.trim().length>=min && value.length<=max,'Enter between '+min+' and '+max+' characters.')
  return value.trim()
}
export function parse(schema,input){
  const r=schema.safeParse(input)
  assert(r.success,r.success?'':r.error.issues.slice(0,3).map(e=>e.path.join('.')+' '+e.message).join(', '))
  return r.data
}
