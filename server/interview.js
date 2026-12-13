import {parse} from 'acorn'
import {diffLines} from 'diff'

// Read only syntax in the host. Code is executed exclusively by runner.js.
function symbols(src,first,last){
  const ids=[],owners=[]
  try{
    const todo=[parse(src,{ecmaVersion:2022,locations:true})]
    while(todo.length){
      const n=todo.pop()
      if(!n?.type||n.loc.end.line<first||n.loc.start.line>last)continue
      if(n.type==='Identifier')ids.push(n.name)
      if(/Function|Class|VariableDeclarator/.test(n.type)&&n.id)owners.push(n.id.name)
      for(const c of Object.values(n)){
        if(Array.isArray(c))todo.push(...c)
        else if(c?.type)todo.push(c)
      }
    }
  }catch{}
  return [...new Set([...owners,...ids])].filter(x=>/^[a-zA-Z_]\w{1,39}$/.test(x)&&
    !/^(module|exports|require|console|log|undefined|Object|JSON|Math)$/.test(x)).slice(0,5)
}
export function edits(d){
  const previous=d.probeFiles||d.exercise.starter
  const chunks=[]
  const names=Object.keys(d.files).sort((a,b)=>Number(d.editLog.at(-1)?.files.includes(b)||false)-Number(d.editLog.at(-1)?.files.includes(a)||false))
  for(const file of names){
    const src=d.files[file]
    if(src===previous[file])continue
    let line=1
    for(const h of diffLines(previous[file],src,{timeout:50})||[]){
      if(h.added&&h.value.trim()&&chunks.length<8){
        const end=line+h.count-1
        chunks.push({file,line,end,symbols:symbols(src,line,end),excerpt:h.value.trim().slice(0,340)})
      }
      if(!h.removed)line+=h.count
    }
  }
  return chunks.length?chunks:d.lastEdits||[]
}

// Limit generated probes to reasoning vocabulary plus real identifiers.
// Unsafe, repeated or ungrounded model output gets a contextual fallback.
const safeWords=new Set(('why how what which did do does will would are is were was can could you your expect expected intend intended happen happens chose choose choice decide decided goal motivation reason behind this that its here these the a an and or other another earlier original current latest next particular specific different before after at in on of for from to with about by as if when under into during change changes changed edit editing edited approach affect affects affected behavior behaviour impact influence result results output outputs input inputs return value values flow logic method variable function class object property decision line expression calculation condition comparison branch call calling responsibility role represent represents use using used design tradeoff tradeoffs assumption assumptions reasoning evidence support supports verify check testing test tests confirm explain make think there it pass passes failed failing tell show preserve preserves existing case cases requirements requirement updated new scope business rule rules user users customer customers risk risks address outcome outcomes situation work understand describe difference between confident judge know lead led checks consider considered alternatives alternative evaluate help helped determine observe observed conclude validate important way part file code working data fit demonstrate').split(' '))
function guarded(raw,ids){
  if(typeof raw!=='string'||raw.length>175||raw.length<15||! /^(Why|How|What|Which) [a-zA-Z_0-9 ,'-]+\?$/.test(raw))return false
  return (raw.match(/[\w]+/g)||[]).every(w=>safeWords.has(w.toLowerCase())||ids.includes(w))
}
export async function probeQuestion(d,diff,llm,by='architect'){
  const anchors=edits(d),manager=by==='manager',last=d.runs.at(-1)
  const result=await llm(manager?'engineering manager':'senior software architect',[
    'Ask one short open question about the engineer’s own reasoning. Build on their last answer and actual edits and results.',
    manager?'Probe the business impact or adaptation to the active requirement. Ask about user outcomes.':
      'Probe a decision in the latest edit. If the edit lists symbols, include one exact symbol in your question. Avoid repeated questions.',
    'Never suggest hints, values, fixes, alternative code, directives, or future requirements. Mention only identifiers the engineer already edited.',
    'Return {"edit":0,"symbol":"identifier","question":"Why ...?","angle":"reason"} where edit indexes edits, angle is reason, evidence, assumption or impact. Plain English, no formatting or paths. Begin Why, How, What or Which.'
  ].join(' '),{brief:d.brief,edits:anchors,patch:diff.slice(-3100),conversation:d.chat.slice(-7),
    tests:last&&{passed:last.passed,total:last.total,failed:last.rows.filter(t=>!t.ok).map(t=>t.name).slice(0,3)},
    requirement:d.changed?d.exercise.change:undefined},420)
  const a=anchors[Number.isInteger(result.edit)?result.edit:0]||anchors[0]
  const ids=a?.symbols||[]
  const symbol=ids.includes(result.symbol)?result.symbol:ids[0]
  const place=a&&!manager?a.file+' · '+(a.line===a.end?'line '+a.line:'lines '+a.line+'–'+a.end)+' — ':''
  const raw=typeof result.question==='string'?result.question.trim():''
  const prior=d.chat.filter(m=>m.by===by).map(m=>m.text)
  const grounded=manager||!symbol||raw.split(/\W+/).some(w=>ids.includes(w))
  let q=grounded&&guarded(raw,manager?[]:ids)&&!prior.includes(place+raw)?raw:null
  const goal=symbol||'this decision'
  const options=manager?[
    d.changed?'How does the new requirement affect customers?':'How would you describe the customer impact of this issue?',
    'What evidence would you show the team before releasing this change?',
    'Which business rule matters most to your decision and why?'
  ]:a?[
    'Why did you revisit '+goal+' here?',
    'What assumption about '+goal+' influenced that decision?',
    'How would you verify the behavior of '+goal+' after your edit?',
    'What other behavior could your work on '+goal+' affect?'
  ]:[
    'What evidence supports your current explanation?',
    'How did you narrow down where the observed behavior comes from?',
    'Which assumption would you want to verify first?',
    'How would you explain the path from input to output?'
  ]
  const offset=Math.max(0,['reason','assumption','evidence','impact'].indexOf(result.angle))
  const rotated=[...options.slice(offset),...options.slice(0,offset)]
  q ||= rotated.find(t=>!prior.includes(place+t))||options[prior.length%options.length]
  if(!manager){d.lastEdits=anchors;d.probeFiles={...d.files}}
  d.asked.push(by)
  return place+q
}
