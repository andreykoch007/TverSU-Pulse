import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
const at = (p) => path.resolve(import.meta.dirname, p);
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'copy-src-assets', apply: 'build',
    closeBundle() { fs.cpSync(at('src/assets'), at('dist/src/assets'), { recursive: true }); },
  }],
  resolve: { alias: { 'firebase/firestore': at('src/native/firestore.ts'), 'firebase/auth': at('src/native/auth.ts') } },
  build: { target: 'chrome100', chunkSizeWarningLimit: 3000 },
});
