import { createFileRoute } from "@tanstack/react-router";
import { proxyAdminAi } from "@/lib/admin-ai-bridge.server";

function jsonError(message:string,status=400){return Response.json({error:message},{status,headers:{"Cache-Control":"no-store"}});}
async function bodyOf(request:Request):Promise<Record<string,unknown>|null>{
  try{const value:unknown=await request.json();return typeof value==="object"&&value!==null&&!Array.isArray(value)?value as Record<string,unknown>:null;}
  catch{return null;}
}
export const Route=createFileRoute("/api/admin/platform")({
  server:{handlers:{
    GET:async({request})=>{
      const url=new URL(request.url);
      const resource=url.searchParams.get("resource")??"overview";
      if(resource==="overview")return proxyAdminAi(request,"/v1/platform");
      if(resource==="agents")return proxyAdminAi(request,"/v1/agents");
      if(resource==="tasks")return proxyAdminAi(request,"/v1/tasks");
      if(resource==="task"){
        const id=url.searchParams.get("id");
        if(!id||!/^[0-9a-f-]{36}$/i.test(id))return jsonError("A valid task ID is required.");
        return proxyAdminAi(request,"/v1/tasks/"+encodeURIComponent(id));
      }
      if(resource==="approvals")return proxyAdminAi(request,"/v1/approvals");
      if(resource==="credential-grants")return proxyAdminAi(request,"/v1/credentials/grants");
      if(resource==="github-installations")return proxyAdminAi(request,"/v1/github/installations");
      if(resource==="github-repositories"){
        const installationId=url.searchParams.get("installationId");
        if(!installationId||!/^[0-9]{1,20}$/.test(installationId))return jsonError("A valid GitHub installation ID is required.");
        return proxyAdminAi(request,"/v1/github/repositories?installationId="+encodeURIComponent(installationId));
      }
      if(resource==="artifact-download"){
        const id=url.searchParams.get("id");
        if(!id||!/^[0-9a-f-]{36}$/i.test(id))return jsonError("A valid artifact ID is required.");
        const response=await proxyAdminAi(request,"/v1/artifacts/"+encodeURIComponent(id)+"/download");
        if(!response.ok)return response;
        const payload=await response.json().catch(()=>null) as {url?:unknown}|null;
        if(typeof payload?.url!=="string")return jsonError("Artifact download URL could not be created.",502);
        return Response.redirect(payload.url,302);
      }
      return jsonError("Unknown Admin AI resource.");
    },
    POST:async({request})=>{
      const body=await bodyOf(request);
      if(!body||typeof body["action"]!=="string")return jsonError("A valid action is required.");
      if(body["action"]==="ask"&&typeof body["prompt"]==="string")
        return proxyAdminAi(request,"/v1/guardian/ask","POST",{prompt:body["prompt"],agentId:"guardian",taskType:"guardian.chat",idempotencyKey:body["idempotencyKey"]});
      if(body["action"]==="review-approval"&&typeof body["id"]==="string"&&["approved","rejected"].includes(String(body["decision"])))
        return proxyAdminAi(request,"/v1/approvals/"+encodeURIComponent(body["id"]),"PATCH",{decision:body["decision"]});
      if(body["action"]==="execute-approval"&&typeof body["id"]==="string")
        return proxyAdminAi(request,"/v1/approvals/"+encodeURIComponent(body["id"])+"/execute","POST",{});
      if(body["action"]==="grant-credential"&&typeof body["vaultSecretId"]==="string"&&typeof body["agentId"]==="string"&&typeof body["purpose"]==="string")
        return proxyAdminAi(request,"/v1/credentials/grants","POST",{vaultSecretId:body["vaultSecretId"],agentId:body["agentId"],purpose:body["purpose"]});
      if(body["action"]==="revoke-credential"&&typeof body["id"]==="string")
        return proxyAdminAi(request,"/v1/credentials/grants/"+encodeURIComponent(body["id"]),"DELETE");
      if(body["action"]==="connect-github"&&typeof body["installationId"]==="string")
        return proxyAdminAi(request,"/v1/github/installations/connect","POST",{installationId:body["installationId"]});
      if(body["action"]==="set-github-repository"&&typeof body["installationId"]==="string"&&typeof body["repositoryId"]==="number"&&typeof body["fullName"]==="string"&&typeof body["enabled"]==="boolean")
        return proxyAdminAi(request,"/v1/github/repositories/allowlist","POST",{installationId:body["installationId"],repositoryId:body["repositoryId"],fullName:body["fullName"],enabled:body["enabled"]});
      return jsonError("The requested Admin AI action is not supported.");
    }
  }}
});
