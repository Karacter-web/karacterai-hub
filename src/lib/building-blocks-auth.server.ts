import { authenticateRequest } from "@/lib/supabase-auth.server";

export async function authenticateModeratorRequest(request: Request) {
  const authentication = await authenticateRequest(request);
  if (!authentication.ok) return { ok: false as const, response: authentication.response };
  const { data: moderator, error } = await authentication.supabase
    .from("user_roles").select("user_id")
    .eq("user_id", authentication.user.id).eq("role", "moderator").maybeSingle();
  if (error) return { ok: false as const, response: Response.json({ error: "Your moderator permissions could not be verified." }, { status: 503, headers: { "Cache-Control": "no-store" } }) };
  if (!moderator) return { ok: false as const, response: Response.json({ error: "Moderator access is required." }, { status: 403, headers: { "Cache-Control": "no-store" } }) };
  return { ok: true as const, user: authentication.user, supabase: authentication.supabase, devs: authentication.supabase.schema("devs") as any };
}
export function buildingBlocksJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" } });
}
export async function readBuildingBlocksJson(request: Request, maxBytes = 16_384): Promise<{ok:true;value:unknown}|{ok:false;status:400|413}> {
  const length=Number(request.headers.get("content-length"));
  if(Number.isFinite(length)&&length>maxBytes)return {ok:false,status:413};
  const reader=request.body?.getReader(); if(!reader)return {ok:false,status:400};
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return {ok:false,status:413};}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  try{return {ok:true,value:JSON.parse(new TextDecoder().decode(bytes)) as unknown};}catch{return {ok:false,status:400};}
}
