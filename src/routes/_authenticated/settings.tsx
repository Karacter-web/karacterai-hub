import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, Bell, Check, ChevronRight,
  CircleHelp, Cloud, CreditCard, Database, FileAudio, FileImage, FileText,
  Fingerprint, HardDrive, KeyRound, Laptop, LockKeyhole, LogOut, MessageSquare,
  Mic2, Monitor, Moon, MoreHorizontal, Plus, Search, Shield, ShieldCheck,
  Sparkles, Smartphone, Sun, Trash2, UserRound, Users, Volume2, Wifi,
} from "lucide-react";
import { useMemo, useState } from "react";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings | Karacter Hub" },
      { name: "description", content: "Manage your Karacter Hub account, preferences, security and memory." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: SettingsPage,
});

type Section = "profile" | "preferences" | "security" | "billing" | "memory" | "advanced" | "delete";
type MemoryKind = "All" | "Conversations" | "Notes" | "Documents" | "Media" | "Voice";

const sections: { id: Section; label: string; description: string; icon: typeof UserRound }[] = [
  { id: "profile", label: "Profile", description: "Your identity and personal details", icon: UserRound },
  { id: "preferences", label: "Preferences", description: "How Karacter works for you", icon: SlidersIcon },
  { id: "security", label: "Security", description: "Access, sessions and protection", icon: ShieldCheck },
  { id: "billing", label: "Billing", description: "Plan, usage and payments", icon: CreditCard },
  { id: "memory", label: "Memory", description: "Your personal knowledge space", icon: Database },
  { id: "advanced", label: "Advanced", description: "Additional controls and tools", icon: MoreHorizontal },
  { id: "delete", label: "Delete account", description: "Pause or permanently remove your account", icon: Trash2 },
];

function SlidersIcon(props: React.ComponentProps<typeof Activity>) {
  return <Activity {...props} />;
}

const memoryItems = [
  { id: "m1", title: "Product direction and roadmap", detail: "Conversation · Yesterday", kind: "Conversations" as MemoryKind, size: "184 KB", icon: MessageSquare },
  { id: "m2", title: "Brand voice reference", detail: "Note · 2 days ago", kind: "Notes" as MemoryKind, size: "12 KB", icon: FileText },
  { id: "m3", title: "Q4 planning brief.pdf", detail: "Document · 3 days ago", kind: "Documents" as MemoryKind, size: "2.4 MB", icon: FileText },
  { id: "m4", title: "Workspace inspiration", detail: "Image · 4 days ago", kind: "Media" as MemoryKind, size: "1.8 MB", icon: FileImage },
  { id: "m5", title: "Voice note — new ideas", detail: "Audio · 5 days ago", kind: "Voice" as MemoryKind, size: "640 KB", icon: FileAudio },
  { id: "m6", title: "Research notes and decisions", detail: "Conversation · 6 days ago", kind: "Conversations" as MemoryKind, size: "96 KB", icon: MessageSquare },
];

function SettingsPage() {
  const { displayName, email } = Route.useRouteContext();
  const [active, setActive] = useState<Section>("memory");
  const [name, setName] = useState(displayName);
  const [username, setUsername] = useState("karacter-user");
  const [bio, setBio] = useState("Building, learning and making things happen.");
  const [language, setLanguage] = useState("English");
  const [theme, setTheme] = useState("System");
  const [memoryFilter, setMemoryFilter] = useState<MemoryKind>("All");
  const [memorySearch, setMemorySearch] = useState("");
  const [notes, setNotes] = useState(memoryItems);
  const [newNote, setNewNote] = useState("");
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [saved, setSaved] = useState(false);
  const [toggles, setToggles] = useState({ productUpdates: true, reminders: true, voice: true, location: false, compression: true, localFirst: true, sync: true });
  const [notice, setNotice] = useState("");

  const filteredItems = useMemo(() => notes.filter((item) =>
    (memoryFilter === "All" || item.kind === memoryFilter) &&
    (item.title.toLowerCase().includes(memorySearch.toLowerCase()) || item.detail.toLowerCase().includes(memorySearch.toLowerCase()))
  ), [notes, memoryFilter, memorySearch]);

  function toggle(key: keyof typeof toggles) {
    setToggles((current) => ({ ...current, [key]: !current[key] }));
  }

  function saveProfile() {
    setSaved(true);
    setNotice("Preview only — profile changes are stored in this prototype, not your account.");
    window.setTimeout(() => setSaved(false), 2200);
  }

  function addNote() {
    if (!newNote.trim()) return;
    setNotes((items) => [{ id: crypto.randomUUID(), title: newNote.trim(), detail: "Note · Just now", kind: "Notes", size: "1 KB", icon: FileText }, ...items]);
    setNewNote("");
    setShowNoteInput(false);
    setMemoryFilter("All");
    setNotice("Sample note added to this local prototype.");
  }

  const activeSection = sections.find((item) => item.id === active) ?? sections[4];

  return (
    <main className="min-h-screen bg-[#f7f8fa] text-slate-900 dark:bg-[#101318] dark:text-slate-100">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-7 lg:px-10 lg:py-8">
        <header className="mb-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link to="/chat" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" aria-label="Back to chat">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <p className="text-[10px] font-semibold tracking-[.22em] text-emerald-700 dark:text-emerald-400">KARACTER HUB</p>
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Settings</h1>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 sm:flex dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Account workspace
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-6">
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-emerald-700 to-teal-500 text-sm font-semibold text-white">{(name.trim()[0] || "K").toUpperCase()}</div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{name || "Karacter user"}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{email}</p>
              </div>
            </div>
            <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
              {sections.map((item) => {
                const Icon = item.icon;
                const selected = active === item.id;
                return (
                  <button key={item.id} type="button" onClick={() => { setActive(item.id); setNotice(""); }} className={`group flex min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-left transition ${selected ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-900" : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
                    <Icon className={`h-[18px] w-[18px] shrink-0 ${selected ? "text-emerald-700 dark:text-emerald-400" : "text-slate-400"}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold">{item.label}</span>
                      <span className="hidden truncate text-[10px] text-slate-400 xl:block">{item.description}</span>
                    </span>
                    {selected && <ChevronRight className="hidden h-4 w-4 shrink-0 lg:block" />}
                  </button>
                );
              })}
            </nav>
            <div className="mt-4 hidden border-t border-slate-100 px-2 pt-4 lg:block dark:border-slate-800">
              <Link to="/chat" className="flex items-center gap-2 text-xs font-medium text-slate-500 transition hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-300"><ArrowLeft className="h-3.5 w-3.5" /> Back to conversations</Link>
            </div>
          </aside>

          <section className="min-w-0">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="mb-1 text-[10px] font-semibold tracking-[.2em] text-emerald-700 dark:text-emerald-400">ACCOUNT CONTROL</p>
                <h2 className="text-2xl font-semibold tracking-tight">{activeSection.label}</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{activeSection.description}</p>
              </div>
              {active === "profile" && <button onClick={saveProfile} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-700 dark:bg-emerald-600 dark:hover:bg-emerald-500">{saved ? "Saved" : "Save changes"}</button>}
            </div>

            {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">{notice}</div>}

            {active === "memory" && (
              <div className="space-y-5">
                <div className="relative overflow-hidden rounded-2xl bg-[#142d27] p-5 text-white shadow-sm sm:p-7">
                  <div className="pointer-events-none absolute -right-8 -top-16 h-64 w-64 rounded-full border border-emerald-300/10" />
                  <div className="pointer-events-none absolute -right-2 -top-10 h-48 w-48 rounded-full border border-emerald-300/10" />
                  <div className="relative grid gap-6 md:grid-cols-[1.15fr_.85fr] md:items-center">
                    <div>
                      <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[10px] font-semibold tracking-[.16em] text-emerald-200"><Sparkles className="h-3.5 w-3.5" /> YOUR PERSONAL MEMORY</div>
                      <h3 className="max-w-lg text-2xl font-semibold leading-tight sm:text-3xl">A memory that belongs to you.</h3>
                      <p className="mt-3 max-w-lg text-sm leading-6 text-emerald-50/75">Your conversations, notes, files and moments — organised into a private knowledge space that helps Karacter understand your context over time.</p>
                      <div className="mt-5 flex flex-wrap gap-2">
                        <span className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[11px] text-emerald-50"><LockKeyhole className="mr-1.5 inline h-3.5 w-3.5" /> Client-side encryption design</span>
                        <span className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[11px] text-emerald-50"><HardDrive className="mr-1.5 inline h-3.5 w-3.5" /> Local-first storage</span>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-white/[.06] p-4 backdrop-blur-sm">
                      <div className="flex items-center justify-between text-xs text-emerald-100/80"><span>Local memory capacity</span><span>Preview target</span></div>
                      <div className="mt-3 flex items-end gap-2"><span className="text-4xl font-semibold tracking-tight">300</span><span className="pb-1 text-sm text-emerald-100/70">MB target</span></div>
                      <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full w-[18%] rounded-full bg-emerald-300" /></div>
                      <div className="mt-2 flex justify-between text-[10px] text-emerald-100/65"><span>54 MB sample data</span><span>18% used</span></div>
                      <div className="mt-4 grid grid-cols-2 gap-2">
                        <div className="rounded-xl bg-black/15 p-3"><p className="text-[10px] text-emerald-100/60">Items stored</p><p className="mt-1 text-lg font-semibold">128</p></div>
                        <div className="rounded-xl bg-black/15 p-3"><p className="text-[10px] text-emerald-100/60">Last sync</p><p className="mt-1 text-lg font-semibold">Just now</p></div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Metric icon={MessageSquare} label="Conversations" value="42" note="Personal context" />
                  <Metric icon={FileText} label="Documents & notes" value="31" note="Knowledge captured" />
                  <Metric icon={FileImage} label="Media & voice" value="55" note="Your moments" />
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h3 className="text-base font-semibold">Your memory library</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Browse and manage the information you choose to keep.</p></div>
                    <button onClick={() => setShowNoteInput((value) => !value)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-800"><Plus className="h-4 w-4" /> Add a note</button>
                  </div>
                  {showNoteInput && <div className="mt-4 flex flex-col gap-2 sm:flex-row"><input autoFocus value={newNote} onChange={(event) => setNewNote(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") addNote(); }} placeholder="Write a memory note..." className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800" /><button onClick={addNote} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white dark:bg-emerald-700">Save note</button></div>}
                  <div className="mt-4 flex flex-col gap-3 md:flex-row">
                    <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={memorySearch} onChange={(event) => setMemorySearch(event.target.value)} placeholder="Search your memory..." className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800" /></div>
                    <div className="flex gap-1 overflow-x-auto pb-1">{(["All", "Conversations", "Notes", "Documents", "Media", "Voice"] as MemoryKind[]).map((kind) => <button key={kind} onClick={() => setMemoryFilter(kind)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-[10px] font-semibold transition ${memoryFilter === kind ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "bg-slate-50 text-slate-500 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-400"}`}>{kind}</button>)}</div>
                  </div>
                  <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredItems.map((item) => { const Icon = item.icon; return <div key={item.id} className="flex items-center gap-3 py-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"><Icon className="h-4 w-4" /></div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{item.title}</p><p className="mt-1 text-[10px] text-slate-400">{item.detail}</p></div><span className="hidden text-[10px] text-slate-400 sm:block">{item.size}</span><button aria-label={`More options for ${item.title}`} onClick={() => setNotice("Item actions will be connected to the encrypted memory service after the prototype is approved.")} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><MoreHorizontal className="h-4 w-4" /></button></div>; })}
                    {filteredItems.length === 0 && <p className="py-8 text-center text-xs text-slate-400">No memory items match this search.</p>}
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-3 text-[10px] text-slate-400 dark:border-slate-800"><span>Showing {filteredItems.length} sample items</span><button onClick={() => { setMemoryFilter("All"); setMemorySearch(""); }} className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">Clear filters</button></div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /><h3 className="text-sm font-semibold">Privacy & encryption</h3></div>
                    <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">The intended design encrypts content on your device before cloud sync. Only your authenticated devices should hold the ability to decrypt your personal memory.</p>
                    <div className="mt-4 space-y-3"><ToggleRow label="Local-first storage" description="Keep a device copy for fast access" value={toggles.localFirst} onChange={() => toggle("localFirst")} /><ToggleRow label="Encrypted cloud sync" description="Sync encrypted payloads between devices" value={toggles.sync} onChange={() => toggle("sync")} /></div>
                    <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Prototype status: encryption and sync are design concepts, not active security guarantees.</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center gap-2"><Activity className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /><h3 className="text-sm font-semibold">Memory lifecycle</h3></div>
                    <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">Older items are compressed after seven days to reduce storage use. Compression preserves information; it does not automatically delete your memories.</p>
                    <div className="mt-4"><ToggleRow label="Automatic compression" description="Compress eligible items after 7 days" value={toggles.compression} onChange={() => toggle("compression")} /></div>
                    <div className="mt-4 rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><div className="flex justify-between text-[10px]"><span className="text-slate-500">Next compression cycle</span><span className="font-semibold">In 2 days</span></div><div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full w-2/3 rounded-full bg-emerald-600" /></div></div>
                  </div>
                </div>
              </div>
            )}

            {active === "profile" && <Panel><div className="flex flex-wrap items-center gap-4 border-b border-slate-100 pb-5 dark:border-slate-800"><div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-700 to-teal-500 text-xl font-semibold text-white">{(name.trim()[0] || "K").toUpperCase()}</div><div><p className="text-sm font-semibold">Profile identity</p><p className="mt-1 text-xs text-slate-500">Your account identity across Karacter Hub.</p><button onClick={() => setNotice("Avatar uploads will be enabled when profile storage is implemented.")} className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">Change avatar</button></div></div><div className="grid gap-4 pt-5 sm:grid-cols-2"><Field label="Display name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Username"><input value={username} onChange={(e) => setUsername(e.target.value)} /></Field><Field label="Email address"><input value={email} disabled /></Field><Field label="Preferred language"><select value={language} onChange={(e) => setLanguage(e.target.value)}><option>English</option><option>Nigerian Pidgin</option><option>Yoruba</option><option>Igbo</option><option>Hausa</option></select></Field><div className="sm:col-span-2"><Field label="About you"><textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} /></Field></div></div><p className="mt-4 text-[10px] text-slate-400">Changes are local to this prototype and are not saved to your account.</p></Panel>}

            {active === "preferences" && <Panel><div className="space-y-5"><div className="grid gap-4 sm:grid-cols-2"><Field label="Interface language"><select value={language} onChange={(e) => setLanguage(e.target.value)}><option>English</option><option>Nigerian Pidgin</option><option>Yoruba</option><option>Igbo</option><option>Hausa</option></select></Field><Field label="Appearance"><select value={theme} onChange={(e) => setTheme(e.target.value)}><option>System</option><option>Light</option><option>Dark</option></select></Field></div><div className="divide-y divide-slate-100 dark:divide-slate-800"><ToggleRow label="Product updates" description="New features and important product announcements" value={toggles.productUpdates} onChange={() => toggle("productUpdates")} /><ToggleRow label="Reminders and notifications" description="Updates for tasks and scheduled reminders" value={toggles.reminders} onChange={() => toggle("reminders")} /><ToggleRow label="Voice interactions" description="Allow voice mode and spoken responses" value={toggles.voice} onChange={() => toggle("voice")} /><ToggleRow label="Location-aware assistance" description="Use location when a feature explicitly needs it" value={toggles.location} onChange={() => toggle("location")} /></div></div></Panel>}

            {active === "security" && <div className="space-y-4"><Panel><div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"><Shield className="h-5 w-5" /></div><div><h3 className="text-sm font-semibold">Account protection</h3><p className="mt-1 text-xs text-slate-500">Security controls for your sign-in and active devices.</p></div></div><div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800"><SecurityRow icon={KeyRound} title="Password" detail="Last updated information unavailable" action="Reset password" onClick={() => setNotice("Password reset will use the existing Supabase Auth recovery flow.")} /><SecurityRow icon={Fingerprint} title="Multi-factor authentication" detail="Add another layer to your account" action="Set up MFA" onClick={() => setNotice("MFA setup will be connected to Supabase Auth.")} /></div></Panel><Panel><h3 className="text-sm font-semibold">Active sessions</h3><p className="mt-1 text-xs text-slate-500">Illustrative session list — live session management is not connected.</p><div className="mt-4 space-y-3"><Session icon={Laptop} name="This device" detail="Current session · Browser" current /><Session icon={Smartphone} name="Mobile device" detail="Last active · 2 days ago" /><Session icon={Monitor} name="Other browser" detail="Last active · 6 days ago" /></div><button onClick={() => setNotice("Session revocation will be implemented through the server-managed session layer.")} className="mt-4 text-xs font-semibold text-rose-600">Sign out other sessions</button></Panel></div>}

            {active === "billing" && <div className="space-y-4"><div className="rounded-2xl bg-gradient-to-br from-[#1b342d] to-[#285647] p-6 text-white"><div className="flex items-center justify-between"><span className="text-xs font-semibold tracking-widest text-emerald-200">CURRENT PLAN</span><span className="rounded-full bg-white/10 px-3 py-1 text-[10px]">Preview</span></div><div className="mt-4 flex items-end gap-2"><h3 className="text-3xl font-semibold">Personal</h3><span className="pb-1 text-xs text-emerald-100/70">Free tier</span></div><p className="mt-2 max-w-md text-xs leading-5 text-emerald-50/75">Your account plan and usage overview. No payment provider or subscription is connected in this prototype.</p><div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3"><Usage label="Messages this month" value="284" /><Usage label="AI tokens" value="1.24M" /><Usage label="Memory used" value="54 MB" /></div></div><Panel><div className="flex items-center justify-between"><div><h3 className="text-sm font-semibold">Usage overview</h3><p className="mt-1 text-xs text-slate-500">Sample usage data for layout review.</p></div><span className="text-[10px] text-slate-400">Last 30 days</span></div><div className="mt-6 flex h-36 items-end gap-2">{[35,48,42,66,53,78,61,88,57,72,46,64,82,58,74,92,68,53,77,62,84,48,69,80,56,72,91,63].map((height,index)=><div key={index} className="flex-1 rounded-t-sm bg-emerald-600/80" style={{height: `${height}%`}} />)}</div><div className="mt-3 flex justify-between text-[10px] text-slate-400"><span>30 days ago</span><span>Today</span></div></Panel><Panel><h3 className="text-sm font-semibold">Payment method</h3><p className="mt-1 text-xs text-slate-500">Payment gateway integration is not enabled.</p><button onClick={() => setNotice("Payment methods will be introduced only after billing requirements and provider selection are approved.")} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-slate-700"><Plus className="h-3.5 w-3.5" /> Add payment method</button></Panel></div>}

            {active === "advanced" && <Panel><div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700"><MoreHorizontal className="mx-auto h-7 w-7 text-slate-400" /><h3 className="mt-3 text-sm font-semibold">More controls are on the way</h3><p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-slate-500">Advanced workspace controls will appear here as Karacter Hub grows. This section is intentionally reserved for future capabilities.</p></div><div className="mt-5 space-y-3"><SecurityRow icon={Cloud} title="Data export" detail="Download a copy of your account data" action="Coming soon" /><SecurityRow icon={Wifi} title="Connected applications" detail="Manage trusted integrations" action="Coming soon" /><SecurityRow icon={CircleHelp} title="Developer options" detail="Advanced tools and diagnostics" action="Coming soon" /></div></Panel>}

            {active === "delete" && <div className="space-y-4"><Panel><div className="flex items-center gap-3"><div className="rounded-xl bg-amber-50 p-3 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"><PauseIcon /></div><div><h3 className="text-sm font-semibold">Temporarily disable account</h3><p className="mt-1 text-xs text-slate-500">Pause access without permanently deleting your data.</p></div></div><button onClick={() => setNotice("Account deactivation is a planned workflow and has not been enabled.")} className="mt-4 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold dark:border-slate-700">Review deactivation</button></Panel><Panel><div className="flex items-center gap-3"><div className="rounded-xl bg-slate-100 p-3 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><RefreshIcon /></div><div><h3 className="text-sm font-semibold">Reset account data</h3><p className="mt-1 text-xs text-slate-500">A controlled reset flow for selected account data.</p></div></div><button onClick={() => setNotice("Account reset requires a reviewed data-retention and recovery flow.")} className="mt-4 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold dark:border-slate-700">Review reset options</button></Panel><div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/30"><div className="flex items-center gap-3 text-rose-800 dark:text-rose-300"><Trash2 className="h-5 w-5" /><h3 className="text-sm font-semibold">Permanently delete account</h3></div><p className="mt-2 text-xs leading-5 text-rose-800/80 dark:text-rose-200/70">Permanent deletion would remove account data, memory, conversations and associated files, subject to legal and billing retention requirements. This destructive action is disabled in the prototype.</p><button disabled className="mt-4 cursor-not-allowed rounded-xl bg-rose-300 px-4 py-2.5 text-xs font-semibold text-white opacity-70">Delete account — unavailable in preview</button></div></div>}
          </section>
        </div>
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-[10px] text-slate-400 dark:border-slate-800"><span>Karacter Hub · Settings preview</span><span>Prototype data only · No account changes are saved</span></footer>
      </div>
    </main>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">{children}</div>;
}
function Metric({ icon: Icon, label, value, note }: { icon: typeof Activity; label: string; value: string; note: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between"><span className="text-[11px] font-medium text-slate-500">{label}</span><Icon className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /></div><p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p><p className="mt-1 text-[10px] text-slate-400">{note}</p></div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">{label}<div className="mt-2 [&_input]:w-full [&_input]:rounded-xl [&_input]:border [&_input]:border-slate-200 [&_input]:bg-slate-50 [&_input]:px-3 [&_input]:py-2.5 [&_input]:text-xs [&_input]:font-normal [&_input]:text-slate-800 [&_input]:outline-none [&_input]:focus:border-emerald-500 [&_input]:disabled:opacity-60 [&_select]:w-full [&_select]:rounded-xl [&_select]:border [&_select]:border-slate-200 [&_select]:bg-slate-50 [&_select]:px-3 [&_select]:py-2.5 [&_select]:text-xs [&_textarea]:w-full [&_textarea]:rounded-xl [&_textarea]:border [&_textarea]:border-slate-200 [&_textarea]:bg-slate-50 [&_textarea]:px-3 [&_textarea]:py-2.5 [&_textarea]:text-xs [&_textarea]:font-normal [&_textarea]:outline-none [&_textarea]:focus:border-emerald-500 dark:[&_input]:border-slate-700 dark:[&_input]:bg-slate-800 dark:[&_input]:text-slate-100 dark:[&_select]:border-slate-700 dark:[&_select]:bg-slate-800 dark:[&_textarea]:border-slate-700 dark:[&_textarea]:bg-slate-800">{children}</div></label>;
}
function ToggleRow({ label, description, value, onChange }: { label: string; description: string; value: boolean; onChange: () => void }) {
  return <div className="flex items-center justify-between gap-4 py-3"><div><p className="text-xs font-semibold">{label}</p><p className="mt-1 text-[10px] text-slate-500">{description}</p></div><button type="button" role="switch" aria-checked={value} onClick={onChange} className={`relative h-6 w-11 shrink-0 rounded-full transition ${value ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${value ? "left-6" : "left-1"}`} /></button></div>;
}
function SecurityRow({ icon: Icon, title, detail, action, onClick }: { icon: typeof Activity; title: string; detail: string; action: string; onClick?: () => void }) {
  return <div className="flex items-center gap-3 py-3"><Icon className="h-4 w-4 shrink-0 text-slate-400" /><div className="min-w-0 flex-1"><p className="text-xs font-semibold">{title}</p><p className="mt-1 text-[10px] text-slate-500">{detail}</p></div><button onClick={onClick} className="shrink-0 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">{action}</button></div>;
}
function Session({ icon: Icon, name, detail, current = false }: { icon: typeof Laptop; name: string; detail: string; current?: boolean }) {
  return <div className="flex items-center gap-3"><div className="rounded-lg bg-slate-100 p-2 dark:bg-slate-800"><Icon className="h-4 w-4 text-slate-500" /></div><div className="min-w-0 flex-1"><p className="text-xs font-semibold">{name}</p><p className="text-[10px] text-slate-500">{detail}</p></div>{current && <span className="rounded-full bg-emerald-50 px-2 py-1 text-[9px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">Current</span>}</div>;
}
function Usage({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-white/10 p-3"><p className="text-[10px] text-emerald-100/65">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p></div>;
}
function PauseIcon() { return <Activity className="h-5 w-5" />; }
function RefreshIcon() { return <ArrowDownToLine className="h-5 w-5" />; }
