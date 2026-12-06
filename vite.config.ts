import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist/client', target: 'es2022', sourcemap: true },
  server: { host: '0.0.0.0', fs: { deny: ['.env', '.env.*', '.amap.env', '*.{crt,pem}', '**/.git/**'] } },
});
