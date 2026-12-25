import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@dsh-iui/core': resolve(__dirname, 'packages/core/src/index.ts'),
      '@dsh-iui/viz': resolve(__dirname, 'packages/viz/src/index.ts'),
      '@dsh-iui/pack-general': resolve(__dirname, 'packages/pack-general/src/index.tsx'),
      '@dsh-iui/pack-bi': resolve(__dirname, 'packages/pack-bi/src/index.tsx'),
      '@dsh-iui/pack-devops': resolve(__dirname, 'packages/pack-devops/src/index.tsx'),
      '@dsh-iui/pack-finance': resolve(__dirname, 'packages/pack-finance/src/index.tsx'),
      '@dsh-iui/pack-product': resolve(__dirname, 'packages/pack-product/src/index.tsx'),
      '@dsh-iui/pack-amc': resolve(__dirname, 'packages/pack-amc/src/index.tsx'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['packages/*/src/**/*.test.{ts,tsx}', 'packages/*/tests/**/*.test.{ts,tsx}'],
  },
})
