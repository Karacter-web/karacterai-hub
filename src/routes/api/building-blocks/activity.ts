import { createFileRoute } from "@tanstack/react-router";
import { authenticateModeratorRequest,buildingBlocksJson } from "@/lib/building-blocks-auth.server";
export const Route=createFileRoute("/api/building-blocks/activity")({server:{handlers:{
 GET:async({request})=>{const auth=await authenticateModeratorRequest(request);if(!auth.ok)return auth.response;
 const {data:events,error}=await auth.devs.from("activity_events").select("id,event_type,resource_type,resource_id,metadata,created_at,repository_id,task_id,sandbox_session_id,actor_user_id").order("created_at",{ascending:false}).limit(100);
 if(error){console.error("[Building Blocks] Activity lookup failed.",error);return buildingBlocksJson({error:"Shared activity history could not be loaded."},503);}
 const ids=(key:"repository_id"|"task_id"|"sandbox_session_id"|"actor_user_id")=>[...new Set((events??[]).map(x=>x[key]).filter((x):x is string=>!!x))];
 const [repos,tasks,sessions,profiles]=await Promise.all([
 ids("repository_id").length?auth.devs.from("repositories").select("id,full_name").in("id",ids("repository_id")):Promise.resolve({data:[]}),
 ids("task_id").length?auth.devs.from("development_tasks").select("id,title").in("id",ids("task_id")):Promise.resolve({data:[]}),
 ids("sandbox_session_id").length?auth.devs.from("sandbox_sessions").select("id,status").in("id",ids("sandbox_session_id")):Promise.resolve({data:[]}),
 ids("actor_user_id").length?auth.supabase.from("profiles").select("user_id,display_name").in("user_id",ids("actor_user_id")):Promise.resolve({data:[]})
 ]);
 const rm=new Map((repos.data??[]).map(x=>[x.id,x.full_name]));const tm=new Map((tasks.data??[]).map(x=>[x.id,x.title]));const sm=new Map((sessions.data??[]).map(x=>[x.id,x.status]));const pm=new Map((profiles.data??[]).map(x=>[x.user_id,x.display_name]));
 return buildingBlocksJson({events:(events??[]).map(x=>({...x,repository_name:x.repository_id?rm.get(x.repository_id)??null:null,task_title:x.task_id?tm.get(x.task_id)??null:null,sandbox_status:x.sandbox_session_id?sm.get(x.sandbox_session_id)??null:null,actor_email:x.actor_user_id?pm.get(x.actor_user_id)??"Team member":null}))});}
}}});
