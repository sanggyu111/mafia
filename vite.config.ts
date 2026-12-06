import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages는 사이트가 /레포이름/ 아래에 놓이므로 상대 경로로 빌드한다
  base: './',
  plugins: [react()],
})
