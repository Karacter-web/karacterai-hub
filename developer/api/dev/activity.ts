import { authenticateDeveloper } from "../_lib/neon-auth";
import { getDeveloperDatabase } from "../_lib/database";

type Req={method?:string;headers:{authorization?:string|string[]}};
type Res={setHeader(name:string,value:string):void;status(code:number):Res;json(body:unknown):void};
export default async function handler(req:Req,res:Res){
 res.setHeader("Cache-Control","private, no-store, max-age=0");
 res.setHeader("Vary","Authorization");
 res.setHeader("X-Content-Type-Options","nosniff");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({error:"Method not allowed."});}
 const auth=await authenticateDeveloper(req.headers.authorization);
 if(!auth.ok)return res.status(auth.status).json({error:auth.error});
 try{
  const sql=getDeveloperDatabase();
  const events=await sql`
   SELECT ae.id,ae.event_type,ae.resource_type,ae.resource_id,ae.metadata,ae.created_at,
     r.full_name AS repository_name,dt.title AS task_title,ss.status AS sandbox_status,
     actor.email AS actor_email
   FROM developer_platform.activity_events ae
   LEFT JOIN developer_platform.repositories r ON r.id=ae.repository_id
   LEFT JOIN developer_platform.development_tasks dt ON dt.id=ae.task_id
   LEFT JOIN developer_platform.sandbox_sessions ss ON ss.id=ae.sandbox_session_id
   LEFT JOIN neon_auth."user" actor ON actor.id=ae.actor_user_id
   ORDER BY ae.created_at DESC LIMIT 100
  `;
  return res.status(200).json({events});
 }catch{return res.status(503).json({error:"Shared activity history is not initialized."});}
}
