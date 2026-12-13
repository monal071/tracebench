// The generated policy remains independent of the transport. All seven files are
// editable, and are evaluated together in a fresh sandbox for each request.
export function layered(files,inputs){
  const original=files['index.js']
  const used=new Set(Object.keys(files))
  function take(stem){
    while(used.has(stem+'.js'))stem='app_'+stem
    used.add(stem+'.js')
    return stem+'.js'
  }
  const ui=take('frontend'),api=take('api'),db=take('database'),service=take('service')
  const fields=Object.fromEntries(inputs.flatMap(c=>Object.keys(c.input).map(k=>[k,typeof c.input[k]])))
  return {
    'index.js':`const view = require('./${ui}')
const handle = require('./${api}')

module.exports = function solve(input) {
  const request = view.submit(input)
  const reply = handle(request)
  return view.present(reply)
}
`,
    [ui]:`// Build the form payload and present the API result.
const fields = ${JSON.stringify(Object.keys(fields),null,2)}

exports.submit = function submit(values) {
  const body = {}
  for (const key of fields) {
    if (Object.hasOwn(values, key)) body[key] = values[key]
  }
  return { method: 'POST', path: '/evaluate', body: JSON.stringify(body) }
}

exports.present = function present(response) {
  if (response.status !== 200) throw Error('Request failed')
  return JSON.parse(response.body).result
}
`,
    [api]:`const records = require('./${db}')
const evaluate = require('./${service}')

module.exports = function handle(request) {
  if (request.method !== 'POST' || request.path !== '/evaluate') {
    return { status: 404 }
  }
  const values = JSON.parse(request.body)
  const id = records.insert({ values, status: 'pending' })
  const result = evaluate(records.find(id).values)
  records.update(id, { result, status: 'complete' })
  return { status: 200, body: JSON.stringify(records.find(id)) }
}
`,
    [db]:`// In-memory document store. Each test starts with an empty collection.
const rows = new Map()
const copy = row => JSON.parse(JSON.stringify(row))

exports.insert = record => {
  const id = rows.size + 1
  rows.set(id, copy({ ...record, id }))
  return id
}

exports.find = id => {
  if (!rows.has(id)) throw Error('Record missing')
  return copy(rows.get(id))
}

exports.update = (id, patch) => {
  const before = exports.find(id)
  rows.set(id, copy({ ...before, ...patch, id }))
}
`,
    [service]:original,
    ...Object.fromEntries(Object.entries(files).filter(([k])=>k!=='index.js'))
  }
}
