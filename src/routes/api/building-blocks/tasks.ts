import { createFileRoute } from "@tanstack/react-router";
import { authenticateModeratorRequest,buildingBlocksJson,readBuildingBlocksJson } from "@/lib/building-blocks-auth.server";
export const Route=createFileRoute("/api/building-blocks/tasks")({server:{handlers:{
 GET:async({request})=>{const auth=await authenticateModeratorRequest(request);if(!auth.ok)return auth.response;
 const {data:tasks,error}=await auth.devs.from("development_tasks").select("id,title,description,status,priority,created_at,updated_at,completed_at,repository_id,requested_by_user_id,assigned_to_user_id").order("updated_at",{ascending:false}).limit(200);
 if(error){console.error("[Building Blocks] Task list failed.",error);return buildingBlocksJson({error:"Shared engineering tasks could not be loaded."},503);}
 const repoIds=[...new Set((tasks??[]).map(x=>x.repository_id).filter((x):x is string=>!!x))];
 const userIds=[...new Set((tasks??[]).flatMap(x=>[x.requested_by_user_id,x.assigned_to_user_id]).filter((x):x is string=>!!x))];
 const [repos,profiles]=await Promise.all([repoIds.length?auth.devs.from("repositories").select("id,full_name").in("id",repoIds):Promise.resolve({data:[]}),userIds.length?auth.supabase.from("profiles").select("user_id,display_name").in("user_id",userIds):Promise.resolve({data:[]})]);
 const rm=new Map((repos.data??[]).map(x=>[x.id,x.full_name]));const pm=new Map((profiles.data??[]).map(x=>[x.user_id,x.display_name]));
 return buildingBlocksJson({tasks:(tasks??[]).map(x=>({...x,repository:x.repository_id?rm.get(x.repository_id)??null:null,requested_by_email:x.requested_by_user_id?pm.get(x.requested_by_user_id)??"Team member":null,assigned_to_email:x.assigned_to_user_id?pm.get(x.assigned_to_user_id)??"Team member":null}))});},
 POST:async({request})=>{const auth=await authenticateModeratorRequest(request);if(!auth.ok)return auth.response;const parsed=await readBuildingBlocksJson(request);
 if(!parsed.ok)return buildingBlocksJson({error:parsed.status===413?"The task request is too large.":"A valid task is required."},parsed.status);
 const input=parsed.value&&typeof parsed.value==="object"&&!Array.isArray(parsed.value)?parsed.value as Record<string,unknown>:{};
 const title=typeof input["title"]==="string"?input["title"].trim():"";const description=typeof input["description"]==="string"?input["description"].trim():"";const priority=input["priority"]??"normal";const repositoryId=input["repositoryId"];
 if(!title||title.length>240||!["low","normal","high","urgent"].includes(String(priority)))return buildingBlocksJson({error:"Provide a task title and valid priority."},400);
 if(repositoryId!==undefined&&repositoryId!==null&&(typeof repositoryId!=="string"||!/^[0-9a-f-]{36}$/i.test(repositoryId)))return buildingBlocksJson({error:"The repository identifier is invalid."},400);
 const {data:task,error}=await auth.devs.from("development_tasks").insert({title,description:description||null,priority:String(priority),repository_id:typeof repositoryId==="string"?repositoryId:null,requested_by_user_id:auth.user.id}).select("id,title,description,status,priority,created_at,updated_at,repository_id").single();
 if(error||!task){console.error("[Building Blocks] Task creation failed.",error);return buildingBlocksJson({error:"The engineering task could not be created."},503);}
 await auth.devs.from("activity_events").insert({actor_user_id:auth.user.id,repository_id:task.repository_id,task_id:task.id,event_type:"task.created",resource_type:"development_task",resource_id:task.id});
 return buildingBlocksJson({task},201);}
}}});
