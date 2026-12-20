import { authenticateDeveloper } from "../_lib/neon-auth";
import { getDeveloperDatabase } from "../_lib/database";
type Req={method?:string;headers:{authorization?:string|string[]};body?:unknown};
type Res={setHeader(name:string,value:string):void;status(code:number):Res;json(body:unknown):void};
export default async function handler(req:Req,res:Res){
 res.setHeader("Cache-Control","private, no-store, max-age=0");
 res.setHeader("Vary","Authorization");
 res.setHeader("X-Content-Type-Options","nosniff");
 if(req.method!=="GET"&&req.method!=="POST"){res.setHeader("Allow","GET, POST");return res.status(405).json({error:"Method not allowed."});}
 const auth=await authenticateDeveloper(req.headers.authorization);
 if(!auth.ok)return res.status(auth.status).json({error:auth.error});
 try{
  const sql=getDeveloperDatabase();
  if(req.method==="GET"){
   const rows=await sql`
    SELECT t.id,t.title,t.description,t.status,t.priority,t.created_at,t.updated_at,t.completed_at,
      r.id AS repository_id,r.full_name AS repository,
      requester.email AS requested_by_email,assignee.email AS assigned_to_email
    FROM developer_platform.development_tasks t
    LEFT JOIN developer_platform.repositories r ON r.id=t.repository_id
    LEFT JOIN neon_auth."user" requester ON requester.id=t.requested_by_user_id
    LEFT JOIN neon_auth."user" assignee ON assignee.id=t.assigned_to_user_id
    ORDER BY CASE t.status WHEN 'in_progress' THEN 0 WHEN 'queued' THEN 1 WHEN 'blocked' THEN 2 ELSE 3 END,
      CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
      t.updated_at DESC LIMIT 200
   `;
   return res.status(200).json({tasks:rows});
  }
  const input=req.body&&typeof req.body==="object"&&!Array.isArray(req.body)?req.body as Record<string,unknown>:null;
  const title=typeof input?.title==="string"?input.title.trim():"";
  const description=typeof input?.description==="string"?input.description.trim():null;
  const repositoryId=input?.repositoryId;
  const priority=input?.priority;
  if(title.length<1||title.length>240||!(priority===undefined||["low","normal","high","urgent"].includes(String(priority))))return res.status(400).json({error:"Provide a task title and valid priority."});
  const rows=await sql`
   INSERT INTO developer_platform.development_tasks(repository_id,title,description,priority,requested_by_user_id)
   VALUES(
    ${typeof repositoryId==="string"?repositoryId:null}::uuid,
    ${title},${description},${typeof priority==="string"?priority:"normal"},${auth.user.id}::uuid
   ) RETURNING id,title,description,status,priority,created_at,updated_at
  `;
  const task=Array.isArray(rows)?rows[0] as {id:string}|undefined:undefined;
  if(!task)return res.status(500).json({error:"Task could not be created."});
  await sql`
   INSERT INTO developer_platform.activity_events(actor_user_id,repository_id,task_id,event_type,resource_type,resource_id)
   VALUES(${auth.user.id}::uuid,${typeof repositoryId==="string"?repositoryId:null}::uuid,${task.id}::uuid,'task.created','development_task',${task.id})
  `;
  return res.status(201).json({task});
 }catch{return res.status(503).json({error:"Shared task storage is not ready."});}
}
