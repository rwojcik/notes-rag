import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  main: {
    build: {
      externalizeDeps: false,
      commonjsOptions: { ignore: ["pg-native"] },
      rollupOptions: { external: ["electron"] },
    },
  },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: { plugins: [react(), tailwind()] },
});
