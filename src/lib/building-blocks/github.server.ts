import { createPrivateKey, sign as signSignature } from "node:crypto";

export type GitHubRepository = {
  id:number;name:string;full_name:string;owner:{login:string};default_branch:string;
  private:boolean;description:string|null;archived:boolean;
};
export class GitHubIntegrationNotConfiguredError extends Error {
  constructor(){super("The platform GitHub App is not configured.");this.name="GitHubIntegrationNotConfiguredError";}
}
async function installationToken():Promise<string>{
 const appId=process.env["GITHUB_APP_ID"]?.trim();
 const installationId=process.env["GITHUB_INSTALLATION_ID"]?.trim();
 const privateKey=process.env["GITHUB_APP_PRIVATE_KEY"]?.replace(/\\n/g,"\n").trim();
 if(!appId||!installationId||!privateKey)throw new GitHubIntegrationNotConfiguredError();
 const now=Math.floor(Date.now()/1000);
 const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString("base64url");
 const unsigned=`${encode({alg:"RS256",typ:"JWT"})}.${encode({iat:now-30,exp:now+8*60,iss:appId})}`;
 const jwt=`${unsigned}.${signSignature("RSA-SHA256",Buffer.from(unsigned),createPrivateKey(privateKey)).toString("base64url")}`;
 const response=await fetch(`https://api.github.com/app/installations/${encodeURIComponent(installationId)}/access_tokens`,{method:"POST",headers:{Accept:"application/vnd.github+json",Authorization:`Bearer ${jwt}`,"X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},body:"{}"});
 if(!response.ok)throw new Error("The platform GitHub App could not issue an installation token.");
 const payload=await response.json() as {token?:string};if(!payload.token)throw new Error("GitHub did not return an installation token.");return payload.token;
}
export async function listPlatformRepositories():Promise<GitHubRepository[]>{
 const token=await installationToken();const result:GitHubRepository[]=[];
 for(let page=1;page<=10;page++){
  const response=await fetch(`https://api.github.com/installation/repositories?per_page=100&page=${page}`,{headers:{Accept:"application/vnd.github+json",Authorization:`Bearer ${token}`,"X-GitHub-Api-Version":"2022-11-28"}});
  if(!response.ok)throw new Error("The installed GitHub App could not list its repositories.");
  const payload=await response.json() as {repositories?:GitHubRepository[];total_count?:number};
  const items=payload.repositories??[];result.push(...items);if(items.length<100||result.length>=(payload.total_count??0))break;
 }
 return result.filter(x=>x.owner.login.toLowerCase()==="karacter-web"&&!x.archived);
}
