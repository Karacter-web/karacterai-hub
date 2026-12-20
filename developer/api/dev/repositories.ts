import { authenticateDeveloper } from "../_lib/neon-auth";
import { getDeveloperDatabase } from "../_lib/database";
import { listPlatformRepositories, GitHubIntegrationNotConfiguredError } from "../_lib/github";

type Req = { method?: string; headers: { authorization?: string | string[] } };
type Res = { setHeader(name:string,value:string):void; status(code:number):Res; json(body:unknown):void };

export default async function handler(req:Req,res:Res) {
  res.setHeader("Cache-Control","private, no-store, max-age=0");
  res.setHeader("Vary","Authorization");
  res.setHeader("X-Content-Type-Options","nosniff");
  if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({error:"Method not allowed."});}
  const auth=await authenticateDeveloper(req.headers.authorization);
  if(!auth.ok)return res.status(auth.status).json({error:auth.error});
  try {
    const repositories=await listPlatformRepositories();
    const sql=getDeveloperDatabase();
    for(const repository of repositories){
      await sql`
        INSERT INTO developer_platform.repositories
          (provider,provider_repository_id,owner,name,default_branch,visibility,description,metadata,enabled)
        VALUES
          ('github',${repository.id},${repository.owner.login},${repository.name},
           ${repository.default_branch},${repository.private?"private":"public"},${repository.description},
           ${JSON.stringify({archived:repository.archived})}::jsonb,true)
        ON CONFLICT (provider_repository_id) DO UPDATE SET
          owner=EXCLUDED.owner,name=EXCLUDED.name,default_branch=EXCLUDED.default_branch,
          visibility=EXCLUDED.visibility,description=EXCLUDED.description,
          metadata=EXCLUDED.metadata,enabled=true,updated_at=now()
      `;
    }
    const rows=await sql`
      SELECT id,provider_repository_id,owner,name,full_name,default_branch,visibility,description,updated_at
      FROM developer_platform.repositories WHERE enabled=true ORDER BY owner,name
    `;
    return res.status(200).json({repositories:rows,source:"github-app-installation"});
  } catch(error) {
    if(error instanceof GitHubIntegrationNotConfiguredError)
      return res.status(503).json({error:"The platform GitHub App is not configured.",code:"GITHUB_APP_NOT_CONFIGURED"});
    return res.status(502).json({error:error instanceof Error?error.message:"Repository registry could not be synchronized."});
  }
}
