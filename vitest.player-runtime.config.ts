import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@renderer': resolve('src/renderer/src'),
      '@marchen/danmaku-engine': resolve('packages/danmaku-engine/src/index.ts'),
      '@marchen/playback-core': resolve('packages/playback-core/src/index.ts'),
      '@marchen/player-ui': resolve('packages/player-ui/src'),
      '@marchen/shared': resolve('packages/shared/src'),
      '@marchen/i18n': resolve('packages/i18n/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    // 测试专用地址，不读取开发者本地 .env，也不发真实请求。
    env: {
      VITE_API_CLOUDFLARE_URL: 'https://cloudflare.example.invalid/api/v2',
      VITE_API_EDGEONE_URL: 'https://edgeone.example.invalid/api/v2',
    },
    include: [
      'apps/site/tests/**/*.test.ts',
      'packages/player-ui/tests/**/*.test.ts',
      'src/renderer/src/lib/tests/**/*.test.ts',
      'src/renderer/src/services/history/tests/**/*.test.ts',
      'src/renderer/src/services/media/tests/**/*.test.ts',
      'src/renderer/src/services/player-loading/**/*.test.ts',
      'src/renderer/src/services/player-runtime/tests/**/*.test.ts',
      'src/renderer/src/services/sample/tests/**/*.test.ts',
      'src/renderer/src/services/announcement/tests/**/*.test.ts',
      'src/renderer/src/services/storage/tests/**/*.test.ts',
      'src/renderer/src/services/telemetry/tests/**/*.test.ts',
      'src/renderer/src/services/translation/tests/**/*.test.ts',
    ],
  },
})
