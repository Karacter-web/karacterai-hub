import { Sandbox } from "e2b";
import { authenticateDeveloper } from "../_lib/neon-auth";
import { DatabaseNotConfiguredError, getDeveloperDatabase } from "../_lib/database";
import { createWorkspaceSandbox, SandboxNotConfiguredError, SANDBOX_TIMEOUT_MS } from "../_lib/e2b";

type Req = { method?: string; headers: { authorization?: string | string[] }; body?: unknown };
type Res = { setHeader(name:string,value:string):void; status(code:number):Res; json(body:unknown):void };

function bodyObject(value:unknown):Record<string,unknown>|null {
  return value && typeof value==="object" && !Array.isArray(value) ? value as Record<string,unknown> : null;
}
function uuid(value:unknown):value is string {
  return typeof value==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function headers(res:Res) {
  res.setHeader("Cache-Control","private, no-store, max-age=0");
  res.setHeader("Vary","Authorization");
  res.setHeader("X-Content-Type-Options","nosniff");
}
export default async function handler(req:Req,res:Res) {
  headers(res);
  if(!["GET","POST","DELETE"].includes(req.method??"")) {
    res.setHeader("Allow","GET, POST, DELETE");
    return res.status(405).json({error:"Method not allowed."});
  }
  const auth=await authenticateDeveloper(req.headers.authorization);
  if(!auth.ok)return res.status(auth.status).json({error:auth.error});
  let sql:ReturnType<typeof getDeveloperDatabase>;
  try { sql=getDeveloperDatabase(); }
  catch(error) {
    if(error instanceof DatabaseNotConfiguredError)return res.status(503).json({error:"Developer database is not configured.",code:"DATABASE_NOT_CONFIGURED"});
    return res.status(500).json({error:"Unable to initialize developer database."});
  }

  if(req.method==="GET") {
    try {
      const rows=await sql`
        SELECT ss.id,ss.repository_id,r.full_name AS repository,ss.provider_sandbox_id,
          ss.status,ss.created_by_user_id,creator.email AS created_by_email,
          ss.started_at,ss.expires_at,ss.stopped_at,ss.created_at
        FROM developer_platform.sandbox_sessions ss
        INNER JOIN developer_platform.repositories r ON r.id=ss.repository_id
        LEFT JOIN neon_auth."user" creator ON creator.id=ss.created_by_user_id
        WHERE ss.status IN ('provisioning','running','paused')
        ORDER BY ss.created_at DESC LIMIT 100
      `;
      return res.status(200).json({sessions:rows});
    } catch { return res.status(503).json({error:"Shared sandbox session storage is not ready."}); }
  }

  const input=bodyObject(req.body);
  if(req.method==="DELETE") {
    const sessionId=input?.sessionId;
    if(!uuid(sessionId))return res.status(400).json({error:"A valid sandbox session ID is required."});
    try {
      const rows=await sql`
        SELECT provider_sandbox_id FROM developer_platform.sandbox_sessions
        WHERE id=${sessionId}::uuid AND status IN ('running','paused','provisioning')
        LIMIT 1
      `;
      const session=Array.isArray(rows)?rows[0] as {provider_sandbox_id:string|null}|undefined:undefined;
      if(!session)return res.status(404).json({error:"Shared sandbox session not found or already stopped."});
      if(session.provider_sandbox_id)await Sandbox.connect(session.provider_sandbox_id).then(s=>s.kill());
      await sql`
        UPDATE developer_platform.sandbox_sessions
        SET status='stopped',stopped_at=now(),updated_at=now()
        WHERE id=${sessionId}::uuid AND status IN ('running','paused','provisioning')
      `;
      await sql`
        INSERT INTO developer_platform.activity_events(actor_user_id,sandbox_session_id,event_type,resource_type,resource_id)
        VALUES(${auth.user.id}::uuid,${sessionId}::uuid,'sandbox.stopped','sandbox_session',${sessionId})
      `;
      return res.status(200).json({stopped:true});
    } catch { return res.status(502).json({error:"The shared sandbox could not be stopped."}); }
  }

  const repositoryId=input?.repositoryId;
  if(!uuid(repositoryId))return res.status(400).json({error:"Select a registered Karacter Hub repository."});
  try {
    const repoRows=await sql`
      SELECT id,full_name FROM developer_platform.repositories
      WHERE id=${repositoryId}::uuid AND enabled=true
        AND provider='github' AND lower(owner)='karacter-web'
      LIMIT 1
    `;
    const repository=Array.isArray(repoRows)?repoRows[0] as {id:string;full_name:string}|undefined:undefined;
    if(!repository)return res.status(404).json({error:"Repository is not registered or is not enabled."});

    const activeRows=await sql`
      SELECT count(*)::int AS active_count
      FROM developer_platform.sandbox_sessions
      WHERE status IN ('provisioning','running','paused') AND expires_at>now()
    `;
    const activeCount=Number((Array.isArray(activeRows)?activeRows[0] as {active_count?:number}:undefined)?.active_count??0);
    if(activeCount>=5)return res.status(429).json({error:"The platform has reached its five-session concurrency limit.",code:"PLATFORM_SANDBOX_LIMIT"});

    const sandbox=await createWorkspaceSandbox({actorUserId:auth.user.id,repositoryFullName:repository.full_name});
    try {
      const expiresAt=new Date(Date.now()+SANDBOX_TIMEOUT_MS);
      const rows=await sql`
        INSERT INTO developer_platform.sandbox_sessions(
          repository_id,provider,provider_sandbox_id,status,created_by_user_id,started_at,expires_at
        ) VALUES(
          ${repository.id}::uuid,'e2b',${sandbox.sandboxId},'running',
          ${auth.user.id}::uuid,now(),${expiresAt.toISOString()}::timestamptz
        )
        RETURNING id,repository_id,status,created_by_user_id,started_at,expires_at,created_at
      `;
      const session=Array.isArray(rows)?rows[0] as {id:string;repository_id:string;status:string;created_by_user_id:string;started_at:string;expires_at:string;created_at:string}|undefined:undefined;
      if(!session)throw new Error("Session record was not created.");
      await sql`
        INSERT INTO developer_platform.activity_events(actor_user_id,repository_id,sandbox_session_id,event_type,resource_type,resource_id)
        VALUES(${auth.user.id}::uuid,${repository.id}::uuid,${session.id}::uuid,'sandbox.started','sandbox_session',${session.id})
      `;
      return res.status(201).json({session,repository:repository.full_name});
    } catch(error) {
      await sandbox.kill().catch(()=>undefined);
      throw error;
    }
  } catch(error) {
    if(error instanceof SandboxNotConfiguredError)return res.status(503).json({error:"E2B is not configured. Set E2B_API_KEY and E2B_TEMPLATE_ID.",code:"E2B_NOT_CONFIGURED"});
    const message=error instanceof Error?error.message:"";
    if(message.includes("GitHub App"))return res.status(503).json({error:message,code:"GITHUB_APP_NOT_CONFIGURED"});
    return res.status(502).json({error:message||"The shared development session could not be started."});
  }
}
