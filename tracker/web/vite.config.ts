import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The browser calls /api on its own origin and Vite forwards it to the API,
    // so the API needs no CORS setup in development.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
