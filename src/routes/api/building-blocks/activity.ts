import { createFileRoute } from "@tanstack/react-router";
import { authenticateModeratorRequest,buildingBlocksJson } from "@/lib/building-blocks-auth.server";
export const Route=createFileRoute("/api/building-blocks/activity")({server:{handlers:{
 GET:async({request})=>{const auth=await authenticateModeratorRequest(request);if(!auth.ok)return auth.response;
 const {data:events,error}=await auth.devs.from("activity_events").select("id,event_type,resource_type,resource_id,metadata,created_at,repository_id,task_id,sandbox_session_id,actor_user_id").order("created_at",{ascending:false}).limit(100);
 if(error){console.error("[Building Blocks] Activity lookup failed.",error);return buildingBlocksJson({error:"Shared activity history could not be loaded."},503);}
 const repoIds=[...new Set((events??[]).map((event:{repository_id:string|null})=>event.repository_id).filter((id):id is string=>typeof id==="string"))];
 const taskIds=[...new Set((events??[]).map((event:{task_id:string|null})=>event.task_id).filter((id):id is string=>typeof id==="string"))];
 const sessionIds=[...new Set((events??[]).map((event:{sandbox_session_id:string|null})=>event.sandbox_session_id).filter((id):id is string=>typeof id==="string"))];
 const userIds=[...new Set((events??[]).map((event:{actor_user_id:string|null})=>event.actor_user_id).filter((id):id is string=>typeof id==="string"))];
 const [repos,tasks,sessions,profiles]=await Promise.all([
 repoIds.length?auth.devs.from("repositories").select("id,full_name").in("id",repoIds):Promise.resolve({data:[]}),
 taskIds.length?auth.devs.from("development_tasks").select("id,title").in("id",taskIds):Promise.resolve({data:[]}),
 sessionIds.length?auth.devs.from("sandbox_sessions").select("id,status").in("id",sessionIds):Promise.resolve({data:[]}),
 userIds.length?auth.supabase.from("profiles").select("user_id,display_name").in("user_id",userIds):Promise.resolve({data:[]})
 ]);
 const rm=new Map((repos.data??[]).map((row:{id:string;full_name:string})=>[row.id,row.full_name]));
 const tm=new Map((tasks.data??[]).map((row:{id:string;title:string})=>[row.id,row.title]));
 const sm=new Map((sessions.data??[]).map((row:{id:string;status:string})=>[row.id,row.status]));
 const pm=new Map((profiles.data??[]).map((row:{user_id:string;display_name:string})=>[row.user_id,row.display_name]));
 return buildingBlocksJson({events:(events??[]).map(x=>({...x,repository_name:x.repository_id?rm.get(x.repository_id)??null:null,task_title:x.task_id?tm.get(x.task_id)??null:null,sandbox_status:x.sandbox_session_id?sm.get(x.sandbox_session_id)??null:null,actor_email:x.actor_user_id?pm.get(x.actor_user_id)??"Team member":null}))});}
}}});
