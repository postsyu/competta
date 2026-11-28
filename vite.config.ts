import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Cloudflare Pages では独自ドメインの直下（https://golfcompetta.com/）で公開する
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: { port: 5173, strictPort: true },
});
