import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The app is served by Express at /app. In `npm run dev` (port 5173) API calls go to the Express server on 3000.
const api = ['/auth', '/users', '/doctors', '/shops', '/patients', '/phones', '/notifications', '/requests',
  '/inventory', '/referrals', '/medicines', '/generics', '/health', '/status'];

export default defineConfig({
  base: '/app/',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: Object.fromEntries(api.map((p) => [p, 'http://localhost:3000'])),
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
