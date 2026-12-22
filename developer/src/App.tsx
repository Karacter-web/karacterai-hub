import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, ArrowRight, Bell, Blocks, ChevronDown, ChevronRight, CircleHelp,
  Code2, FileCode2, FilePlus2, Folder, FolderOpen, Github, HardDrive, LayoutDashboard,
  LogOut, Menu, Monitor, PanelLeftClose, Play, Plus, Settings, ShieldCheck, Sparkles,
  Terminal, X,
} from "lucide-react";
import { isNeonAuthConfigured, neonAuth, readNeonAccessToken, readNeonSession } from "./lib/neon-auth";

type User = { id?: string; email?: string; name?: string; image?: string };
type Session = { user?: User } | null;
type Toast = { id: number; message: string };

async function developerApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await readNeonAccessToken();
  if (!token) throw new Error("Your Neon sign-in session has expired. Sign in again.");

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({})) as {
    error?: string;
    code?: string;
  };

  if (!response.ok) {
    const message = data.error || `Request failed (${response.status}).`;
    throw new Error(data.code ? `${message} [${data.code}]` : message);
  }
  return data as T;
}

function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((to: string) => {
    window.history.pushState({}, "", to);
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

export default function App() {
  const { path, go } = usePath();
  const privateRoutes = ["/dashboard", "/repositories", "/workspace", "/sandboxes", "/agents", "/integrations", "/activity", "/settings", "/tasks", "/sessions"];
  const isPrivate = privateRoutes.includes(path);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [session, setSession] = useState<Session>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);

  const notify = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setToasts(items => [...items, { id, message }]);
    window.setTimeout(() => setToasts(items => items.filter(t => t.id !== id)), 3600);
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    setSessionChecked(false);
    setSessionError("");
    if (!isNeonAuthConfigured) { setSession(null); setSessionChecked(true); return false; }
    try {
      const authState = await readNeonSession();
      const authUser = authState?.user as User | undefined;
      if (!authUser) { setSession(null); return false; }

      const token = await readNeonAccessToken();
      if (!token) { setSession(null); return false; }

      const response = await fetch("/api/dev/session", {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const verification = await response.json().catch(() => ({})) as {
        authenticated?: boolean;
        user?: { id?: string };
        error?: string;
      };
      if (!response.ok) {
        setSession(null);
        if (response.status >= 500) {
          throw new Error(verification.error ?? `Session verification failed (${response.status}).`);
        }
        return false;
      }
      if (
        verification.authenticated !== true ||
        !verification.user?.id ||
        (authUser.id && verification.user.id !== authUser.id)
      ) {
        setSession(null);
        return false;
      }

      setSession({ user: { ...authUser, id: verification.user.id } });
      return true;
    } catch (error) {
      setSession(null);
      setSessionError(error instanceof Error ? error.message : "The sign-in session could not be verified.");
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
    if (sessionChecked && isPrivate && !session?.user) go("/auth");
  }, [sessionChecked, isPrivate, session, go]);

  const signOut = async () => {
    try { await neonAuth?.signOut(); }
    finally { setSession(null); go("/"); notify("You have been signed out."); }
  };

  if ((isPrivate || path === "/auth") && !sessionChecked) return <BootScreen />;
  if (session?.user && (path === "/" || path === "" || path === "/auth")) return <BootScreen />;
  if (path === "/auth") return <><AuthPage go={go} onAuthenticated={refreshSession} sessionError={sessionError}/><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;
  if (isPrivate && !isNeonAuthConfigured) return <><SetupRequired go={go}/><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;
  if (isPrivate && !session?.user) return <BootScreen />;
  if (path === "/" || path === "") return <><Landing go={go}/><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;
  if (!privateRoutes.includes(path)) return <><main className="simple-page"><PageHeading eyebrow="NOT FOUND" title="Page not found" description="The requested Building Blocks route does not exist."/><button className="primary-button" onClick={() => go(session?.user ? "/dashboard" : "/")}>Return to Building Blocks <ArrowRight size={16}/></button></main><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;

  const user = session?.user ?? {};
  return <>
    <AppShell path={path} go={go} user={user} signOut={signOut} mobileMenu={mobileMenu} setMobileMenu={setMobileMenu} notify={notify}>
      {path === "/dashboard" && <Dashboard user={user} go={go} notify={notify}/>}
      {(path === "/repositories" || path === "/workspace") && <ComingSoonPage module="Repositories" eyebrow="SOURCE CONTROL" description="Browse the Karacter-web repositories, inspect branches and commits, and launch an audited agent session against a selected codebase." dependencies={["Platform GitHub App installation","Repository inventory synchronization"]}/>}
      {path === "/sandboxes" && <ComingSoonPage module="Sandboxes" eyebrow="ISOLATED EXECUTION" description="Create and inspect shared E2B development environments, terminal sessions and live previews." dependencies={["Published E2B template","Shared repository clone pipeline"]}/>}
      {path === "/agents" && <ComingSoonPage module="AI Agents" eyebrow="ENGINEERING AUTOMATION" description="Run coding agents against approved Karacter Hub repositories, review proposed changes and track execution history." dependencies={["Configured model provider and model","Repository and sandbox execution pipeline"]}/>}
      {path === "/integrations" && <ComingSoonPage module="Integrations" eyebrow="PLATFORM CONNECTIONS" description="Manage centrally owned GitHub, database, model and MCP connections with scoped permissions and an auditable tool gateway." dependencies={["Platform integration registry","Credential vault and provider authorization"]}/>}
      {path === "/activity" && <ActivityPage/>}
      {path === "/tasks" && <TasksPage notify={notify}/>}
      {path === "/sessions" && <SessionsPage/>}
      {path === "/settings" && <SettingsPage user={user} notify={notify}/>}
      {!privateRoutes.includes(path) && <Dashboard user={user} go={go} notify={notify}/>}
    </AppShell>
    <Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/>
  </>;
}

function BootScreen() {
  return <div className="boot-screen"><span className="brand-mark"><Blocks size={20}/></span><div className="loader"/><p>Opening your room…</p></div>;
}

function Landing({ go }: { go: (p:string)=>void }) {
  return <main className="landing">
    <header className="landing-top"><Brand onClick={() => go("/")}/></header>
    <section className="landing-center">
      <div className="eyebrow"><span className="live-dot"/> A LITTLE SPACE TO MAKE THINGS</div>
      <h1>Building <em>Blocks.</em></h1>
      <p className="landing-subtitle">A private control room for Karacter Hub infrastructure.</p>
      <p className="landing-copy">One shared place to inspect repositories, coordinate engineering work and oversee development.</p>
      <a className="primary-button landing-start" href="/auth">Team sign in <ArrowRight size={17}/></a>
      <div className="landing-footnote"><span><ShieldCheck size={14}/> Private by design</span><span><i/> Made for curious minds</span></div>
    </section>
    <footer className="landing-footer"><span>© {new Date().getFullYear()} Building Blocks</span><span>Take your time. Make something.</span></footer>
  </main>;
}

function AuthPage({ go, onAuthenticated, sessionError }: { go:(p:string)=>void; onAuthenticated:()=>Promise<boolean>; sessionError?: string }) {
  const [email,setEmail]=useState("");
  const [otp,setOtp]=useState("");
  const [otpSent,setOtpSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("oauth_error") || params.get("error");
    return oauthError
      ? "GitHub sign-in could not be completed. Check the configured OAuth provider and trusted domain, then try again."
      : "";
  });
  const [notice,setNotice]=useState("");

  async function signInWithGitHub() {
    setError("");
    setNotice("");
    if (!neonAuth) { setError("Neon Auth is not configured. Check VITE_NEON_AUTH_URL."); return; }
    setBusy(true);
    try {
      const origin = window.location.origin;
      const result = await neonAuth.signIn.social({
        provider: "github",
        callbackURL: `${origin}/dashboard`,
        errorCallbackURL: `${origin}/auth?oauth_error=1`,
      });
      if (result?.error) throw new Error(result.error.message ?? "GitHub sign-in could not be started.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "GitHub sign-in failed. Try again.");
      setBusy(false);
    }
  }

  async function sendOtp(event:FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    if (!neonAuth) { setError("Neon Auth is not configured. Check VITE_NEON_AUTH_URL."); return; }
    const normalizedEmail=email.trim().toLowerCase();
    if (!normalizedEmail) { setError("Enter your provisioned team email address."); return; }
    setBusy(true);
    try {
      // The API checks the Neon team directory before requesting an OTP.
      const preflight=await fetch("/api/dev/auth/otp",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email:normalizedEmail})
      });
      const payload=await preflight.json().catch(()=>({}));
      if(!preflight.ok) throw new Error(payload.error??"The sign-in code could not be requested.");
      setEmail(normalizedEmail);setOtpSent(true);
      setNotice(payload.message??"If this is a provisioned team email, a sign-in code has been sent.");
    } catch(e) { setError(e instanceof Error?e.message:"Could not send the sign-in code."); }
    finally { setBusy(false); }
  }

  async function verifyOtp(event:FormEvent) {
    event.preventDefault();setError("");setNotice("");
    if(!neonAuth){setError("Neon Auth is not configured.");return;}
    const code=otp.replace(/\s/g,"");
    if(!/^\d{6}$/.test(code)){setError("Enter the six-digit code from your email.");return;}
    setBusy(true);
    try {
      const result=await neonAuth.signIn.emailOtp({email:email.trim().toLowerCase(),otp:code});
      if(result?.error) throw new Error(result.error.message??"The sign-in code could not be accepted.");
      const authorized=await onAuthenticated();
      if(!authorized) throw new Error("This identity is not an authorized Karacter Hub team account.");
      go("/dashboard");
    } catch(e){setError(e instanceof Error?e.message:"Sign-in failed. Request a new code and try again.");}
    finally{setBusy(false);}
  }


  return <main className="auth-page">
    <header className="auth-top"><Brand onClick={()=>go("/")}/><button className="text-button" onClick={()=>go("/")}>Back to room <ArrowRight size={15}/></button></header>
    <section className="auth-card">
      <div className="auth-emblem"><Blocks size={22}/></div>
      <div className="eyebrow">PRIVATE TEAM ACCESS</div><h1>Welcome back.</h1>
      <p className="auth-description">Sign in to the shared Karacter Hub engineering control plane using the approved GitHub identity or your registered team email.</p>
      {sessionError && <div className="form-error" role="alert">{sessionError}</div>}
      <button className="oauth-button" type="button" onClick={() => void signInWithGitHub()} disabled={busy || !isNeonAuthConfigured}>
        <Github size={16}/> Continue with GitHub
      </button>
      <div className="separator"><span>OR EMAIL VERIFICATION</span></div>
      {!otpSent ? <form onSubmit={sendOtp} className="auth-form">
        <label htmlFor="email">Registered team email</label>
        <input id="email" type="email" autoComplete="email" placeholder="Enter your registered email" value={email} onChange={e=>setEmail(e.target.value)} required/>
        {notice&&<div className="form-success" role="status">{notice}</div>}
        {error&&<div className="form-error" role="alert">{error}</div>}
        <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy?"Sending code…":"Send sign-in code"} <ArrowRight size={16}/></button>
      </form> : <form onSubmit={verifyOtp} className="auth-form otp-form">
        <p className="otp-help">Enter the six-digit code sent to <b>{email}</b>.</p>
        <label htmlFor="verification-code">One-time sign-in code</label>
        <input id="verification-code" className="otp-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} required/>
        {notice&&<div className="form-success" role="status">{notice}</div>}
        {error&&<div className="form-error" role="alert">{error}</div>}
        <button className="primary-button auth-submit" type="submit" disabled={busy||otp.length!==6}>{busy?"Verifying…":"Verify and sign in"} <ArrowRight size={16}/></button>
        <div className="otp-actions">
          <button className="text-button" type="button" onClick={()=>void sendOtp(new Event("submit") as unknown as FormEvent)} disabled={busy}>Resend code</button>
          <button className="text-button" type="button" onClick={()=>{setOtpSent(false);setOtp("");setError("");setNotice("");}} disabled={busy}>Change email</button>
        </div>
      </form>}
      <p className="auth-footnote"><ShieldCheck size={14}/> Access is limited to provisioned, verified Karacter Hub team accounts.</p>
      {!isNeonAuthConfigured&&<div className="setup-note"><span className="status-pulse amber"/> Neon Auth is not configured. Check the public auth URL.</div>}
    </section>
    <footer className="auth-footer">BUILDING BLOCKS <span>·</span> PRIVATE INTERNAL CONTROL PLANE</footer>
  </main>;
}

function SetupRequired({go}:{go:(p:string)=>void}) {
  return <main className="setup-page"><div className="setup-card"><span className="brand-mark"><Blocks size={20}/></span><div className="eyebrow">SETUP REQUIRED</div><h1>Almost there.</h1><p>The private workspace is built, but Neon Auth has not been connected yet. Add the developer environment settings before signing in.</p><button className="primary-button" onClick={()=>go("/auth")}>Return to sign in <ArrowRight size={16}/></button></div></main>;
}

function AppShell({children,path,go,user,signOut,mobileMenu,setMobileMenu,notify}:{
 children:ReactNode;path:string;go:(p:string)=>void;user:User;signOut:()=>Promise<void>;mobileMenu:boolean;setMobileMenu:(v:boolean)=>void;notify:(m:string)=>void;
}) {
 const nav=[{to:"/dashboard",label:"Overview",icon:LayoutDashboard},{to:"/repositories",label:"Repositories",icon:Code2},{to:"/sandboxes",label:"Sandboxes",icon:HardDrive},{to:"/agents",label:"AI Agents",icon:Sparkles},{to:"/tasks",label:"Tasks",icon:FileCode2},{to:"/sessions",label:"Sessions",icon:Monitor},{to:"/activity",label:"Activity",icon:Activity}];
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

function Dashboard({user,go,notify}:{user:User;go:(p:string)=>void;notify:(m:string)=>void}) {
 const [recentEvents,setRecentEvents]=useState<ActivityEvent[]>([]);
 const [recentLoading,setRecentLoading]=useState(true);
 const [overview,setOverview]=useState({repositories:"—",tasks:"—",sessions:"—"});
 useEffect(()=>{
  let active=true;
  (async()=>{
   const requests=await Promise.allSettled([
    developerApi<{events:ActivityEvent[]}>("/api/dev/activity"),
    developerApi<{repositories:unknown[]}>("/api/dev/repositories"),
    developerApi<{tasks:unknown[]}>("/api/dev/tasks"),
    developerApi<{sessions:unknown[]}>("/api/dev/sandboxes"),
   ]);
   if(active){
    const [activity,repositories,tasks,sessions]=requests;
    if(activity.status==="fulfilled")setRecentEvents((activity.value.events??[]).slice(0,5));
    setOverview({
     repositories:repositories.status==="fulfilled"?String(repositories.value.repositories?.length??0):"—",
     tasks:tasks.status==="fulfilled"?String(tasks.value.tasks?.length??0):"—",
     sessions:sessions.status==="fulfilled"?String(sessions.value.sessions?.length??0):"—",
    });
    setRecentLoading(false);
   }
  })();
  return ()=>{active=false;};
 },[]);
 const firstName=(user.name||user.email?.split("@")[0]||"developer").split(/[ ._-]/)[0];
 return <div className="dashboard-page">
  <PageHeading eyebrow="KARACTER HUB INFRASTRUCTURE" title={`Good to see you, ${firstName}.`} description="Shared repositories, engineering tasks, development sessions and operational history." action={<button className="outline-button" onClick={()=>notify("Your workspace is ready for its first session.")}>Quick guide <ArrowRight size={14}/></button>}/>
  <section className="welcome-panel"><div className="welcome-content"><div className="welcome-tag"><Sparkles size={14}/> SHARED ENGINEERING CONTROL PLANE</div><h2>Make room for<br/><em>what's next.</em></h2><p>Choose any Karacter Hub repository, inspect its development state, and coordinate agent-assisted engineering work.</p><button className="primary-button" onClick={()=>go("/repositories")}>Browse repositories <ArrowRight size={16}/></button></div><div className="welcome-art" aria-hidden="true"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-cube cube-back"/><div className="art-cube cube-front"><Blocks size={48}/></div><span className="art-spark spark-a">✳</span><span className="art-spark spark-b">✦</span><span className="art-label">IDEAS IN MOTION</span></div></section>
  <div className="section-heading"><div><div className="eyebrow">AT A GLANCE</div><h2>Infrastructure overview</h2></div><span className="muted-meta">SHARED TEAM VIEW</span></div>
  <div className="stats-grid"><StatCard icon={<Code2/>} label="Repositories" value={overview.repositories} detail="Registered platform repositories" tone="violet"/><StatCard icon={<Activity/>} label="Engineering tasks" value={overview.tasks} detail="Shared team task queue" tone="mint"/><StatCard icon={<HardDrive/>} label="Development sessions" value={overview.sessions} detail="Shared environment history" tone="amber"/></div>
  <div className="dashboard-lower"><section className="panel"><div className="panel-heading"><div><h3>Recent activity</h3><p>Latest actions across the Karacter Hub team.</p></div><button className="subtle-link" onClick={()=>go("/activity")}>View all <ArrowRight size={14}/></button></div>{recentLoading?<div className="empty-activity"><span className="empty-icon"><Activity size={19}/></span><div><b>Loading activity…</b><p>Your latest workspace events are being fetched.</p></div></div>:recentEvents.length===0?<div className="empty-activity"><span className="empty-icon"><Activity size={19}/></span><div><b>A clean slate.</b><p>When you start building, your activity will appear here.</p></div></div>:<div className="dashboard-activity-list">{recentEvents.map(event=><div className="dashboard-activity-row" key={event.id}><span className="dashboard-activity-dot"/><div><b>{activityLabel(event.event_type)}</b><small>{event.repository_name||event.actor_email||"Karacter Hub infrastructure"}</small></div><time>{new Date(event.created_at).toLocaleDateString()}</time></div>)}</div>}</section><section className="panel shortcuts-panel"><div className="panel-heading"><div><h3>Quick actions</h3><p>Pick up where curiosity takes you.</p></div></div><Shortcut icon={<Code2/>} title="Repositories" description="Browse the platform codebases" onClick={()=>go("/repositories")}/><Shortcut icon={<HardDrive/>} title="Sandboxes" description="Shared execution environments" onClick={()=>go("/sandboxes")}/><Shortcut icon={<Sparkles/>} title="AI Agents" description="Agent runs and review workflows" onClick={()=>go("/agents")}/><Shortcut icon={<Plus/>} title="Engineering tasks" description="View and create shared work items" onClick={()=>go("/tasks")}/><Shortcut icon={<Settings/>} title="Preferences" description="Manage your account" onClick={()=>go("/settings")}/></section></div>
 </div>;
}

function StatCard({icon,label,value,detail,tone}:{icon:ReactNode;label:string;value:string;detail:string;tone:string}) {
 return <div className="stat-card"><span className={`stat-icon ${tone}`}>{icon}</span><span className="stat-label">{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function Shortcut({icon,title,description,onClick}:{icon:ReactNode;title:string;description:string;onClick:()=>void}) {
 return <button className="shortcut-row" onClick={onClick}><span className="shortcut-icon">{icon}</span><span><b>{title}</b><small>{description}</small></span><ArrowRight size={16}/></button>;
}

function Workspace({notify}:{notify:(m:string)=>void}) {
 const [code,setCode]=useState(`// Welcome to your workspace
// Start an E2B environment to load your project files.

function hello() {
  return "Let's build something.";
}

hello();
`);
 const [showFiles,setShowFiles]=useState(()=>!window.matchMedia("(max-width: 760px)").matches);
 const [storageReady,setStorageReady]=useState(false);
 const [storageError,setStorageError]=useState("");
 const [repositoryId,setRepositoryId]=useState("");
 const [repositories,setRepositories]=useState<Array<{id:string;full_name:string;default_branch:string}>>([]);
 const [repositoryName,setRepositoryName]=useState("Select repository");
 const [sandboxSessionId,setSandboxSessionId]=useState("");
 const [sandboxBusy,setSandboxBusy]=useState(false);
 const [fileEntries,setFileEntries]=useState<Array<{path:string;name:string;type:string;size?:number}>>([]);
 const [selectedFile,setSelectedFile]=useState("index.ts");
 const [fileBusy,setFileBusy]=useState(false);
 const [terminalCommand,setTerminalCommand]=useState("npm run start");
 const [terminalOutput,setTerminalOutput]=useState("");
 const [terminalBusy,setTerminalBusy]=useState(false);
 const [previewPort,setPreviewPort]=useState("5173");
 const [previewUrl,setPreviewUrl]=useState("");
 const [previewBusy,setPreviewBusy]=useState(false);
 const [agentMessages,setAgentMessages]=useState<Array<{role:"user"|"assistant";content:string}>>([]);
 const [agentPrompt,setAgentPrompt]=useState("");
 const [agentBusy,setAgentBusy]=useState(false);
 const [allowAgentEdits,setAllowAgentEdits]=useState(false);

 useEffect(()=>{
  let active=true;
  (async()=>{
   const data=await developerApi<{repositories:Array<{id:string;full_name:string;default_branch:string}>;warning?:string}>("/api/dev/repositories");
   if(!active)return;
   const items=data.repositories??[];
   setRepositories(items);
   if(items.length){setRepositoryId(items[0].id);setRepositoryName(items[0].full_name);}
   const sessions=await developerApi<{sessions:Array<{id:string;repository_id:string;repository:string;status:string}>}>("/api/dev/sandboxes");
   if(!active)return;
   const current=sessions.sessions?.find(item=>item.status==="running");
   if(current){setSandboxSessionId(current.id);setRepositoryId(current.repository_id);setRepositoryName(current.repository);await refreshFiles(current.id);}
   setStorageReady(items.length>0);
   setStorageError(data.warning??(items.length?"":"No Karacter-web repositories are registered yet."));
  })().catch(error=>{if(active){setStorageError(error instanceof Error?error.message:"Shared repository registry is unavailable.");setStorageReady(false);}});
  return ()=>{active=false;};
 },[]);

 async function refreshFiles(sessionId:string){
  const query=new URLSearchParams({sessionId,action:"list",path:""});
  const data=await developerApi<{entries:Array<{path:string;name:string;type:string;size?:number}>}>(`/api/dev/sandboxes/files?${query.toString()}`);
  setFileEntries(data.entries??[]);
 }

 async function startEnvironment(){
  if(!repositoryId){notify(storageError||"Select a registered repository first.");return;}
  setSandboxBusy(true);
  try{
   const result=await developerApi<{session:{id:string;status:string;expires_at:string}}>("/api/dev/sandboxes",{
    method:"POST",body:JSON.stringify({repositoryId})
   });
   setSandboxSessionId(result.session.id);
   await refreshFiles(result.session.id);
   notify("Your isolated E2B environment is running.");
  }catch(error){
   const message=error instanceof Error?error.message:"Unable to start the sandbox.";
   setStorageError(message);
   notify(message);
  }finally{setSandboxBusy(false);}
 }

 async function stopEnvironment(){
  if(!sandboxSessionId)return;
  setSandboxBusy(true);
  try{
   await developerApi("/api/dev/sandboxes",{
    method:"DELETE",body:JSON.stringify({sessionId:sandboxSessionId})
   });
   setSandboxSessionId("");
   setFileEntries([]);
   setTerminalOutput("");
   setPreviewUrl("");
   notify("Sandbox stopped.");
  }catch(error){notify(error instanceof Error?error.message:"Unable to stop sandbox.");}
  finally{setSandboxBusy(false);}
 }

 async function openFile(entryPath:string){
  const relative=entryPath.replace(/^\/workspace\/?/,"");
  if(!relative || !sandboxSessionId)return;
  setFileBusy(true);
  try{
   const query=new URLSearchParams({sessionId:sandboxSessionId,path:relative});
   const result=await developerApi<{content:string}>(`/api/dev/sandboxes/files?${query.toString()}`);
   setSelectedFile(relative);
   setCode(result.content);
  }catch(error){notify(error instanceof Error?error.message:"Unable to open file.");}
  finally{setFileBusy(false);}
 }

 async function saveFile(){
  if(!sandboxSessionId || !selectedFile)return;
  setFileBusy(true);
  try{
   await developerApi("/api/dev/sandboxes/files",{
    method:"PUT",
    body:JSON.stringify({sessionId:sandboxSessionId,path:selectedFile,content:code})
   });
   notify("File saved to your sandbox.");
   await refreshFiles(sandboxSessionId);
  }catch(error){notify(error instanceof Error?error.message:"Unable to save file.");}
  finally{setFileBusy(false);}
 }

 async function askAgent(event:FormEvent){
  event.preventDefault();
  const prompt=agentPrompt.trim();
  if(!prompt||agentBusy)return;
  if(!sandboxSessionId){notify("Start an E2B environment before asking the coding agent.");return;}
  const history=agentMessages.slice(-8);
  const nextMessages=[...history,{role:"user" as const,content:prompt},{role:"assistant" as const,content:""}];
  setAgentMessages(nextMessages);
  setAgentPrompt("");
  setAgentBusy(true);
  try{
   const token=await readNeonAccessToken();
   if(!token)throw new Error("Your Neon sign-in session has expired. Sign in again.");
   const response=await fetch("/api/dev/agent",{
    method:"POST",
    headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
    body:JSON.stringify({sessionId:sandboxSessionId,prompt,history,allowEdits:allowAgentEdits}),
    cache:"no-store"
   });
   if(!response.ok){
    const data=await response.json().catch(()=>({}));
    throw new Error(data.error||`Coding agent request failed (${response.status}).`);
   }
   if(!response.body)throw new Error("The coding agent did not return a response stream.");
   const reader=response.body.getReader();
   const decoder=new TextDecoder();
   let answer="";
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    answer+=decoder.decode(value,{stream:true});
    setAgentMessages(current=>{
     const next=[...current];
     const index=next.length-1;
     if(index>=0&&next[index].role==="assistant")next[index]={...next[index],content:answer};
     return next;
    });
   }
   answer+=decoder.decode();
   setAgentMessages(current=>{
    const next=[...current];
    const index=next.length-1;
    if(index>=0&&next[index].role==="assistant")next[index]={...next[index],content:answer};
    return next;
   });
  }catch(error){
   const message=error instanceof Error?error.message:"The coding agent could not complete this request.";
   setAgentMessages(current=>{
    const next=[...current];
    const index=next.length-1;
    if(index>=0&&next[index].role==="assistant")next[index]={...next[index],content:message};
    return next;
   });
  }finally{setAgentBusy(false);}
 }

 async function openPreview(){
  if(!sandboxSessionId){notify("Start an E2B environment first.");return;}
  const port=Number(previewPort);
  if(!Number.isInteger(port)||port<3000||port>9999){notify("Preview port must be between 3000 and 9999.");return;}
  setPreviewBusy(true);
  try{
   const result=await developerApi<{previewUrl:string;expiresAt:string}>("/api/dev/sandboxes/preview-ticket",{
    method:"POST",body:JSON.stringify({sessionId:sandboxSessionId,port})
   });
   setPreviewUrl(result.previewUrl);
   notify("A private preview link is active for 10 minutes.");
  }catch(error){notify(error instanceof Error?error.message:"Unable to open preview.");}
  finally{setPreviewBusy(false);}
 }

 async function runCommand(){
  if(!sandboxSessionId){notify("Start an E2B environment first.");return;}
  if(!terminalCommand.trim())return;
  setTerminalBusy(true);
  setTerminalOutput(`$ ${terminalCommand}\nRunning…`);
  try{
   const result=await developerApi<{exitCode:number;stdout:string;stderr:string;outputTruncated:boolean}>("/api/dev/sandboxes/command",{
    method:"POST",body:JSON.stringify({sessionId:sandboxSessionId,command:terminalCommand})
   });
   const output=[result.stdout,result.stderr].filter(Boolean).join("\n");
   setTerminalOutput(`$ ${terminalCommand}\n${output}\n[exit ${result.exitCode}]${result.outputTruncated?"\n[output truncated]":""}`);
  }catch(error){
   setTerminalOutput(`$ ${terminalCommand}\n${error instanceof Error?error.message:"Command failed."}`);
  }finally{setTerminalBusy(false);}
 }

 const connected=Boolean(sandboxSessionId);
 return <div className="workspace-page">
  <PageHeading eyebrow="SHARED ENGINEERING" title="Repository workspace" description="Work on centrally managed Karacter Hub repositories." action={<button className="primary-button" disabled={sandboxBusy||!storageReady} onClick={()=>void (connected?stopEnvironment():startEnvironment())}>{sandboxBusy?"Working…":connected?"Stop environment":"Start environment"} <ArrowRight size={15}/></button>}/>
  <div className="sandbox-status"><span className={`status-pulse ${connected?"mint":"amber"}`}/><div><b>{connected?"Sandbox running":storageReady?"Ready to start your environment":"Storage setup pending"}</b><small>{connected?"The selected Karacter Hub repository is open in a shared E2B session.":storageError||"Select a Karacter Hub repository to begin."}</small></div><span className="status-chip">{connected?"CONNECTED":storageReady?"READY":"SETUP PENDING"}</span></div>
  <div className="workbench">
   <div className="workbench-toolbar"><div className="project-crumb"><FolderOpen size={16}/><select aria-label="Select repository" value={repositoryId} onChange={e=>{const r=repositories.find(x=>x.id===e.target.value);setRepositoryId(e.target.value);if(r)setRepositoryName(r.full_name);}} disabled={connected||repositories.length===0}>{repositories.map(r=><option key={r.id} value={r.id}>{r.full_name}</option>)}</select><span className="branch-pill">shared</span></div><div className="workbench-toolbar-right"><span className="connection-label"><i/> {connected?"Connected":"Offline"}</span><button className="icon-button" onClick={()=>notify("Environment settings are managed server-side.")}><Settings size={16}/></button><button className="run-button" disabled={!connected||terminalBusy} onClick={()=>void runCommand()} title={connected?"Run terminal command":"Start E2B to enable execution"}><Play size={14}/> Run</button></div></div>
   <div className="workbench-body">
    {showFiles&&<aside className={`file-explorer ${showFiles?"mobile-open":""}`}><div className="explorer-heading"><span>EXPLORER</span><div><button onClick={()=>notify("Create files from the editor using the Save action after entering a path.")} aria-label="New file"><FilePlus2 size={15}/></button><button onClick={()=>setShowFiles(false)} aria-label="Hide explorer"><PanelLeftClose size={15}/></button></div></div><div className="tree-root"><div className="tree-folder"><ChevronDown size={14}/><Folder size={15}/><b>{repositoryName}</b></div>{fileEntries.length===0?<div className="tree-file">No repository files yet</div>:fileEntries.map(entry=>{
     const relative=entry.path.replace(/^\/workspace\/?/,"");
     const directory=entry.type==="dir"||entry.type==="directory";
     return <button key={entry.path} className={directory?"tree-folder tree-entry":"tree-file tree-entry"} onClick={()=>directory?notify("Open a directory by refreshing the file tree after navigation."):void openFile(entry.path)}><span>{directory?<Folder size={14}/>:<FileCode2 size={14}/>}</span>{entry.name||relative}</button>;
    })}</div><div className="explorer-footer"><HardDrive size={13}/> {connected?"E2B SANDBOX":"SANDBOX OFFLINE"}</div></aside>}
    <section className="editor-area"><div className="editor-tabs"><div className="editor-file-tab"><FileCode2 size={14}/>{selectedFile}<span className="unsaved-dot"/></div><button className="mobile-files-button" onClick={()=>setShowFiles(v=>!v)}><FolderOpen size={14}/> Files</button><div className="editor-tab-spacer"/>{connected&&<button className="text-button" onClick={()=>void saveFile()} disabled={fileBusy}>{fileBusy?"Saving…":"Save file"}</button>}{!showFiles&&<button className="icon-button" onClick={()=>setShowFiles(true)}><PanelLeftClose size={15}/></button>}<span className="language-tag">SOURCE</span></div><div className="editor-content"><div className="code-gutter">{code.split("\n").map((_,i)=><span key={i}>{i+1}</span>)}</div><textarea className="code-editor" spellCheck={false} value={code} onChange={e=>setCode(e.target.value)} aria-label="Code editor sample" disabled={!connected}/></div><div className="terminal-panel"><div className="terminal-heading"><div><Terminal size={14}/><b>TERMINAL</b><span>· /workspace</span></div><span className="terminal-offline">{connected?"CONNECTED":"NOT CONNECTED"}</span></div>{terminalOutput&&<pre className="terminal-message terminal-output">{terminalOutput}</pre>}<div className="terminal-input"><span>›</span><input disabled={!connected||terminalBusy} value={terminalCommand} onChange={e=>setTerminalCommand(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void runCommand();}} placeholder="Enter a command, e.g. npm run start"/><kbd onClick={()=>void runCommand()}>↵</kbd></div></div></section>
    <aside className="preview-area"><div className="preview-heading"><div><Monitor size={15}/><b>PREVIEW</b></div><div className="preview-tools"><input aria-label="Preview port" type="number" min="3000" max="9999" value={previewPort} onChange={e=>setPreviewPort(e.target.value)} disabled={!connected}/><button className="icon-button" onClick={()=>void openPreview()} disabled={!connected||previewBusy} aria-label="Open or refresh preview">{previewBusy?"…":"↻"}</button></div></div><div className="preview-canvas">{previewUrl?<iframe className="preview-frame" title="Sandbox application preview" src={previewUrl} sandbox="allow-scripts allow-forms allow-downloads" referrerPolicy="no-referrer"/>:<div className="preview-placeholder"><span className="preview-icon"><Monitor size={24}/></span><b>Your preview lives here.</b><p>Run a server in E2B, then open its port here.</p><span className="preview-waiting"><i/> {connected?"READY FOR PREVIEW":"WAITING FOR SERVER"}</span></div>}</div><div className="preview-footer"><span>PORT {previewPort}</span><span>{previewUrl?"PRIVATE HTTP PROXY":"NO PREVIEW"}</span></div></aside>
   </div>
   <div className="workbench-bottom"><span><i className={connected?"mint":"amber"}/> {connected?"Sandbox connected":"Sandbox disconnected"}</span><span>UTF-8 <i>·</i> Source <i>·</i> {connected?"E2B session active":"No active session"}</span></div>
  </div>
  <div className="workspace-note"><Sparkles size={15}/><span><b>{connected?"Your isolated environment is running.":"Your shared engineering control plane is connected."}</b> Repositories and sessions are shared across authorized team members; actor identity is retained for audit. HTTP previews use short-lived private tickets; WebSocket/HMR support and live integration testing remain pending.</span></div>
  <section className="agent-panel">
   <div className="agent-panel-heading"><div><Sparkles size={16}/><div><b>Building Blocks Agent</b><small>Gemini · Runs inside your E2B sandbox</small></div></div><span className="agent-mode-tag">{allowAgentEdits?"EDIT MODE":"READ-ONLY MODE"}</span></div>
   {agentMessages.length===0?<div className="agent-empty"><span className="agent-sparkle"><Sparkles size={21}/></span><b>What are we building?</b><p>Ask the agent to inspect files, explain errors or run project checks. Enable edit mode only when you want it to change files or run custom shell commands.</p></div>:<div className="agent-messages">{agentMessages.map((message,index)=><div className={`agent-message ${message.role}`} key={index}><span>{message.role==="assistant"?"AGENT":"YOU"}</span><pre>{message.content|| (agentBusy&&index===agentMessages.length-1?"Working in your sandbox…":"")}</pre></div>)}</div>}
   <form className="agent-composer" onSubmit={askAgent}><textarea value={agentPrompt} onChange={e=>setAgentPrompt(e.target.value)} placeholder={connected?"Ask the agent to inspect, build, test or explain…":"Start an E2B environment to use the coding agent."} maxLength={6000} disabled={!connected||agentBusy} rows={3}/><div className="agent-composer-footer"><label className="agent-edit-toggle"><input type="checkbox" checked={allowAgentEdits} onChange={e=>setAllowAgentEdits(e.target.checked)} disabled={agentBusy}/><span>Allow file edits and shell commands</span></label><button className="run-button" type="submit" disabled={!connected||agentBusy||!agentPrompt.trim()}>{agentBusy?"Working…":"Ask agent"} <ArrowRight size={14}/></button></div></form>
   <div className="agent-safety-note">Read-only is the default. Edit mode is scoped to this disposable sandbox; it does not push code, merge branches or deploy.</div>
  </section>
 </div>;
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

function activityLabel(eventType:string) {
 const labels:Record<string,string> = {
  "sandbox.started":"Started a shared development session",
  "sandbox.stopped":"Stopped a shared development session",
  "sandbox.command.completed":"Ran a terminal command",
  "sandbox.file.updated":"Updated a repository file",
  "task.created":"Created an engineering task",
  "agent.file.updated":"Agent updated a repository file",
  "agent.command.completed":"Agent ran a command",
  "agent.validation.completed":"Agent completed validation",
 };
 return labels[eventType] || eventType.replace(/[._]/g," ").replace(/\b\w/g,c=>c.toUpperCase());
}

// Retain the previous editor implementation in source while the repository module is being rebuilt.
void Workspace;

type SharedSession={id:string;repository_id:string;repository:string;provider_sandbox_id:string|null;status:string;created_by_user_id:string|null;created_by_email:string|null;started_at:string|null;expires_at:string|null;stopped_at:string|null;created_at:string};
function SessionsPage(){
 const [sessions,setSessions]=useState<SharedSession[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);try{const data=await developerApi<{sessions:SharedSession[]}>("/api/dev/sandboxes");setSessions(data.sessions??[]);setError("");}catch(e){setError(e instanceof Error?e.message:"Unable to load shared sessions.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 return <div className="simple-page"><PageHeading eyebrow="SHARED DEVELOPMENT ENVIRONMENTS" title="Sessions" description="E2B sessions are shared infrastructure. The creator is recorded for accountability, not ownership." action={<button className="outline-button" onClick={()=>void load()}>Refresh <ArrowRight size={14}/></button>}/><section className="panel activity-feed-panel"><div className="panel-heading"><div><h3>Development session history</h3><p>All team members can inspect the same session list.</p></div><span className="status-chip">{sessions.length} RECORDS</span></div>{loading?<div className="activity-state">Loading sessions…</div>:error?<div className="activity-state activity-error">{error}</div>:sessions.length===0?<div className="empty-page-panel"><h3>No development sessions yet.</h3><p>Open a repository and start an E2B session to create the first record.</p></div>:<div className="activity-feed">{sessions.map(session=><div className="activity-feed-row" key={session.id}><span className="activity-feed-icon"><HardDrive size={16}/></span><div className="activity-feed-copy"><b>{session.repository}</b><small>{[session.created_by_email?`Started by ${session.created_by_email}`:null,session.started_at?new Date(session.started_at).toLocaleString():null,session.expires_at?`Expires ${new Date(session.expires_at).toLocaleString()}`:null].filter(Boolean).join(" · ")}</small></div><span className="status-chip">{session.status.toUpperCase()}</span></div>)}</div>}</section></div>;
}

type SharedTask={id:string;title:string;description:string|null;status:string;priority:string;repository:string|null;requested_by_email:string|null;created_at:string};
function TasksPage({notify}:{notify:(m:string)=>void}){
 const [tasks,setTasks]=useState<SharedTask[]>([]);
 const [title,setTitle]=useState("");
 const [description,setDescription]=useState("");
 const [priority,setPriority]=useState("normal");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);try{const data=await developerApi<{tasks:SharedTask[]}>("/api/dev/tasks");setTasks(data.tasks??[]);setError("");}catch(e){setError(e instanceof Error?e.message:"Unable to load shared tasks.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 async function createTask(event:FormEvent){event.preventDefault();if(!title.trim()||busy)return;setBusy(true);try{await developerApi("/api/dev/tasks",{method:"POST",body:JSON.stringify({title,description,priority})});setTitle("");setDescription("");setPriority("normal");await load();notify("Shared engineering task created.");}catch(e){notify(e instanceof Error?e.message:"Task creation failed.");}finally{setBusy(false);}}
 return <div className="simple-page"><PageHeading eyebrow="SHARED ENGINEERING QUEUE" title="Tasks" description="One task queue for all Karacter Hub team members and agent runs."/><section className="panel settings-panel"><div className="panel-heading"><div><h3>Create a task</h3><p>Record an audit, fix, investigation or improvement.</p></div></div><form className="auth-form" onSubmit={createTask}><label htmlFor="task-title">Task title</label><input id="task-title" value={title} onChange={e=>setTitle(e.target.value)} maxLength={240} required placeholder="e.g. Audit authentication flow"/><label htmlFor="task-description">Details</label><textarea id="task-description" value={description} onChange={e=>setDescription(e.target.value)} rows={3} placeholder="Scope, expected outcome and constraints"/><label htmlFor="task-priority">Priority</label><select id="task-priority" value={priority} onChange={e=>setPriority(e.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select><button className="primary-button" type="submit" disabled={busy||!title.trim()}>{busy?"Creating…":"Add shared task"} <ArrowRight size={15}/></button></form></section><section className="panel activity-feed-panel"><div className="panel-heading"><div><h3>Team task queue</h3><p>Visible to every authorized team member.</p></div><button className="subtle-link" onClick={()=>void load()}>Refresh <ArrowRight size={14}/></button></div>{loading?<div className="activity-state">Loading shared tasks…</div>:error?<div className="activity-state activity-error">{error}</div>:tasks.length===0?<div className="empty-page-panel"><h3>No tasks recorded.</h3><p>Create the first engineering task above.</p></div>:<div className="activity-feed">{tasks.map(task=><div className="activity-feed-row" key={task.id}><span className="activity-feed-icon"><FileCode2 size={16}/></span><div className="activity-feed-copy"><b>{task.title}</b><small>{[task.repository,task.requested_by_email,task.description].filter(Boolean).join(" · ")}</small></div><span className="status-chip">{task.status.replace("_"," ").toUpperCase()}</span></div>)}</div>}</section></div>;
}

function ActivityPage() {
 const [events,setEvents]=useState<ActivityEvent[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");

 useEffect(()=>{
  let active=true;
  developerApi<{events:ActivityEvent[]}>("/api/dev/activity")
   .then(data=>{if(active){setEvents(data.events??[]);setError("");}})
   .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Unable to load activity.");})
   .finally(()=>{if(active)setLoading(false);});
  return ()=>{active=false;};
 },[]);

 return <div className="simple-page">
  <PageHeading eyebrow="TEAM-WIDE AUDIT TRAIL" title="Activity" description="A team-wide audit trail of repository, task, agent and development-session activity."/>
  <div className="panel activity-feed-panel">
   {loading?<div className="activity-state">Loading your activity…</div>:
    error?<div className="activity-state activity-error">{error}</div>:
    events.length===0?<div className="empty-page-panel"><span className="empty-icon"><Activity size={20}/></span><h3>Nothing to show yet.</h3><p>Repository operations, agent runs, tasks and session changes will appear here.</p></div>:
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
 return <div className="simple-page"><PageHeading eyebrow="YOUR ACCOUNT" title="Settings" description="Centrally managed Karacter Hub integrations and runtime configuration."/><div className="settings-grid"><section className="panel settings-panel"><div className="panel-heading"><div><h3>Account</h3><p>Your account is used for sign-in and audit attribution.</p></div><ShieldCheck size={18}/></div><div className="account-row"><div className="user-avatar large">{(user.name||user.email||"D").slice(0,1).toUpperCase()}</div><div><b>{user.name||"Developer"}</b><small>{user.email}</small></div></div><div className="settings-divider"/><div className="settings-line"><span>Authentication</span><b>Neon Auth</b></div><div className="settings-line"><span>Sign-in</span><b>Email OTP + approved GitHub OAuth</b></div><div className="settings-line"><span>Registration</span><b>Existing verified accounts only</b></div></section><section className="panel settings-panel"><div className="panel-heading"><div><h3>Environment</h3><p>Shared platform-level connections.</p></div></div><div className="settings-line"><span>Database</span><b>Neon · Schema applied</b></div><div className="settings-line"><span>Execution</span><b className="pending-text">E2B · Setup pending</b></div><div className="settings-line"><span>Source control</span><b className="pending-text">GitHub App · Setup pending</b></div><button className="outline-button settings-action" onClick={()=>notify("Integration settings will be enabled after the service connections are configured.")}>Manage connections <ArrowRight size={15}/></button></section></div></div>;
}
