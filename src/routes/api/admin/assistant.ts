import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { proxyAdminAi } from "@/lib/admin-ai-bridge.server";

const schema=z.object({messages:z.array(z.object({role:z.enum(["user","assistant"]),text:z.string().trim().min(1).max(8000)})).min(1).max(20)});
export const Route=createFileRoute("/api/admin/assistant")({
  server:{handlers:{
    POST:async({request})=>{
      let body:unknown;
      try{body=await request.json();}catch{return Response.json({error:"A valid JSON request body is required."},{status:400});}
      const parsed=schema.safeParse(body);
      if(!parsed.success||parsed.data.messages.at(-1)?.role!=="user")return Response.json({error:"Send a conversation ending with a user message."},{status:400});
      const transcript=parsed.data.messages.slice(-12).map(message=>(message.role==="user"?"Administrator":"Guardian")+": "+message.text).join("\n\n");
      return proxyAdminAi(request,"/v1/guardian/ask","POST",{agentId:"guardian",taskType:"guardian.chat",prompt:transcript});
    }
  }}
});
