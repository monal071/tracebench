import { defineConfig, loadEnv } from 'vite'
export default defineConfig(({mode})=>{
  const env=loadEnv(mode,process.cwd(),'')
  for(const key of ['GEMINI_API_KEY','AI_GATEWAY_API_KEY','OPENAI_API_KEY','AI_MODEL','MANAGER_KEY','KEY_PEPPER','RESEND_API_KEY','INVITE_FROM','APP_ORIGIN'])
    if(env[key])process.env[key]=env[key]
  return {
    server:{host:'127.0.0.1',fs:{deny:['.env*','**/.git/**','**/.local/**','**/server/**','**/api/**']}},
    plugins:[{
      name:'local-assessment-api',
      configureServer(server){
        server.middlewares.use('/api/assessment',async(req,res)=>{
          let body=''
          for await(const chunk of req){
            body+=chunk
            if(body.length>245760){res.statusCode=413;res.end();return}
          }
          req.body=body
          const {default:handler}=await import('./api/assessment.js')
          await handler(req,res)
        })
      }
    }]
  }
})
