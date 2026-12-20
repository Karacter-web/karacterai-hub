import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, ArrowRight, Bell, Blocks, ChevronDown, ChevronRight, CircleHelp,
  Code2, FileCode2, FilePlus2, Folder, FolderOpen, Github, HardDrive, LayoutDashboard,
  LogOut, Menu, Monitor, PanelLeftClose, Play, Plus, Settings, ShieldCheck, Sparkles,
  Terminal, X, Eye,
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
  return <button className="brand" onClick={onClick} aria-label="Open sign in">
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
      if (!response.ok) { setSession(null); return false; }

      const verification = await response.json() as {
        authenticated?: boolean;
        user?: { id?: string };
      };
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
    } catch {
      setSession(null);
      return false;
    } finally {
      setSessionChecked(true);
    }
  }, []);

  useEffect(() => { void refreshSession(); }, [refreshSession, path]);

  const signOut = async () => {
    try { await neonAuth?.signOut(); }
    finally { setSession(null); go("/"); notify("You have been signed out."); }
  };

  const privateRoutes = ["/dashboard", "/workspace", "/activity", "/settings"];
  const isPrivate = privateRoutes.includes(path);

  if (isPrivate && !sessionChecked) return <BootScreen />;
  if (path === "/auth") return <><AuthPage go={go} onAuthenticated={refreshSession}/><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;
  if (isPrivate && !isNeonAuthConfigured) return <><SetupRequired go={go}/><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;
  if (isPrivate && !session?.user) {
    if (path !== "/auth") go("/auth");
    return <BootScreen />;
  }
  if (path === "/" || path === "") return <><Landing go={go} notify={notify}/><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;
  if (!privateRoutes.includes(path)) return <><main className="simple-page"><PageHeading eyebrow="NOT FOUND" title="Page not found" description="The requested Building Blocks route does not exist."/><button className="primary-button" onClick={() => go(session?.user ? "/dashboard" : "/")}>Return to Building Blocks <ArrowRight size={16}/></button></main><Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/></>;

  const user = session?.user ?? {};
  return <>
    <AppShell path={path} go={go} user={user} signOut={signOut} mobileMenu={mobileMenu} setMobileMenu={setMobileMenu} notify={notify}>
      {path === "/dashboard" && <Dashboard user={user} go={go} notify={notify}/>}
      {path === "/workspace" && <Workspace notify={notify}/>}
      {path === "/activity" && <ActivityPage/>}
      {path === "/settings" && <SettingsPage user={user} notify={notify}/>}
      {!privateRoutes.includes(path) && <Dashboard user={user} go={go} notify={notify}/>}
    </AppShell>
    <Toasts items={toasts} remove={id => setToasts(x => x.filter(t => t.id !== id))}/>
  </>;
}

function BootScreen() {
  return <div className="boot-screen"><span className="brand-mark"><Blocks size={20}/></span><div className="loader"/><p>Opening your room…</p></div>;
}

function Landing({ go, notify }: { go: (p:string)=>void; notify:(m:string)=>void }) {
  return <main className="landing">
    <header className="landing-top"><Brand onClick={() => go("/auth")}/><button className="icon-button" onClick={() => go("/auth")} aria-label="Sign in"><Blocks size={17}/></button></header>
    <section className="landing-center">
      <div className="eyebrow"><span className="live-dot"/> A LITTLE SPACE TO MAKE THINGS</div>
      <h1>Building <em>Blocks.</em></h1>
      <p className="landing-subtitle">A gaming room where coding and learning meet.</p>
      <p className="landing-copy">Pick up an idea. Try a new move. Build something one block at a time.</p>
      <button className="primary-button landing-start" onClick={() => notify("Coming Soon")}>Start playing <ArrowRight size={17}/></button>
      <div className="landing-footnote"><span><ShieldCheck size={14}/> Private by design</span><span><i/> Made for curious minds</span></div>
    </section>
    <footer className="landing-footer"><span>© {new Date().getFullYear()} Building Blocks</span><span>Take your time. Make something.</span></footer>
  </main>;
}

function AuthPage({ go, onAuthenticated }: { go:(p:string)=>void; onAuthenticated:()=>Promise<boolean> }) {
  const [mode] = useState<"signin"|"signup">("signin");
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [showPassword,setShowPassword]=useState(false);
  const [verificationPending,setVerificationPending]=useState(false);
  const [otp,setOtp]=useState("");

  async function submit(event:FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    if (!neonAuth) { setError("Neon Auth is not configured. Check VITE_NEON_AUTH_URL."); return; }
    setBusy(true);
    try {
      if (mode === "signup") {
        const result=await neonAuth.signUp.email({email:email.trim(),password,name:name.trim()});
        if(result?.error) throw new Error(result.error.message ?? "Sign-up failed.");
        setOtp("");
        setVerificationPending(true);
        setNotice("We sent a six-digit verification code to your email. Enter it below to verify your account.");
        return;
      }
      const result=await neonAuth.signIn.email({email:email.trim(),password});
      if(result?.error) throw new Error(result.error.message ?? "Sign-in failed.");
      const authorized = await onAuthenticated();
      if (!authorized) throw new Error("Your email is verified, but the developer API could not validate the Neon session. Check the server-side Neon issuer and JWKS configuration.");
      go("/dashboard");
    } catch(e) { setError(e instanceof Error?e.message:"Authentication failed. Check your details and try again."); }
    finally { setBusy(false); }
  }

  async function verifyEmail(event:FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    if (!neonAuth) { setError("Neon Auth is not configured. Check VITE_NEON_AUTH_URL."); return; }
    const code=otp.replace(/\s/g,"");
    if (!/^\d{6}$/.test(code)) { setError("Enter the six-digit code from your email."); return; }
    setBusy(true);
    try {
      const result=await neonAuth.emailOtp.verifyEmail({email:email.trim(),otp:code});
      if(result?.error) throw new Error(result.error.message ?? "The verification code could not be accepted.");
      const authorized=await onAuthenticated();
      if(!authorized) throw new Error("Your email is verified, but the developer API did not authorize the new session. Check the server-side Neon issuer and JWKS configuration.");
      go("/dashboard");
    } catch(e) { setError(e instanceof Error?e.message:"Email verification failed. Request a new code and try again."); }
    finally { setBusy(false); }
  }

  async function resendCode() {
    if (!neonAuth) { setError("Neon Auth is not configured. Check VITE_NEON_AUTH_URL."); return; }
    setError(""); setNotice(""); setBusy(true);
    try {
      const result=await neonAuth.emailOtp.sendVerificationOtp({email:email.trim(),type:"email-verification"});
      if(result?.error) throw new Error(result.error.message ?? "A new verification code could not be sent.");
      setNotice("A new verification code has been sent. Check your inbox.");
    } catch(e) { setError(e instanceof Error?e.message:"Could not resend the verification code. Wait a moment and try again."); }
    finally { setBusy(false); }
  }

  async function githubLogin() {
    if(!neonAuth) { setError("Neon Auth is not configured. Check VITE_NEON_AUTH_URL."); return; }
    setError(""); setNotice(""); setBusy(true);
    try {
      const result=await neonAuth.signIn.social({provider:"github",callbackURL:window.location.origin+"/dashboard"});
      if(result?.error) throw new Error(result.error.message ?? "GitHub sign-in failed.");
    } catch(e) { setError(e instanceof Error?e.message:"GitHub sign-in could not be started."); setBusy(false); }
  }

  return <main className="auth-page">
    <header className="auth-top"><Brand onClick={()=>go("/")}/><button className="text-button" onClick={()=>go("/")}>Back to room <ArrowRight size={15}/></button></header>
    <section className="auth-card">
      <div className="auth-emblem"><Blocks size={22}/></div>
      <div className="eyebrow">DEVELOPER ACCOUNT</div><h1>{mode==="signup"?"Create your account.":"Welcome back."}</h1>
      <p className="auth-description">{mode==="signup"?"Create an account to test the Building Blocks authentication flow.":"Sign in to return to your developer workspace."}</p>
      {verificationPending ? <>
        <div className="otp-intro">
          <span className="otp-mail-icon"><ShieldCheck size={22}/></span>
          <p>We sent a six-digit code to <b>{email}</b>. Enter the code to verify your email and finish creating your account.</p>
        </div>
        <form onSubmit={verifyEmail} className="auth-form otp-form">
          <label htmlFor="verification-code">Email verification code</label>
          <input id="verification-code" className="otp-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} aria-describedby="otp-help" required/>
          <span className="otp-help" id="otp-help">The code expires after 10 minutes.</span>
          {notice&&<div className="form-success" role="status">{notice}</div>}
          {error&&<div className="form-error" role="alert">{error}</div>}
          <button className="primary-button auth-submit" type="submit" disabled={busy||otp.length!==6}>{busy?"Verifying…":"Verify email"} <ArrowRight size={16}/></button>
        </form>
        <div className="otp-actions">
          <button className="text-button" type="button" onClick={()=>void resendCode()} disabled={busy}>Resend code</button>
          <button className="text-button" type="button" onClick={()=>{setVerificationPending(false);setOtp("");setError("");setNotice("");}} disabled={busy}>Change email</button>
        </div>
      </> : <>
        <button className="oauth-button" onClick={githubLogin} disabled={busy}><Github size={18}/> Continue with GitHub</button>
        <div className="separator"><span>or use your email</span></div>
        <form onSubmit={submit} className="auth-form">
          {mode==="signup"&&<><label htmlFor="name">Full name</label><input id="name" autoComplete="name" placeholder="Your name" value={name} onChange={e=>setName(e.target.value)} required/></>}
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)} required/>
          <div className="password-label"><label htmlFor="password">Password</label><span>{mode==="signup"?"Create a strong password":"Your account password"}</span></div>
          <div className="password-wrap"><input id="password" type={showPassword?"text":"password"} autoComplete={mode==="signup"?"new-password":"current-password"} placeholder={mode==="signup"?"Create a password":"Enter your password"} value={password} onChange={e=>setPassword(e.target.value)} minLength={8} required/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"}><Eye size={16}/></button></div>
          {notice&&<div className="form-success" role="status">{notice}</div>}
          {error&&<div className="form-error" role="alert">{error}</div>}
          <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy?(mode==="signup"?"Creating account…":"Signing in…"):(mode==="signup"?"Create account":"Sign in")} <ArrowRight size={16}/></button>
        </form>
        <p className="auth-footnote"><ShieldCheck size={14}/> Private access for provisioned Karacter Hub team accounts only.</p>
      </>}
      {!isNeonAuthConfigured&&<div className="setup-note"><span className="status-pulse amber"/> Neon Auth is not configured. Check the public auth URL.</div>}
    </section>
    <footer className="auth-footer">BUILDING BLOCKS <span>·</span> DEVELOPER PREVIEW</footer>
  </main>;
}

function SetupRequired({go}:{go:(p:string)=>void}) {
  return <main className="setup-page"><div className="setup-card"><span className="brand-mark"><Blocks size={20}/></span><div className="eyebrow">SETUP REQUIRED</div><h1>Almost there.</h1><p>The private workspace is built, but Neon Auth has not been connected yet. Add the developer environment settings before signing in.</p><button className="primary-button" onClick={()=>go("/auth")}>Return to sign in <ArrowRight size={16}/></button></div></main>;
}

function AppShell({children,path,go,user,signOut,mobileMenu,setMobileMenu,notify}:{
 children:ReactNode;path:string;go:(p:string)=>void;user:User;signOut:()=>Promise<void>;mobileMenu:boolean;setMobileMenu:(v:boolean)=>void;notify:(m:string)=>void;
}) {
 const nav=[{to:"/dashboard",label:"Overview",icon:LayoutDashboard},{to:"/workspace",label:"Workspace",icon:Code2},{to:"/activity",label:"Activity",icon:Activity}];
 return <div className="app-shell">
  <aside className={`sidebar ${mobileMenu?"sidebar--open":""}`}>
   <div className="sidebar-brand"><Brand onClick={()=>go("/dashboard")}/><button className="sidebar-close" onClick={()=>setMobileMenu(false)} aria-label="Close menu"><X size={18}/></button></div>
   <div className="workspace-switch"><span className="workspace-avatar"><Blocks size={16}/></span><span><b>Personal room</b><small>Developer space</small></span><ChevronDown size={15}/></div>
   <div className="nav-label">WORKSPACE</div>
   <nav className="side-nav">{nav.map(item=><button key={item.to} className={`nav-item ${path===item.to?"active":""}`} onClick={()=>{go(item.to);setMobileMenu(false)}}><item.icon size={17}/><span>{item.label}</span></button>)}</nav>
   <div className="nav-label nav-label--bottom">PREFERENCES</div>
   <nav className="side-nav"><button className={`nav-item ${path==="/settings"?"active":""}`} onClick={()=>{go("/settings");setMobileMenu(false)}}><Settings size={17}/><span>Settings</span></button><button className="nav-item" onClick={()=>notify("Help and support are coming soon.")}><CircleHelp size={17}/><span>Help & support</span></button></nav>
   <div className="sidebar-bottom"><div className="user-card"><div className="user-avatar">{(user.name||user.email||"D").slice(0,1).toUpperCase()}</div><span className="user-details"><b>{user.name||"Developer"}</b><small>{user.email||"Member account"}</small></span><button className="more-button" onClick={()=>void signOut()} aria-label="Sign out"><LogOut size={16}/></button></div><div className="sidebar-version">BUILDING BLOCKS <span>·</span> PRIVATE BETA</div></div>
  </aside>
  {mobileMenu&&<button className="mobile-scrim" onClick={()=>setMobileMenu(false)} aria-label="Close navigation"/>}
  <div className="main-column">
   <header className="topbar"><button className="mobile-menu-button" onClick={()=>setMobileMenu(true)} aria-label="Open navigation"><Menu size={20}/></button><div className="breadcrumbs"><span>Building Blocks</span><ChevronRight size={14}/><b>{nav.find(n=>n.to===path)?.label||"Settings"}</b></div><div className="topbar-actions"><span className="environment-pill"><i/> PRIVATE ENVIRONMENT</span><button className="icon-button" onClick={()=>notify("No new notifications.")} aria-label="Notifications"><Bell size={17}/></button><div className="topbar-avatar">{(user.name||user.email||"D").slice(0,1).toUpperCase()}</div></div></header>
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
 useEffect(()=>{
  let active=true;
  developerApi<{events:ActivityEvent[]}>("/api/dev/activity")
   .then(data=>{if(active)setRecentEvents((data.events??[]).slice(0,3));})
   .catch(()=>undefined)
   .finally(()=>{if(active)setRecentLoading(false);});
  return ()=>{active=false;};
 },[]);
 const firstName=(user.name||user.email?.split("@")[0]||"developer").split(/[ ._-]/)[0];
 return <div className="dashboard-page">
  <PageHeading eyebrow="YOUR SPACE" title={`Good to see you, ${firstName}.`} description="Your ideas, tools and experiments have a place to land." action={<button className="outline-button" onClick={()=>notify("Your workspace is ready for its first session.")}>Quick guide <ArrowRight size={14}/></button>}/>
  <section className="welcome-panel"><div className="welcome-content"><div className="welcome-tag"><Sparkles size={14}/> YOUR NEXT BUILD STARTS HERE</div><h2>Make room for<br/><em>what's next.</em></h2><p>Open your workspace, explore an idea and turn small experiments into something real.</p><button className="primary-button" onClick={()=>go("/workspace")}>Open workspace <ArrowRight size={16}/></button></div><div className="welcome-art" aria-hidden="true"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-cube cube-back"/><div className="art-cube cube-front"><Blocks size={48}/></div><span className="art-spark spark-a">✳</span><span className="art-spark spark-b">✦</span><span className="art-label">IDEAS IN MOTION</span></div></section>
  <div className="section-heading"><div><div className="eyebrow">AT A GLANCE</div><h2>Your room, at a glance</h2></div><span className="muted-meta">JUST YOU, FOR NOW</span></div>
  <div className="stats-grid"><StatCard icon={<Code2/>} label="Workspaces" value="01" detail="Your personal environment" tone="violet"/><StatCard icon={<Activity/>} label="Recent activity" value="—" detail="Activity will appear here" tone="mint"/><StatCard icon={<HardDrive/>} label="Storage" value="Ready" detail="Sandbox connection pending" tone="amber"/></div>
  <div className="dashboard-lower"><section className="panel"><div className="panel-heading"><div><h3>Recent activity</h3><p>Your latest work will show up here.</p></div><button className="subtle-link" onClick={()=>go("/activity")}>View all <ArrowRight size={14}/></button></div>{recentLoading?<div className="empty-activity"><span className="empty-icon"><Activity size={19}/></span><div><b>Loading activity…</b><p>Your latest workspace events are being fetched.</p></div></div>:recentEvents.length===0?<div className="empty-activity"><span className="empty-icon"><Activity size={19}/></span><div><b>A clean slate.</b><p>When you start building, your activity will appear here.</p></div></div>:<div className="dashboard-activity-list">{recentEvents.map(event=><div className="dashboard-activity-row" key={event.id}><span className="dashboard-activity-dot"/><div><b>{activityLabel(event.event_type)}</b><small>{event.project_name||event.workspace_name||"Personal room"}</small></div><time>{new Date(event.created_at).toLocaleDateString()}</time></div>)}</div>}</section><section className="panel shortcuts-panel"><div className="panel-heading"><div><h3>Quick actions</h3><p>Pick up where curiosity takes you.</p></div></div><Shortcut icon={<Code2/>} title="Open workspace" description="Editor, files and terminal" onClick={()=>go("/workspace")}/><Shortcut icon={<Plus/>} title="New project" description="Start something from scratch" onClick={()=>notify("Project creation is coming soon.")}/><Shortcut icon={<Settings/>} title="Preferences" description="Manage your account" onClick={()=>go("/settings")}/></section></div>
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
 const [projectId,setProjectId]=useState("");
 const [projectName,setProjectName]=useState("my-first-project");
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
   const initial=await developerApi<{workspaces:Array<{id:string;name:string}>}>("/api/dev/workspaces");
   let workspace=initial.workspaces?.[0];
   if(!workspace){
    const created=await developerApi<{workspace:{id:string;name:string}}>("/api/dev/workspaces",{
     method:"POST",body:JSON.stringify({name:"Personal room"})
    });
    workspace=created.workspace;
   }
   const projectData=await developerApi<{projects:Array<{id:string;workspace_id:string;name:string}>}>("/api/dev/projects");
   let project=projectData.projects?.find(item=>item.workspace_id===workspace?.id);
   if(!project){
    const created=await developerApi<{project:{id:string;workspace_id:string;name:string}}>("/api/dev/projects",{
     method:"POST",body:JSON.stringify({workspaceId:workspace.id,name:"my-first-project"})
    });
    project=created.project;
   }
   if(active){
    setProjectId(project.id);
    setProjectName(project.name);
    setStorageReady(true);
    setStorageError("");
   }
  })().catch(error=>{
   if(active){
    setStorageError(error instanceof Error?error.message:"Developer storage is not ready.");
    setStorageReady(false);
   }
  });
  return ()=>{active=false;};
 },[]);

 async function refreshFiles(sessionId:string){
  const query=new URLSearchParams({sessionId,action:"list",path:""});
  const data=await developerApi<{entries:Array<{path:string;name:string;type:string;size?:number}>}>(`/api/dev/sandboxes/files?${query.toString()}`);
  setFileEntries(data.entries??[]);
 }

 async function startEnvironment(){
  if(!projectId){notify(storageError||"Project storage is not ready yet.");return;}
  setSandboxBusy(true);
  try{
   const result=await developerApi<{session:{id:string;status:string;expires_at:string}}>("/api/dev/sandboxes",{
    method:"POST",body:JSON.stringify({projectId})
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
  <PageHeading eyebrow="THE WORKSHOP" title="Workspace" description="A focused place to write, run and see what you're making." action={<button className="primary-button" disabled={sandboxBusy||!storageReady} onClick={()=>void (connected?stopEnvironment():startEnvironment())}>{sandboxBusy?"Working…":connected?"Stop environment":"Start environment"} <ArrowRight size={15}/></button>}/>
  <div className="sandbox-status"><span className={`status-pulse ${connected?"mint":"amber"}`}/><div><b>{connected?"Sandbox running":storageReady?"Ready to start your environment":"Storage setup pending"}</b><small>{connected?"Your project is running in an isolated E2B sandbox.":storageError||"Your private project is being prepared."}</small></div><span className="status-chip">{connected?"CONNECTED":storageReady?"READY":"SETUP PENDING"}</span></div>
  <div className="workbench">
   <div className="workbench-toolbar"><div className="project-crumb"><FolderOpen size={16}/><b>{projectName}</b><ChevronDown size={14}/><span className="branch-pill">main</span></div><div className="workbench-toolbar-right"><span className="connection-label"><i/> {connected?"Connected":"Offline"}</span><button className="icon-button" onClick={()=>notify("Environment settings are managed server-side.")}><Settings size={16}/></button><button className="run-button" disabled={!connected||terminalBusy} onClick={()=>void runCommand()} title={connected?"Run terminal command":"Start E2B to enable execution"}><Play size={14}/> Run</button></div></div>
   <div className="workbench-body">
    {showFiles&&<aside className={`file-explorer ${showFiles?"mobile-open":""}`}><div className="explorer-heading"><span>EXPLORER</span><div><button onClick={()=>notify("Create files from the editor using the Save action after entering a path.")} aria-label="New file"><FilePlus2 size={15}/></button><button onClick={()=>setShowFiles(false)} aria-label="Hide explorer"><PanelLeftClose size={15}/></button></div></div><div className="tree-root"><div className="tree-folder"><ChevronDown size={14}/><Folder size={15}/><b>{projectName}</b></div>{fileEntries.length===0?<div className="tree-file">No files yet</div>:fileEntries.map(entry=>{
     const relative=entry.path.replace(/^\/workspace\/?/,"");
     const directory=entry.type==="dir"||entry.type==="directory";
     return <button key={entry.path} className={directory?"tree-folder tree-entry":"tree-file tree-entry"} onClick={()=>directory?notify("Open a directory by refreshing the file tree after navigation."):void openFile(entry.path)}><span>{directory?<Folder size={14}/>:<FileCode2 size={14}/>}</span>{entry.name||relative}</button>;
    })}</div><div className="explorer-footer"><HardDrive size={13}/> {connected?"E2B SANDBOX":"SANDBOX OFFLINE"}</div></aside>}
    <section className="editor-area"><div className="editor-tabs"><div className="editor-file-tab"><FileCode2 size={14}/>{selectedFile}<span className="unsaved-dot"/></div><button className="mobile-files-button" onClick={()=>setShowFiles(v=>!v)}><FolderOpen size={14}/> Files</button><div className="editor-tab-spacer"/>{connected&&<button className="text-button" onClick={()=>void saveFile()} disabled={fileBusy}>{fileBusy?"Saving…":"Save file"}</button>}{!showFiles&&<button className="icon-button" onClick={()=>setShowFiles(true)}><PanelLeftClose size={15}/></button>}<span className="language-tag">SOURCE</span></div><div className="editor-content"><div className="code-gutter">{code.split("\n").map((_,i)=><span key={i}>{i+1}</span>)}</div><textarea className="code-editor" spellCheck={false} value={code} onChange={e=>setCode(e.target.value)} aria-label="Code editor sample" disabled={!connected}/></div><div className="terminal-panel"><div className="terminal-heading"><div><Terminal size={14}/><b>TERMINAL</b><span>· /workspace</span></div><span className="terminal-offline">{connected?"CONNECTED":"NOT CONNECTED"}</span></div>{terminalOutput&&<pre className="terminal-message terminal-output">{terminalOutput}</pre>}<div className="terminal-input"><span>›</span><input disabled={!connected||terminalBusy} value={terminalCommand} onChange={e=>setTerminalCommand(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void runCommand();}} placeholder="Enter a command, e.g. npm run start"/><kbd onClick={()=>void runCommand()}>↵</kbd></div></div></section>
    <aside className="preview-area"><div className="preview-heading"><div><Monitor size={15}/><b>PREVIEW</b></div><div className="preview-tools"><input aria-label="Preview port" type="number" min="3000" max="9999" value={previewPort} onChange={e=>setPreviewPort(e.target.value)} disabled={!connected}/><button className="icon-button" onClick={()=>void openPreview()} disabled={!connected||previewBusy} aria-label="Open or refresh preview">{previewBusy?"…":"↻"}</button></div></div><div className="preview-canvas">{previewUrl?<iframe className="preview-frame" title="Sandbox application preview" src={previewUrl} sandbox="allow-scripts allow-forms allow-downloads" referrerPolicy="no-referrer"/>:<div className="preview-placeholder"><span className="preview-icon"><Monitor size={24}/></span><b>Your preview lives here.</b><p>Run a server in E2B, then open its port here.</p><span className="preview-waiting"><i/> {connected?"READY FOR PREVIEW":"WAITING FOR SERVER"}</span></div>}</div><div className="preview-footer"><span>PORT {previewPort}</span><span>{previewUrl?"PRIVATE HTTP PROXY":"NO PREVIEW"}</span></div></aside>
   </div>
   <div className="workbench-bottom"><span><i className={connected?"mint":"amber"}/> {connected?"Sandbox connected":"Sandbox disconnected"}</span><span>UTF-8 <i>·</i> Source <i>·</i> {connected?"E2B session active":"No active session"}</span></div>
  </div>
  <div className="workspace-note"><Sparkles size={15}/><span><b>{connected?"Your isolated environment is running.":"Your workspace is connected to its backend."}</b> Projects and files use Neon-backed ownership checks. HTTP previews use short-lived private tickets; WebSocket/HMR support and live integration testing remain pending.</span></div>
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
 workspace_name?: string | null;
 project_name?: string | null;
};

function activityLabel(eventType:string) {
 const labels:Record<string,string> = {
  "sandbox.started":"Started a sandbox",
  "sandbox.stopped":"Stopped a sandbox",
  "sandbox.command.completed":"Ran a terminal command",
  "sandbox.file.updated":"Saved a workspace file",
  "project.created":"Created a project",
  "workspace.created":"Created a workspace",
 };
 return labels[eventType] || eventType.replace(/[._]/g," ").replace(/\b\w/g,c=>c.toUpperCase());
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
  <PageHeading eyebrow="YOUR HISTORY" title="Activity" description="A timeline of the things you make and the work you do."/>
  <div className="panel activity-feed-panel">
   {loading?<div className="activity-state">Loading your activity…</div>:
    error?<div className="activity-state activity-error">{error}</div>:
    events.length===0?<div className="empty-page-panel"><span className="empty-icon"><Activity size={20}/></span><h3>Nothing to show yet.</h3><p>Your workspace sessions, project changes and recent actions will appear here.</p></div>:
    <div className="activity-feed">{events.map(event=><div className="activity-feed-row" key={event.id}>
      <span className="activity-feed-icon"><Activity size={16}/></span>
      <div className="activity-feed-copy"><b>{activityLabel(event.event_type)}</b><small>{[event.project_name,event.workspace_name].filter(Boolean).join(" · ")||"Personal room"}</small></div>
      <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
     </div>)}</div>}
  </div>
 </div>;
}
function SettingsPage({user,notify}:{user:User;notify:(m:string)=>void}) {
 return <div className="simple-page"><PageHeading eyebrow="YOUR ACCOUNT" title="Settings" description="A few details about your private developer space."/><div className="settings-grid"><section className="panel settings-panel"><div className="panel-heading"><div><h3>Account</h3><p>Your signed-in identity.</p></div><ShieldCheck size={18}/></div><div className="account-row"><div className="user-avatar large">{(user.name||user.email||"D").slice(0,1).toUpperCase()}</div><div><b>{user.name||"Developer"}</b><small>{user.email}</small></div></div><div className="settings-divider"/><div className="settings-line"><span>Authentication</span><b>Neon Auth</b></div><div className="settings-line"><span>Registration</span><b>Invite only</b></div></section><section className="panel settings-panel"><div className="panel-heading"><div><h3>Environment</h3><p>Connected services and runtime.</p></div></div><div className="settings-line"><span>Database</span><b className="pending-text">Neon · Pending</b></div><div className="settings-line"><span>Execution</span><b className="pending-text">E2B · Pending</b></div><div className="settings-line"><span>Repository</span><b className="pending-text">GitHub · Pending</b></div><button className="outline-button settings-action" onClick={()=>notify("Integration settings will be enabled after the service connections are configured.")}>Manage connections <ArrowRight size={15}/></button></section></div></div>;
}
