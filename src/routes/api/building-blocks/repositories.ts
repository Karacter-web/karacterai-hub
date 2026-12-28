import { createFileRoute } from "@tanstack/react-router";
import { authenticateModeratorRequest, buildingBlocksJson } from "@/lib/building-blocks-auth.server";
export const Route=createFileRoute("/api/building-blocks/repositories")({server:{handlers:{
 GET:async({request})=>{const auth=await authenticateModeratorRequest(request);if(!auth.ok)return auth.response;
 const {data,error}=await auth.devs.from("repositories").select("id,provider_repository_id,owner,name,full_name,default_branch,visibility,description,updated_at").eq("enabled",true).order("owner").order("name");
 if(error){console.error("[Building Blocks] Repository lookup failed.",error);return buildingBlocksJson({error:"The shared repository registry could not be loaded."},503);}
 return buildingBlocksJson({repositories:data??[],source:"supabase"});}
}}});
