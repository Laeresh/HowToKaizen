import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { license: { fileName: 'THIRD-PARTY-LICENSES.txt' } }, // MIT notices of bundled JS (React); fonts: public/FONT-LICENSES.txt // relative asset paths, so the build works under /HowToKaizen/ on GitHub Pages and anywhere else
})
