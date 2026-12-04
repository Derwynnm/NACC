import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import dotenv from 'dotenv';

// Load root .env so frontend can access APP_NAME etc. at build time
const rootEnv = dotenv.config({ path: path.resolve(__dirname, '../.env') }).parsed || {};

const apiPort = process.env.API_PORT || rootEnv.API_PORT || '3001';
const proxy = {
  '/api': { target: `http://127.0.0.1:${apiPort}` },
  '/socket.io': { target: `http://127.0.0.1:${apiPort}`, ws: true },
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // Inject app branding as compile-time constants (accessible as __APP_NAME__ etc.)
  define: {
    __APP_NAME__: JSON.stringify(rootEnv.APP_NAME || 'Network Automation Control Center'),
    __APP_SHORT_NAME__: JSON.stringify(rootEnv.APP_SHORT_NAME || 'NACC'),
    __APP_DESCRIPTION__: JSON.stringify(rootEnv.APP_DESCRIPTION || 'Network infrastructure management and monitoring'),
  },
  server: { port: 5173, host: '127.0.0.1', proxy },
  preview: { port: 5173, host: '127.0.0.1', proxy, allowedHosts: process.env.NACC_PREVIEW_HOST ? [process.env.NACC_PREVIEW_HOST] : [] },
});
