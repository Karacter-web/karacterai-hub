import { createHmac, randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import { authenticateRequest } from "@/lib/supabase-auth.server";

const SCOPES=[
  "platform:read","agents:read","tasks:create","tasks:read","tasks:execute",
  "approvals:read","approvals:review","credentials:read","credentials:manage",
  "github:read","github:manage","artifacts:read","artifacts:write"
];

function base64url(value:string):string{
  return Buffer.from(value).toString("base64url");
}
function signBridgeToken(secret:string,subject:string):string{
  const now=Math.floor(Date.now()/1000);
  const header=base64url(JSON.stringify({alg:"HS256",typ:"JWT"}));
  const payload=base64url(JSON.stringify({
    iss:process.env["ADMIN_BRIDGE_ISSUER"]??"karacter-hub-app",
    aud:process.env["ADMIN_BRIDGE_AUDIENCE"]??"karacter-hub-admin-ai",
    sub:subject,roles:["admin"],scopes:SCOPES,
    iat:now,exp:now+300,jti:randomUUID()
  }));
  const unsigned=header+"."+payload;
  return unsigned+"."+createHmac("sha256",secret).update(unsigned).digest("base64url");
}

export async function proxyAdminAi(
  request:Request,
  path:string,
  method:"GET"|"POST"|"PATCH"|"DELETE"="GET",
  body?:unknown
):Promise<Response>{
  const authentication=await authenticateRequest(request);
  if(!authentication.ok)return authentication.response;
  const {data:isAdmin,error}=await authentication.supabase.rpc("is_admin");
  if(error||isAdmin!==true)return Response.json({error:"Administrator access is required."},{status:403});
  const secret=process.env["ADMIN_BRIDGE_JWT_SECRET"];
  const baseUrl=process.env["ADMIN_AI_GATEWAY_URL"];
  if(!secret||secret.length<32||!baseUrl)return Response.json({error:"Admin AI Gateway bridge is not configured on this deployment."},{status:503});
  let upstream:Response;
  try{
    upstream=await fetch(new URL(path,baseUrl.endsWith("/")?baseUrl:baseUrl+"/"),{
      method,
      headers:{
        Authorization:"Bearer "+signBridgeToken(secret,authentication.user.id),
        Accept:"application/json",
        ...(body!==undefined?{"Content-Type":"application/json"}:{})
      },
      ...(body!==undefined?{body:JSON.stringify(body)}:{}),
      cache:"no-store",
      signal:AbortSignal.timeout(30_000)
    });
  }catch{
    return Response.json({error:"The Admin AI Gateway is unreachable."},{status:502,headers:{"Cache-Control":"no-store"}});
  }
  const headers=new Headers();
  headers.set("Cache-Control","no-store, max-age=0");
  headers.set("Pragma","no-cache");
  headers.set("Content-Type",upstream.headers.get("content-type")??"application/json");
  return new Response(upstream.body,{status:upstream.status,headers});
}
