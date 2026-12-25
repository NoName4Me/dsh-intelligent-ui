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
      '@dsh-iui/viz/styles.css': resolve(__dirname, '../../packages/viz/src/styles.css'),
      '@dsh-iui/viz': resolve(__dirname, '../../packages/viz/src/index.ts'),
      '@dsh-iui/pack-general': resolve(__dirname, '../../packages/pack-general/src/index.tsx'),
      '@dsh-iui/pack-bi/styles.css': resolve(__dirname, '../../packages/pack-bi/src/styles.css'),
      '@dsh-iui/pack-bi': resolve(__dirname, '../../packages/pack-bi/src/index.tsx'),
      '@dsh-iui/pack-devops/styles.css': resolve(__dirname, '../../packages/pack-devops/src/styles.css'),
      '@dsh-iui/pack-devops': resolve(__dirname, '../../packages/pack-devops/src/index.tsx'),
      '@dsh-iui/pack-finance/styles.css': resolve(__dirname, '../../packages/pack-finance/src/styles.css'),
      '@dsh-iui/pack-finance': resolve(__dirname, '../../packages/pack-finance/src/index.tsx'),
      '@dsh-iui/pack-product/styles.css': resolve(__dirname, '../../packages/pack-product/src/styles.css'),
      '@dsh-iui/pack-product': resolve(__dirname, '../../packages/pack-product/src/index.tsx'),
      '@dsh-iui/pack-amc/styles.css': resolve(__dirname, '../../packages/pack-amc/src/styles.css'),
      '@dsh-iui/pack-amc': resolve(__dirname, '../../packages/pack-amc/src/index.tsx'),
    },
  },
  server: {
    port: 5178,
  },
})
