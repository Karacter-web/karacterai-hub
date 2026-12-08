import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [
    tanstackStart(),
    nitro({
      preset: "vercel",
      // Keep the existing Nitro WebSocket capability used by the voice runtime.
      // The installed Nitro beta's declaration does not yet expose this field.
      features: { websocket: true },
    } as import("nitro/types").NitroConfig & {
      features: { websocket: boolean };
    }),
    viteReact(),
    tailwindcss(),
    tsconfigPaths(),
  ],
});
