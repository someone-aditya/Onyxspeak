import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  root: path.resolve(__dirname, "src/renderer"),
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    dedupe: ["react", "react-dom", "three", "lucide-react"],
    alias: [
      { find: "@shared", replacement: path.resolve(__dirname, "../shared") },
      { find: "@desktop", replacement: path.resolve(__dirname, "src") },
      { find: /^react$/, replacement: path.resolve(__dirname, "node_modules/react") },
      {
        find: /^react\/jsx-runtime$/,
        replacement: path.resolve(__dirname, "node_modules/react/jsx-runtime"),
      },
      {
        find: /^react\/jsx-dev-runtime$/,
        replacement: path.resolve(__dirname, "node_modules/react/jsx-dev-runtime"),
      },
      { find: /^react-dom$/, replacement: path.resolve(__dirname, "node_modules/react-dom") },
      {
        find: /^react-dom\/client$/,
        replacement: path.resolve(__dirname, "node_modules/react-dom/client"),
      },
      { find: /^three$/, replacement: path.resolve(__dirname, "node_modules/three") },
      {
        find: /^three\/addons\/(.+)$/,
        replacement: path.resolve(__dirname, "node_modules/three/examples/jsm/$1"),
      },
      { find: /^lucide-react$/, replacement: path.resolve(__dirname, "node_modules/lucide-react") },
    ],
  },
  build: {
    outDir: path.resolve(__dirname, "dist"),
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: "vendor-motion",
              test: /node_modules[\\/]framer-motion[\\/]/,
            },
            {
              name: "vendor-icons",
              test: /node_modules[\\/]lucide-react[\\/]/,
            },
            {
              name: "vendor-three",
              test: /node_modules[\\/]three[\\/]/,
            },
          ],
        },
      },
    },
  },
});
