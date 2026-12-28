import { createFileRoute } from "@tanstack/react-router";
import { authenticateModeratorRequest,buildingBlocksJson } from "@/lib/building-blocks-auth.server";
export const Route=createFileRoute("/api/building-blocks/sandboxes")({server:{handlers:{
 GET:async({request})=>{const auth=await authenticateModeratorRequest(request);if(!auth.ok)return auth.response;
 const {data:sessions,error}=await auth.devs.from("sandbox_sessions").select("id,repository_id,provider_sandbox_id,status,created_by_user_id,started_at,expires_at,stopped_at,created_at").order("created_at",{ascending:false}).limit(100);
 if(error){console.error("[Building Blocks] Sandbox session lookup failed.",error);return buildingBlocksJson({error:"Shared sandbox sessions could not be loaded."},503);}
 const ids=[...new Set((sessions??[]).map((session:{repository_id:string})=>session.repository_id))];
 const {data:repos}=ids.length?await auth.devs.from("repositories").select("id,full_name").in("id",ids):{data:[]};
 const names=new Map((repos??[]).map((row:{id:string;full_name:string})=>[row.id,row.full_name]));
 return buildingBlocksJson({sessions:(sessions??[]).map(x=>({...x,repository:names.get(x.repository_id)??"Unknown repository"}))});},
 POST:async({request})=>{const auth=await authenticateModeratorRequest(request);if(!auth.ok)return auth.response;
 return buildingBlocksJson({error:"E2B sandbox provisioning is not yet enabled in the unified server. No sandbox was created.",code:"E2B_SERVER_MIGRATION_PENDING"},503);}
}}});
