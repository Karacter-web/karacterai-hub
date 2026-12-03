import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bot, Check, Circle, Clock3, Download, LoaderCircle, Plus, Send, ShieldCheck, Sparkles, UserRound, X } from "lucide-react";

import { AdminPageHeading } from "@/components/karacter/admin/admin-shared";
import { AssistantComposerTools } from "@/components/karacter/assistant-composer-tools";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { formatMessageWithAttachments, useAssistantComposer } from "@/hooks/use-assistant-composer";
import { supabase } from "@/integrations/supabase/client";

type ChatMessage={role:"user"|"assistant";text:string};
type Agent={id:string;name:string;responsibility:string;enabled:boolean;defaultAccess:string};
type Task={id:string;agent_id:string;task_type:string;status:string;created_at:string;artifacts?:Array<{id:string;fileName:string;contentType:string;byteSize:number;expiresAt:string}>;result_payload?:{answer?:string;approvals?:Array<{id:string;status:string}>}|null};
type Approval={id:string;task_id:string;requested_by:string;action_type:string;action_summary:string;status:string;expires_at:string;created_at:string};

const starterPrompts=[
  "Plan the next development milestones for Karacter Hub.",
  "Audit the Admin AI architecture and identify implementation risks.",
  "Research an engineering issue and recommend a safe solution."
];

export const Route=createFileRoute("/_authenticated/admin/assistant")({
  head:()=>({meta:[{title:"Guardian | Karacter Hub Admin"},{name:"description",content:"Guardian AI agent orchestration and administration workspace."}]}),
  component:AdminAssistantPage
});

async function adminFetch(path:string,init?:RequestInit){
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session?.access_token)throw new Error("Your admin session has expired. Sign in again.");
  return fetch(path,{...init,headers:{Authorization:"Bearer "+data.session.access_token,Accept:"application/json",...init?.headers},cache:"no-store"});
}
async function readPayload(response:Response){
  const payload:unknown=await response.json().catch(()=>null);
  if(!response.ok){
    const message=typeof payload==="object"&&payload!==null&&"error" in payload&&typeof payload.error==="string"?payload.error:"Admin AI request failed.";
    throw new Error(message);
  }
  return payload as Record<string,unknown>|null;
}
function AdminAssistantPage(){
  const [messages,setMessages]=useState<ChatMessage[]>([]);
  const [draft,setDraft]=useState("");
  const [isSending,setIsSending]=useState(false);
  const [errorMessage,setErrorMessage]=useState("");
  const [agents,setAgents]=useState<Agent[]>([]);
  const [tasks,setTasks]=useState<Task[]>([]);
  const [approvals,setApprovals]=useState<Approval[]>([]);
  const [reviewingId,setReviewingId]=useState("");
  const [reviewError,setReviewError]=useState("");
  const [platformError,setPlatformError]=useState("");
  const scrollContainerRef=useRef<HTMLDivElement>(null);
  const textareaRef=useRef<HTMLTextAreaElement>(null);
  const composer=useAssistantComposer(transcript=>setDraft(current=>`${current}${current.trim()?" ":""}${transcript}`));

  async function refreshPlatform(){
    try{
      const [agentResponse,taskResponse,approvalResponse]=await Promise.all([
        adminFetch("/api/admin/platform?resource=agents"),
        adminFetch("/api/admin/platform?resource=tasks"),
        adminFetch("/api/admin/platform?resource=approvals")
      ]);
      const [agentData,taskData,approvalData]=await Promise.all([readPayload(agentResponse),readPayload(taskResponse),readPayload(approvalResponse)]);
      setAgents(Array.isArray(agentData?.["agents"])?agentData["agents"] as Agent[]:[]);
      setTasks(Array.isArray(taskData?.["tasks"])?taskData["tasks"] as Task[]:[]);
      setApprovals(Array.isArray(approvalData?.["approvals"])?approvalData["approvals"] as Approval[]:[]);
      setPlatformError("");
    }catch(error){setPlatformError(error instanceof Error?error.message:"Platform status could not be loaded.");}
  }

  useEffect(()=>{void refreshPlatform();},[]);
  useEffect(()=>{const el=scrollContainerRef.current;if(el)el.scrollTop=el.scrollHeight;},[messages,isSending]);

  async function sendMessage(event?:FormEvent<HTMLFormElement>,promptOverride?:string){
    event?.preventDefault();
    let text:string;
    try{text=formatMessageWithAttachments(promptOverride??draft,composer.attachments).trim();}
    catch(error){setErrorMessage(error instanceof Error?error.message:"The attached text is too long.");return;}
    if(!text||isSending)return;
    const nextMessages:ChatMessage[]=[...messages,{role:"user",text}];
    setMessages(nextMessages);setDraft("");setErrorMessage("");setIsSending(true);
    try{
      const context=nextMessages.slice(-12).map(message=>(message.role==="user"?"Administrator":"Guardian")+": "+message.text).join("\n\n");
      const submitted=await adminFetch("/api/admin/platform",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"ask",prompt:context})});
      const created=await readPayload(submitted);
      const taskId=typeof created?.["taskId"]==="string"?created["taskId"]:typeof created?.["task"]==="object"&&created["task"]!==null&&"id" in created["task"]&&typeof created["task"].id==="string"?created["task"].id:null;
      if(!taskId)throw new Error("Guardian did not return a task identifier.");
      let finalTask:Task|null=null;
      for(let attempt=0;attempt<75;attempt++){
        await new Promise(resolve=>setTimeout(resolve,1600));
        const response=await adminFetch("/api/admin/platform?resource=task&id="+encodeURIComponent(taskId));
        const payload=await readPayload(response);
        const task=payload?.["task"] as Task|undefined;
        if(task&&["completed","waiting_approval","failed","cancelled","requires_revision"].includes(task.status)){finalTask=task;break;}
      }
      await refreshPlatform();
      if(!finalTask)throw new Error("Guardian is still processing this task. Check the task monitor for its latest status.");
      if(finalTask.status==="failed")throw new Error("Guardian task failed. Review the task status and runtime logs.");
      const result=finalTask.result_payload;
      const answer=typeof result?.answer==="string"?result.answer:"Guardian finished without a text response.";
      const suffix=finalTask.status==="waiting_approval"?"\n\nA proposed operation is waiting in the approval queue. It has not been executed.":"";
      setMessages(current=>[...current,{role:"assistant",text:answer+suffix}]);
      composer.clearAttachments();
    }catch(error){setErrorMessage(error instanceof Error?error.message:"Guardian could not complete the task.");}
    finally{setIsSending(false);textareaRef.current?.focus();}
  }

  async function executeApproval(id:string){
    setReviewingId(id);setReviewError("");
    try{
      const response=await adminFetch("/api/admin/platform",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"execute-approval",id})});
      await readPayload(response);await refreshPlatform();
    }catch(error){setReviewError(error instanceof Error?error.message:"Approved action execution failed.");}
    finally{setReviewingId("");}
  }

  async function reviewApproval(id:string,decision:"approved"|"rejected"){
    setReviewingId(id);setReviewError("");
    try{
      const response=await adminFetch("/api/admin/platform",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"review-approval",id,decision})});
      await readPayload(response);await refreshPlatform();
    }catch(error){setReviewError(error instanceof Error?error.message:"Approval review failed.");}
    finally{setReviewingId("");}
  }
  function handleKeyDown(event:KeyboardEvent<HTMLTextAreaElement>){
    if(event.key==="Enter"&&(event.ctrlKey||event.metaKey)){event.preventDefault();void sendMessage();}
  }
  function startNewConversation(){if(isSending)return;setMessages([]);setDraft("");setErrorMessage("");composer.clearAttachments();if(composer.isListening)composer.toggleVoiceInput();textareaRef.current?.focus();}

  const pendingApprovals=approvals.filter(item=>item.status==="pending");
  const approvedApprovals=approvals.filter(item=>item.status==="approved");
  return(
    <div className="admin-page space-y-6">
      <AdminPageHeading eyebrow="AGENT ORCHESTRATION" title="Guardian" description="Primary administrator-facing agent. Guardian plans work, delegates bounded tasks and supervises execution." action={<Button variant="outline" className="admin-heading-action" onClick={startNewConversation} disabled={isSending||messages.length===0}><Plus className="mr-2 size-4" aria-hidden="true"/>New chat</Button>}/>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardContent className="flex items-center gap-3 p-4"><Bot className="size-5 text-muted-foreground"/><div><p className="text-2xl font-semibold tabular-nums">{agents.length}</p><p className="text-xs text-muted-foreground">Registered agents</p></div></CardContent></Card>
        <Card><CardContent className="flex items-center gap-3 p-4"><Clock3 className="size-5 text-muted-foreground"/><div><p className="text-2xl font-semibold tabular-nums">{tasks.filter(t=>["queued","accepted","running","waiting_approval"].includes(t.status)).length}</p><p className="text-xs text-muted-foreground">Active tasks</p></div></CardContent></Card>
        <Card><CardContent className="flex items-center gap-3 p-4"><ShieldCheck className="size-5 text-muted-foreground"/><div><p className="text-2xl font-semibold tabular-nums">{pendingApprovals.length}</p><p className="text-xs text-muted-foreground">Pending approvals</p></div></CardContent></Card>
      </div>
      {platformError&&<p className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive" role="alert">{platformError}</p>}
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)]">
        <Card><CardHeader><CardTitle className="text-base">Agent registry</CardTitle></CardHeader><CardContent className="space-y-3">
          {agents.map(agent=><div key={agent.id} className="flex items-start gap-3 border-b pb-3 last:border-0 last:pb-0"><span className="mt-1"><Circle className={agent.enabled?"size-2.5 fill-current text-emerald-500":"size-2.5 text-muted-foreground"}/></span><div className="min-w-0"><p className="text-sm font-medium">{agent.name}</p><p className="text-xs leading-5 text-muted-foreground">{agent.responsibility}</p></div><span className="ml-auto text-xs text-muted-foreground">{agent.defaultAccess}</span></div>)}
          {agents.length===0&&<p className="text-sm text-muted-foreground">Agent registry unavailable.</p>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle className="text-base">Recent tasks</CardTitle></CardHeader><CardContent className="space-y-3">
          {tasks.slice(0,6).map(task=><div key={task.id} className="space-y-2 border-b pb-3 last:border-0"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{task.task_type}</p><p className="text-xs text-muted-foreground">{new Date(task.created_at).toLocaleString()}</p></div><span className="shrink-0 rounded-full border px-2 py-1 text-xs">{task.status.replaceAll("_"," ")}</span></div>{task.artifacts?.map(artifact=><a key={artifact.id} href={"/api/admin/platform?resource=artifact-download&id="+encodeURIComponent(artifact.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-primary underline-offset-4 hover:underline"><Download className="size-3.5" aria-hidden="true"/>{artifact.fileName}</a>)}</div>)}
          {tasks.length===0&&<p className="text-sm text-muted-foreground">No tasks have been submitted.</p>}
        </CardContent></Card>
      </section>
      <section className="overflow-hidden rounded-xl border bg-card" aria-label="Guardian conversation">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6"><div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Bot className="size-5" aria-hidden="true"/></span><div><p className="text-sm font-semibold">Guardian AI</p><p className="text-xs text-muted-foreground">Gemini · Render Workflows · delegated agents</p></div></div><span className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground">Admin-only</span></div>
        <div ref={scrollContainerRef} className="h-[min(58vh,620px)] min-h-[320px] space-y-5 overflow-y-auto px-4 py-5 sm:px-6" aria-live="polite" aria-relevant="additions">
          {messages.length===0?<div className="mx-auto flex min-h-[280px] max-w-xl flex-col items-center justify-center text-center"><span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-muted"><Sparkles className="size-6 text-muted-foreground" aria-hidden="true"/></span><h2 className="text-lg font-semibold">What should Guardian coordinate?</h2><p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">Requests become durable platform tasks. Guardian can delegate to Coding, Research, Media and Executor. Any consequential operation must wait for approval.</p><div className="mt-6 grid w-full gap-2 text-left sm:grid-cols-3">{starterPrompts.map(prompt=><button key={prompt} type="button" className="rounded-lg border px-3 py-3 text-sm leading-5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={()=>void sendMessage(undefined,prompt)} disabled={isSending}>{prompt}</button>)}</div></div>:messages.map((message,index)=><div key={message.role+"-"+index} className={message.role==="user"?"flex justify-end":"flex justify-start"}><div className={message.role==="user"?"flex max-w-[88%] items-start gap-3 sm:max-w-[80%]":"flex max-w-[94%] items-start gap-3 sm:max-w-[88%]"}>{message.role==="assistant"&&<span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Bot className="size-4" aria-hidden="true"/></span>}<div className={message.role==="user"?"rounded-2xl rounded-br-md bg-primary px-4 py-3 text-sm leading-6 text-primary-foreground":"min-w-0 whitespace-pre-wrap break-words pt-1 text-sm leading-7 text-card-foreground"}>{message.text}</div>{message.role==="user"&&<span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><UserRound className="size-4" aria-hidden="true"/></span>}</div></div>)}
          {isSending&&<div className="flex items-center gap-3 text-sm text-muted-foreground"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Bot className="size-4" aria-hidden="true"/></span><LoaderCircle className="size-4 animate-spin" aria-hidden="true"/>Guardian is planning and coordinating agents…</div>}
          {errorMessage&&<p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{errorMessage}</p>}
        </div>
        <form onSubmit={event=>void sendMessage(event)} className="border-t p-3 sm:p-4"><label className="sr-only" htmlFor="admin-assistant-prompt">Message Guardian</label><div className="rounded-xl border bg-background p-2 focus-within:ring-1 focus-within:ring-ring"><Textarea ref={textareaRef} id="admin-assistant-prompt" value={draft} onChange={event=>setDraft(event.target.value)} onKeyDown={handleKeyDown} placeholder="Ask Guardian to plan, research or coordinate work…" rows={3} maxLength={8000} disabled={isSending} className="min-h-[76px] resize-y border-0 bg-transparent shadow-none focus-visible:ring-0"/><div className="flex items-center justify-between gap-3 px-1 pt-2"><AssistantComposerTools attachments={composer.attachments} attachmentError={composer.attachmentError} voiceError={composer.voiceError} isListening={composer.isListening} disabled={isSending} fileInputRef={composer.fileInputRef} onFilesSelected={files=>void composer.addFiles(files)} onRemoveAttachment={composer.removeAttachment} onToggleVoice={composer.toggleVoiceInput}/><div className="flex items-center gap-3"><span className="hidden text-xs text-muted-foreground sm:inline">Ctrl/⌘ + Enter to send</span><Button type="submit" size="sm" disabled={isSending||(!draft.trim()&&composer.attachments.length===0)}>{isSending?<LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true"/>:<Send className="mr-2 size-4" aria-hidden="true"/>}Send</Button></div></div></div><p className="mt-2 text-center text-xs text-muted-foreground">Text files are included in your prompt. Task prompts and results are stored in the separate Admin AI operational database.</p></form>
      </section>
      <Card><CardHeader><CardTitle className="text-base">Approval queue</CardTitle></CardHeader><CardContent className="space-y-3">
        {reviewError&&<p className="text-sm text-destructive" role="alert">{reviewError}</p>}
        {pendingApprovals.map(item=><div key={item.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="text-sm font-medium">{item.action_type}</p><p className="mt-1 text-sm text-muted-foreground">{item.action_summary}</p><p className="mt-1 text-xs text-muted-foreground">Expires {new Date(item.expires_at).toLocaleString()} · another administrator must review</p></div><div className="flex gap-2"><Button size="sm" variant="outline" disabled={!!reviewingId} onClick={()=>void reviewApproval(item.id,"rejected")}>{reviewingId===item.id?<LoaderCircle className="size-4 animate-spin"/>:<X className="mr-1 size-3.5"/>}Reject</Button><Button size="sm" disabled={!!reviewingId} onClick={()=>void reviewApproval(item.id,"approved")}>{reviewingId===item.id?<LoaderCircle className="size-4 animate-spin"/>:<Check className="mr-1 size-3.5"/>}Approve</Button></div></div>)}
        {pendingApprovals.length===0&&<p className="text-sm text-muted-foreground">No pending approvals.</p>}
        {approvedApprovals.map(item=><div key={item.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="text-sm font-medium">{item.action_type}</p><p className="mt-1 text-sm text-muted-foreground">{item.action_summary}</p><p className="mt-1 text-xs text-muted-foreground">Approved · ready for controlled execution</p></div><Button size="sm" disabled={!!reviewingId} onClick={()=>void executeApproval(item.id)}>{reviewingId===item.id?<LoaderCircle className="size-4 animate-spin"/>:<Check className="mr-1 size-3.5"/>}Execute approved action</Button></div>)}
      </CardContent></Card>
    </div>
  );
}
