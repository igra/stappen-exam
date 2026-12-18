import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' => relative asset URLs, so the build works on GitHub Pages
// (project sub-path), Vercel and Cloudflare Pages without changes.
export default defineConfig({
  base: './',
  plugins: [react()],
})
