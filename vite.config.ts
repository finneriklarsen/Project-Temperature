import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the same build works on a web host, inside Capacitor and in the preview frame.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
});
