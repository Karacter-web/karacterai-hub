type Req={method?:string;headers:{authorization?:string|string[]}};
type Res={setHeader(name:string,value:string):void;status(code:number):Res;json(body:unknown):void};
import { authenticateDeveloper } from "../_lib/neon-auth";
export default async function handler(req:Req,res:Res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET"&&req.method!=="POST"){res.setHeader("Allow","GET, POST");return res.status(405).json({error:"Method not allowed."});}
 const auth=await authenticateDeveloper(req.headers.authorization);
 if(!auth.ok)return res.status(auth.status).json({error:auth.error});
 return res.status(410).json({error:"Personal projects have been retired. Development projects now map directly to centrally registered Karacter Hub repositories.",code:"LEGACY_PERSONAL_WORKSPACE_RETIRED"});
}
