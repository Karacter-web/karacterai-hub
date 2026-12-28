import { createFileRoute } from "@tanstack/react-router";
import { authenticateModeratorRequest,buildingBlocksJson } from "@/lib/building-blocks-auth.server";
import { GitHubIntegrationNotConfiguredError,listPlatformRepositories } from "@/lib/building-blocks/github.server";
export const Route=createFileRoute("/api/building-blocks/repositories")({server:{handlers:{
 GET:async({request})=>{const auth=await authenticateModeratorRequest(request);if(!auth.ok)return auth.response;
 let warning:string|undefined;let source="supabase";
 try{
  const repositories=await listPlatformRepositories();
  if(repositories.length){
   const {error}=await auth.devs.from("repositories").upsert(repositories.map(r=>({provider:"github",provider_repository_id:r.id,owner:r.owner.login,name:r.name,default_branch:r.default_branch,visibility:r.private?"private":"public",description:r.description,metadata:{archived:r.archived},enabled:true})),{onConflict:"provider_repository_id"});
   if(error)throw error;
  }
  source="github-app-installation";
 }catch(error){warning=error instanceof GitHubIntegrationNotConfiguredError?"GitHub App credentials are not configured. Showing previously registered repositories.":"GitHub repository synchronization failed. Showing previously registered repositories.";}
 const {data,error}=await auth.devs.from("repositories").select("id,provider_repository_id,owner,name,full_name,default_branch,visibility,description,updated_at").eq("enabled",true).order("owner").order("name");
 if(error){console.error("[Building Blocks] Repository lookup failed.",error);return buildingBlocksJson({error:"The shared repository registry could not be loaded."},503);}
 return buildingBlocksJson({repositories:data??[],source,...(warning?{warning}:{})});}
}}});
