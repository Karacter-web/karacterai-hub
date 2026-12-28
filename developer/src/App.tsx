import { Blocks } from "lucide-react";

/** @deprecated The standalone developer SPA has been retired. Building Blocks now lives in the main Karacter Hub application. */
export default function App() {
  return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
    <div><Blocks size={32} /><h1>Building Blocks has moved</h1><p>Open the integrated Building Blocks experience from the main Karacter Hub application.</p><a href="https://karacterhub.xyz/building-blocks/dashboard">Open Karacter Hub</a></div>
  </main>;
}
