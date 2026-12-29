import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Activity, ArrowRight, Bell, Blocks, ChevronDown, ChevronRight, CircleHelp, Code2, FileCode2, LayoutDashboard, LogOut, Menu, Plus, Settings, ShieldCheck, Sparkles, X } from "lucide-react";

type User = { id?: string; email?: string; name?: string; image?: string };
type Session = { user?: User } | null;
type Toast = { id: number; message: string };

async function developerApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({})) as { error?: string; code?: string };
  if (!response.ok) {
    const message = data.error || `Request failed (${response.status}).`;
    throw new Error(data.code ? `${message} [${data.code}]` : message);
  }
  return data as T;
}

function usePath() {
  // The outer URL is owned by TanStack Router. These are local module views,
  // not independent browser routes.
  const [path, setPath] = useState("/dashboard");
  const go = useCallback((to: string) => {
    setPath(to);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);
  return { path, go };
}

function Brand({ onClick }: { onClick: () => void }) {
  return <button className="brand" onClick={onClick} aria-label="Go to Building Blocks home">
    <span className="brand-mark"><Blocks size={19} strokeWidth={2.2} /></span>
    <span className="brand-name">building<span>blocks</span></span>
  </button>;
}

function Toasts({ items, remove }: { items: Toast[]; remove: (id: number) => void }) {
  return <div className="toast-stack" aria-live="polite">{items.map(t =>
    <div className="toast" key={t.id}><span className="toast-dot" />{t.message}
      <button onClick={() => remove(t.id)} aria-label="Dismiss"><X size={14}/></button>
    </div>)}</div>;
}

export default function BuildingBlocksApp() {
  const { path, go } = usePath();
  const privateRoutes = ["/dashboard", "/repositories", "/agents", "/integrations", "/activity", "/settings", "/tasks"];
  const isPrivate = privateRoutes.includes(path);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [session, setSession] = useState<Session>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  const notify = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setToasts(items => [...items, { id, message }]);
    window.setTimeout(() => setToasts(items => items.filter(t => t.id !== id)), 3600);
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    setSessionChecked(false);
    try {
      const response = await fetch("/api/building-blocks/session", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const verification = await response.json().catch(() => ({})) as {
        authenticated?: boolean;
        isModerator?: boolean;
        user?: { id?: string; email?: string; displayName?: string };
        error?: string;
      };
      if (response.status === 401 || response.status === 403) {
        setSession(null);
                return false;
      }
      if (!response.ok) {
        throw new Error(verification.error ?? `Session verification failed (${response.status}).`);
      }
      if (
        verification.authenticated !== true ||
        verification.isModerator !== true ||
        !verification.user?.id
      ) {
        setSession(null);
        return false;
      }
      setSession({ user: {
        id: verification.user.id,
        email: verification.user.email ?? "",
        name: verification.user.displayName ?? verification.user.email ?? "Team member",
      } });
      return true;
    } catch (error) {
      setSession(null);
      throw error;
    } finally {
      setSessionChecked(true);
    }
  }, []);

  // Verify once on app entry/reload. Route changes must not start competing auth checks.
  useEffect(() => { void refreshSession().catch(() => undefined); }, [refreshSession]);

  // A previously authenticated member should never be left on the public landing or sign-in page.
  useEffect(() => {
    if (session?.user && (path === "/" || path === "" || path === "/auth")) go("/dashboard");
  }, [session, path, go]);

  // Redirect unauthenticated visitors away from protected routes after the first
  // session check. Do this in an effect, never while rendering the component.
  useEffect(() => {
    if (sessionChecked && isPrivate && !session?.user) {
      window.location.assign("/auth");
    }
  }, [sessionChecked, isPrivate, session]);

  const signOut = async () => {
    try {
      await fetch("/api/auth/sign-out", { method: "POST", credentials: "same-origin" });
    } finally {
      setSession(null);
      window.location.assign("/");
    }
  };

  if (isPrivate && !sessionChecked) return <BootScreen />;
  if (isPrivate && !session?.user) return <BootScreen />;
  if (!privateRoutes.includes(path)) return <><main className="simple-page"><PageHeading eyebrow="NOT FOUND" title="Page not found" description="The requested Building Blocks route does not exist."/><button className="primary-button" onClick={() => go(session?.user ? "/dashboard" : "/")}>Return to Building Blocks <ArrowRight size={16}/></button></main><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;

  const user = session?.user ?? {};
  return <>
    <AppShell path={path} go={go} user={user} signOut={signOut} mobileMenu={mobileMenu} setMobileMenu={setMobileMenu} notify={notify}>
      {path === "/dashboard" && <Dashboard user={user} go={go} notify={notify}/>}
      {path === "/repositories" && <RepositoriesPage notify={notify}/>}
      {path === "/agents" && <ComingSoonPage module="AI Agents" eyebrow="ENGINEERING AUTOMATION" description="Plan future agent-assisted engineering workflows against approved Karacter Hub repositories." dependencies={["Configured model provider and model","Approved execution workflow"]}/>}
      {path === "/integrations" && <ComingSoonPage module="Integrations" eyebrow="PLATFORM CONNECTIONS" description="Manage centrally owned GitHub, database, model and MCP connections with scoped permissions and an auditable tool gateway." dependencies={["Platform integration registry","Credential vault and provider authorization"]}/>}
      {path === "/activity" && <ActivityPage/>}
      {path === "/tasks" && <TasksPage notify={notify}/>}
      {path === "/settings" && <SettingsPage user={user} notify={notify}/>}
      {!privateRoutes.includes(path) && <Dashboard user={user} go={go} notify={notify}/>}
    </AppShell>
    <Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/>
  </>;
}

function BootScreen() {
  return <div className="boot-screen"><span className="brand-mark"><Blocks size={20}/></span><div className="loader"/><p>Opening your room…</p></div>;
}

function AppShell({children,path,go,user,signOut,mobileMenu,setMobileMenu,notify}:{
 children:ReactNode;path:string;go:(p:string)=>void;user:User;signOut:()=>Promise<void>;mobileMenu:boolean;setMobileMenu:(v:boolean)=>void;notify:(m:string)=>void;
}) {
 const nav=[{to:"/dashboard",label:"Overview",icon:LayoutDashboard},{to:"/repositories",label:"Repositories",icon:Code2},{to:"/agents",label:"AI Agents",icon:Blocks},{to:"/tasks",label:"Tasks",icon:FileCode2},{to:"/activity",label:"Activity",icon:Activity}];
 return <div className="app-shell">
  <aside className={`sidebar ${mobileMenu?"sidebar--open":""}`}>
   <div className="sidebar-brand"><Brand onClick={()=>go("/dashboard")}/><button className="sidebar-close" onClick={()=>setMobileMenu(false)} aria-label="Close menu"><X size={18}/></button></div>
   <div className="workspace-switch"><span className="workspace-avatar"><Blocks size={16}/></span><span><b>Karacter Hub</b><small>Engineering control plane</small></span><ChevronDown size={15}/></div>
   <div className="nav-label">INFRASTRUCTURE</div>
   <nav className="side-nav">{nav.map(item=><button key={item.to} className={`nav-item ${path===item.to?"active":""}`} onClick={()=>{go(item.to);setMobileMenu(false)}}><item.icon size={17}/><span>{item.label}</span></button>)}</nav>
   <div className="nav-label">PLATFORM</div><nav className="side-nav"><button className={`nav-item ${path==="/integrations"?"active":""}`} onClick={()=>{go("/integrations");setMobileMenu(false)}}><Blocks size={17}/><span>Integrations</span><span className="nav-soon">SOON</span></button></nav><div className="nav-label nav-label--bottom">PREFERENCES</div>
   <nav className="side-nav"><button className={`nav-item ${path==="/settings"?"active":""}`} onClick={()=>{go("/settings");setMobileMenu(false)}}><Settings size={17}/><span>Settings</span></button><button className="nav-item" onClick={()=>notify("Help and support are coming soon.")}><CircleHelp size={17}/><span>Help & support</span></button></nav>
   <div className="sidebar-bottom"><div className="user-card"><div className="user-avatar">{(user.name||user.email||"D").slice(0,1).toUpperCase()}</div><span className="user-details"><b>{user.name||"Developer"}</b><small>{user.email||"Member account"}</small></span><button className="more-button" onClick={()=>void signOut()} aria-label="Sign out"><LogOut size={16}/></button></div><div className="sidebar-version">KARACTER HUB <span>·</span> INTERNAL</div></div>
  </aside>
  {mobileMenu&&<button className="mobile-scrim" onClick={()=>setMobileMenu(false)} aria-label="Close navigation"/>}
  <div className="main-column">
   <header className="topbar"><button className="mobile-menu-button" onClick={()=>setMobileMenu(true)} aria-label="Open navigation"><Menu size={20}/></button><div className="breadcrumbs"><span>Building Blocks</span><ChevronRight size={14}/><b>{nav.find(n=>n.to===path)?.label||(path==="/integrations"?"Integrations":path==="/workspace"?"Repositories":"Settings")}</b></div><div className="topbar-actions"><span className="environment-pill"><i/> PRIVATE ENVIRONMENT</span><button className="icon-button" onClick={()=>notify("No new notifications.")} aria-label="Notifications"><Bell size={17}/></button><div className="topbar-avatar">{(user.name||user.email||"D").slice(0,1).toUpperCase()}</div></div></header>
   <main className="page-content">{children}</main>
  </div>
 </div>;
}

function PageHeading({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:ReactNode}) {
 return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

type ActivityEvent = {
  id: string;
  event_type: string;
  resource_type?: string | null;
  resource_id?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
  repository_name?: string | null;
  actor_email?: string | null;
};

function activityLabel(eventType: string) {
  const labels: Record<string, string> = {
    "task.created": "Created an engineering task",
    "agent.file.updated": "Agent updated a repository file",
    "agent.command.completed": "Agent ran a command",
    "agent.validation.completed": "Agent completed validation",
    "task.status_changed": "Updated an engineering task",
  };
  return labels[eventType] || eventType.replace(/[._]/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

function Dashboard({user,go,notify}:{user:User;go:(p:string)=>void;notify:(m:string)=>void}) {
 const [recentEvents,setRecentEvents]=useState<ActivityEvent[]>([]);
 const [recentLoading,setRecentLoading]=useState(true);
 const [overview,setOverview]=useState({repositories:"—",tasks:"—"});
 useEffect(()=>{
  let active=true;
  (async()=>{
   const requests=await Promise.allSettled([
    developerApi<{events:ActivityEvent[]}>("/api/building-blocks/activity"),
    developerApi<{repositories:unknown[]}>("/api/building-blocks/repositories"),
    developerApi<{tasks:unknown[]}>("/api/building-blocks/tasks"),
   ]);
   if(active){
    const [activity,repositories,tasks]=requests;
    if(activity.status==="fulfilled")setRecentEvents((activity.value.events??[]).slice(0,5));
    setOverview({
     repositories:repositories.status==="fulfilled"?String(repositories.value.repositories?.length??0):"—",
     tasks:tasks.status==="fulfilled"?String(tasks.value.tasks?.length??0):"—",
    });
    setRecentLoading(false);
   }
  })();
  return ()=>{active=false;};
 },[]);
 const firstName=(user.name||user.email?.split("@")[0]||"developer").split(/[ ._-]/)[0];
 return <div className="dashboard-page">
  <PageHeading eyebrow="KARACTER HUB INFRASTRUCTURE" title={`Good to see you, ${firstName}.`} description="Shared repositories, engineering tasks and operational history." action={<button className="outline-button" onClick={()=>notify("Your engineering workspace is ready.")}>Quick guide <ArrowRight size={14}/></button>}/>
  <section className="welcome-panel"><div className="welcome-content"><div className="welcome-tag"><Sparkles size={14}/> SHARED ENGINEERING CONTROL PLANE</div><h2>Make room for<br/><em>what's next.</em></h2><p>Browse Karacter Hub repositories, review their development state, and coordinate engineering tasks.</p><button className="primary-button" onClick={()=>go("/repositories")}>Browse repositories <ArrowRight size={16}/></button></div><div className="welcome-art" aria-hidden="true"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-cube cube-back"/><div className="art-cube cube-front"><Blocks size={48}/></div><span className="art-spark spark-a">✳</span><span className="art-spark spark-b">✦</span><span className="art-label">IDEAS IN MOTION</span></div></section>
  <div className="section-heading"><div><div className="eyebrow">AT A GLANCE</div><h2>Infrastructure overview</h2></div><span className="muted-meta">SHARED TEAM VIEW</span></div>
  <div className="stats-grid"><StatCard icon={<Code2/>} label="Repositories" value={overview.repositories} detail="Registered platform repositories" tone="violet"/><StatCard icon={<Activity/>} label="Engineering tasks" value={overview.tasks} detail="Shared team task queue" tone="mint"/></div>
  <div className="dashboard-lower"><section className="panel"><div className="panel-heading"><div><h3>Recent activity</h3><p>Latest actions across the Karacter Hub team.</p></div><button className="subtle-link" onClick={()=>go("/activity")}>View all <ArrowRight size={14}/></button></div>{recentLoading?<div className="empty-activity"><span className="empty-icon"><Activity size={19}/></span><div><b>Loading activity…</b><p>Your latest workspace events are being fetched.</p></div></div>:recentEvents.length===0?<div className="empty-activity"><span className="empty-icon"><Activity size={19}/></span><div><b>A clean slate.</b><p>When you start building, your activity will appear here.</p></div></div>:<div className="dashboard-activity-list">{recentEvents.map(event=><div className="dashboard-activity-row" key={event.id}><span className="dashboard-activity-dot"/><div><b>{activityLabel(event.event_type)}</b><small>{event.repository_name||event.actor_email||"Karacter Hub infrastructure"}</small></div><time>{new Date(event.created_at).toLocaleDateString()}</time></div>)}</div>}</section><section className="panel shortcuts-panel"><div className="panel-heading"><div><h3>Quick actions</h3><p>Pick up where curiosity takes you.</p></div></div><Shortcut icon={<Code2/>} title="Repositories" description="Browse the platform codebases" onClick={()=>go("/repositories")}/><Shortcut icon={<Sparkles/>} title="AI Agents" description="Agent runs and review workflows" onClick={()=>go("/agents")}/><Shortcut icon={<Plus/>} title="Engineering tasks" description="View and create shared work items" onClick={()=>go("/tasks")}/><Shortcut icon={<Settings/>} title="Preferences" description="Manage your account" onClick={()=>go("/settings")}/></section></div>
 </div>;
}

function StatCard({icon,label,value,detail,tone}:{icon:ReactNode;label:string;value:string;detail:string;tone:string}) {
 return <div className="stat-card"><span className={`stat-icon ${tone}`}>{icon}</span><span className="stat-label">{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function Shortcut({icon,title,description,onClick}:{icon:ReactNode;title:string;description:string;onClick:()=>void}) {
 return <button className="shortcut-row" onClick={onClick}><span className="shortcut-icon">{icon}</span><span><b>{title}</b><small>{description}</small></span><ArrowRight size={16}/></button>;
}

type SharedTask={id:string;title:string;description:string|null;status:string;priority:string;repository:string|null;repository_id:string|null;requested_by_email:string|null;created_at:string;updated_at:string;completed_at:string|null};
type SharedRepository={id:string;owner:string;name:string;full_name:string;default_branch:string;visibility:string;description:string|null;updated_at:string};
function TasksPage({notify}:{notify:(m:string)=>void}){
 const [tasks,setTasks]=useState<SharedTask[]>([]);
 const [title,setTitle]=useState("");
 const [description,setDescription]=useState("");
 const [priority,setPriority]=useState("normal");
 const [repositoryId,setRepositoryId]=useState("");
 const [repositories,setRepositories]=useState<SharedRepository[]>([]);
 const [updatingTaskId,setUpdatingTaskId]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);try{const data=await developerApi<{tasks:SharedTask[]}>("/api/building-blocks/tasks");setTasks(data.tasks??[]);setError("");}catch(e){setError(e instanceof Error?e.message:"Unable to load shared tasks.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{let active=true;developerApi<{repositories:SharedRepository[]}>("/api/building-blocks/repositories").then(data=>{if(active)setRepositories(data.repositories??[]);}).catch(()=>{if(active)setRepositories([]);});return()=>{active=false;};},[]);
 async function createTask(event:FormEvent){event.preventDefault();if(!title.trim()||busy)return;setBusy(true);try{await developerApi("/api/building-blocks/tasks",{method:"POST",body:JSON.stringify({title,description,priority,repositoryId:repositoryId||null})});setTitle("");setDescription("");setPriority("normal");setRepositoryId("");await load();notify("Shared engineering task created.");}catch(e){notify(e instanceof Error?e.message:"Task creation failed.");}finally{setBusy(false);}}
 async function updateTaskStatus(taskId:string,status:string){if(updatingTaskId)return;setUpdatingTaskId(taskId);try{const result=await developerApi<{task:SharedTask}>("/api/building-blocks/tasks",{method:"PATCH",body:JSON.stringify({taskId,status})});setTasks(current=>current.map(task=>task.id===taskId?{...task,status:result.task.status,updated_at:result.task.updated_at,completed_at:result.task.completed_at}:task));notify("Task status updated.");}catch(e){notify(e instanceof Error?e.message:"Task status could not be updated.");}finally{setUpdatingTaskId(null);}}
 return <div className="simple-page"><PageHeading eyebrow="SHARED ENGINEERING QUEUE" title="Tasks" description="One task queue for all Karacter Hub team members and agent runs."/><section className="panel settings-panel"><div className="panel-heading"><div><h3>Create a task</h3><p>Record an audit, fix, investigation or improvement.</p></div></div><form className="auth-form" onSubmit={createTask}><label htmlFor="task-title">Task title</label><input id="task-title" value={title} onChange={e=>setTitle(e.target.value)} maxLength={240} required placeholder="e.g. Audit authentication flow"/><label htmlFor="task-description">Details</label><textarea id="task-description" value={description} onChange={e=>setDescription(e.target.value)} rows={3} placeholder="Scope, expected outcome and constraints"/><label htmlFor="task-priority">Priority</label><select id="task-priority" value={priority} onChange={e=>setPriority(e.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select><label htmlFor="task-repository">Repository (optional)</label><select id="task-repository" value={repositoryId} onChange={e=>setRepositoryId(e.target.value)}><option value="">No repository selected</option>{repositories.map(repository=><option key={repository.id} value={repository.id}>{repository.full_name}</option>)}</select><button className="primary-button" type="submit" disabled={busy||!title.trim()}>{busy?"Creating…":"Add shared task"} <ArrowRight size={15}/></button></form></section><section className="panel activity-feed-panel"><div className="panel-heading"><div><h3>Team task queue</h3><p>Visible to every authorized team member.</p></div><button className="subtle-link" onClick={()=>void load()}>Refresh <ArrowRight size={14}/></button></div>{loading?<div className="activity-state">Loading shared tasks…</div>:error?<div className="activity-state activity-error">{error}</div>:tasks.length===0?<div className="empty-page-panel"><h3>No tasks recorded.</h3><p>Create the first engineering task above.</p></div>:<div className="activity-feed">{tasks.map(task=><div className="activity-feed-row" key={task.id}><span className="activity-feed-icon"><FileCode2 size={16}/></span><div className="activity-feed-copy"><b>{task.title}</b><small>{[task.repository,task.requested_by_email,task.description].filter(Boolean).join(" · ")}</small></div><select className="task-status-select" aria-label={`Update status for ${task.title}`} value={task.status} disabled={updatingTaskId===task.id||updatingTaskId!==null} onChange={event=>void updateTaskStatus(task.id,event.target.value)}><option value="queued">Queued</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></div>)}</div>}</section></div>;
}

function RepositoriesPage({notify}:{notify:(message:string)=>void}) {
 const [repositories,setRepositories]=useState<SharedRepository[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [warning,setWarning]=useState("");
 const [source,setSource]=useState("supabase");
 const load=useCallback(async()=>{
  setLoading(true);
  try{
   const data=await developerApi<{repositories:SharedRepository[];source:string;warning?:string}>("/api/building-blocks/repositories",{method:"POST"});
   setRepositories(data.repositories??[]);
   setSource(data.source??"supabase");
   setWarning(data.warning??"");
   setError("");
  }catch(reason){
   setError(reason instanceof Error?reason.message:"Unable to load GitHub repositories.");
  }finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();},[load]);
 return <div className="simple-page">
  <PageHeading eyebrow="SOURCE CONTROL" title="Repositories" description="Repositories installed for the Karacter-web GitHub App are synchronized into the shared engineering registry." action={<button className="outline-button" onClick={()=>void load()}>Refresh <ArrowRight size={14}/></button>}/>
  <div className="repository-sync-meta"><span className={source==="github-app-installation"?"sync-indicator sync-indicator--live":"sync-indicator"}/><span>{source==="github-app-installation"?"Synced from GitHub App installation":"Showing Supabase repository cache"}</span></div>
  {warning&&<div className="activity-state activity-error" role="status">{warning}</div>}
  {loading?<div className="panel activity-state">Loading connected repositories…</div>:
   error?<div className="panel activity-state activity-error">{error}</div>:
   repositories.length===0?<div className="panel empty-page-panel"><span className="empty-icon"><Code2 size={20}/></span><h3>No repositories available.</h3><p>Install the platform GitHub App on a Karacter-web repository, then refresh this page.</p></div>:
   <div className="repository-grid">{repositories.map(repository=><article className="panel repository-card" key={repository.id}>
    <div className="repository-card__top"><span className="repository-card__icon"><Code2 size={18}/></span><span className="repository-visibility">{repository.visibility}</span></div>
    <h3>{repository.full_name}</h3>
    <p>{repository.description||"No repository description provided."}</p>
    <div className="repository-card__meta"><span>Default branch</span><b>{repository.default_branch}</b></div>
    <a href={`https://github.com/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`} target="_blank" rel="noreferrer">Open on GitHub <ArrowRight size={14}/></a>
   </article>)}</div>}
 </div>;
}

function ActivityPage() {
 const [events,setEvents]=useState<ActivityEvent[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");

 useEffect(()=>{
  let active=true;
  developerApi<{events:ActivityEvent[]}>("/api/building-blocks/activity")
   .then(data=>{if(active){setEvents(data.events??[]);setError("");}})
   .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Unable to load activity.");})
   .finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;};
 },[]);

 return <div className="simple-page">
  <PageHeading eyebrow="TEAM-WIDE AUDIT TRAIL" title="Activity" description="A team-wide audit trail of repository, task and agent activity."/>
  <div className="panel activity-feed-panel">
   {loading?<div className="activity-state">Loading your activity…</div>:
    error?<div className="activity-state activity-error">{error}</div>:
    events.length===0?<div className="empty-page-panel"><span className="empty-icon"><Activity size={20}/></span><h3>Nothing to show yet.</h3><p>Repository synchronization, engineering tasks and operational activity will appear here.</p></div>:
    <div className="activity-feed">{events.map(event=><div className="activity-feed-row" key={event.id}>
      <span className="activity-feed-icon"><Activity size={16}/></span>
      <div className="activity-feed-copy"><b>{activityLabel(event.event_type)}</b><small>{[event.repository_name,event.actor_email].filter(Boolean).join(" · ")||"Karacter Hub infrastructure"}</small></div>
      <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
     </div>)}</div>}
  </div>
 </div>;
}
function ComingSoonPage({module,eyebrow,description,dependencies}:{module:string;eyebrow:string;description:string;dependencies:string[]}) {
 return <div className="simple-page">
  <PageHeading eyebrow={eyebrow} title={module} description={description}/>
  <section className="coming-soon-panel">
   <div className="coming-soon-icon"><Blocks size={24}/></div>
   <span className="coming-soon-label">MODULE IN DEVELOPMENT</span>
   <h2>{module} is coming soon.</h2>
   <p>This section is reserved in the shared Karacter Hub control plane. It will become active when its backend integration and security checks are complete.</p>
   <div className="coming-soon-dependencies"><b>Implementation dependencies</b>{dependencies.map(item=><div key={item}><span className="coming-soon-dot"/>{item}</div>)}</div>
  </section>
 </div>;
}
function SettingsPage({user,notify}:{user:User;notify:(m:string)=>void}) {
 return <div className="simple-page"><PageHeading eyebrow="YOUR ACCOUNT" title="Settings" description="Centrally managed Karacter Hub integrations and runtime configuration."/><div className="settings-grid"><section className="panel settings-panel"><div className="panel-heading"><div><h3>Account</h3><p>Your account is used for sign-in and audit attribution.</p></div><ShieldCheck size={18}/></div><div className="account-row"><div className="user-avatar large">{(user.name||user.email||"D").slice(0,1).toUpperCase()}</div><div><b>{user.name||"Developer"}</b><small>{user.email}</small></div></div><div className="settings-divider"/><div className="settings-line"><span>Authentication</span><b>Supabase Auth</b></div><div className="settings-line"><span>Sign-in</span><b>Email OTP + approved GitHub OAuth</b></div><div className="settings-line"><span>Registration</span><b>Existing verified accounts only</b></div></section><section className="panel settings-panel"><div className="panel-heading"><div><h3>Environment</h3><p>Shared platform-level connections.</p></div></div><div className="settings-line"><span>Database</span><b>Supabase · platform schema</b></div><div className="settings-line"><span>Source control</span><b className="pending-text">GitHub App · Setup pending</b></div><button className="outline-button settings-action" onClick={()=>notify("Integration settings will be enabled after the service connections are configured.")}>Manage connections <ArrowRight size={15}/></button></section></div></div>;
}
