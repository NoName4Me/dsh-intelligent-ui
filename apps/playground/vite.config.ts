import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@dsh-iui/core/styles.css': resolve(__dirname, '../../packages/core/src/styles.css'),
      '@dsh-iui/core': resolve(__dirname, '../../packages/core/src/index.ts'),
      '@dsh-iui/pack-general': resolve(__dirname, '../../packages/pack-general/src/index.tsx'),
      '@dsh-iui/pack-bi/styles.css': resolve(__dirname, '../../packages/pack-bi/src/styles.css'),
      '@dsh-iui/pack-bi': resolve(__dirname, '../../packages/pack-bi/src/index.tsx'),
      '@dsh-iui/pack-devops/styles.css': resolve(__dirname, '../../packages/pack-devops/src/styles.css'),
      '@dsh-iui/pack-devops': resolve(__dirname, '../../packages/pack-devops/src/index.tsx'),
    },
  },
  server: {
    port: 5178,
  },
})
