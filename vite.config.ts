import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './', // relative asset paths, so the build works under /HowToKaizen/ on GitHub Pages and anywhere else
})
