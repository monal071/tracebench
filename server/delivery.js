import {z} from 'zod'
import {assert,hash,Problem} from './common.js'

export function canEmail(){
  return !!(process.env.RESEND_API_KEY&&process.env.INVITE_FROM&&(process.env.APP_ORIGIN||process.env.VERCEL_PROJECT_PRODUCTION_URL))
}
export async function sendInvite(view,to,post=fetch){
  assert(view.state==='ready'&&view.invite,'Create a candidate link first.')
  assert(canEmail(),'Email delivery is not configured. Use your mail app instead.',503)
  assert(typeof to==='string'&&to.length<=254&&z.email().safeParse(to).success,'Enter one valid email address.')
  const origin=process.env.APP_ORIGIN||'https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL
  assert(/^https:\/\/[a-z0-9.-]+\/?$/i.test(origin),'Configure a valid production origin.')
  const link=origin.replace(/\/$/,'')+'/#invite/'+view.id+'/'+view.invite
  const title=view.brief.title.replace(/[\r\n]+/g,' ')
  const body={from:process.env.INVITE_FROM,to:[to],subject:'Debugging interview · '+title,
    text:['You are invited to a '+view.context.minutes+' minute JavaScript debugging interview.',title,
      'Use a desktop browser. The assessment requires screen sharing. Review the monitoring notice before starting. The timer begins when you start.',
      'This private link is for one candidate only.',link].join('\n\n')}
  let response
  try{
    response=await post('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json',
        'Idempotency-Key':'invite-'+hash(view.id+to.toLowerCase()+view.invite)},body:JSON.stringify(body)})
  }catch{throw new Problem('Delivery could not be confirmed. Retry with the same email.',502)}
  assert(response.ok&&(await response.json()).id,'Email provider declined this request. Check the verified sender and API key.',502)
  return {to,at:Date.now()}
}
