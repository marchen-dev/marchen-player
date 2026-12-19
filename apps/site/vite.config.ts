import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import packageJson from '../../package.json' with { type: 'json' }

/**
 * 官网（marchen.suemor.com）构建配置。
 *
 * 官网是独立的静态站点，和播放器（marchen-play.suemor.com）分开部署；
 * 弹幕演示直接复用播放器的 DomDanmakuRenderer，只把它依赖的提示、遥测、多语言
 * 换成官网自己的轻量实现（见 src/shims），不引入播放器的全局状态与遥测 SDK。
 * 别名的顺序有意义：具体的替换必须写在通用的 @renderer 之前。
 */
const SITE_ROOT = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SITE_ROOT, '../..')
const shim = (name: string) => resolve(SITE_ROOT, 'src/shims', name)

export default defineConfig({
  root: SITE_ROOT,
  base: '/',
  publicDir: resolve(SITE_ROOT, 'public'),
  envDir: REPO_ROOT,
  build: {
    outDir: resolve(REPO_ROOT, 'out/site'),
    emptyOutDir: true,
    target: 'es2022',
  },
  resolve: {
    alias: [
      { find: '@marchen/player-ui', replacement: resolve(REPO_ROOT, 'packages/player-ui/src') },
      { find: '@renderer/components/ui/toast/use-toast', replacement: shim('toast.ts') },
      { find: '@renderer/services/telemetry/features', replacement: shim('telemetry.ts') },
      {
        find: '@renderer/services/telemetry/operational-errors',
        replacement: shim('telemetry.ts'),
      },
      { find: '@renderer/lib/i18n', replacement: shim('renderer-i18n.ts') },
      { find: '@renderer', replacement: resolve(REPO_ROOT, 'src/renderer/src') },
      {
        find: '@marchen/danmaku-engine',
        replacement: resolve(REPO_ROOT, 'packages/danmaku-engine/src'),
      },
      {
        find: '@marchen/playback-core',
        replacement: resolve(REPO_ROOT, 'packages/playback-core/src'),
      },
      { find: '@marchen/shared', replacement: resolve(REPO_ROOT, 'packages/shared/src') },
      { find: '@marchen/i18n', replacement: resolve(REPO_ROOT, 'packages/i18n/src/index.ts') },
      { find: '@pkg', replacement: resolve(REPO_ROOT, 'package.json') },
    ],
  },
  define: {
    __SITE_PRODUCTION__: JSON.stringify(process.env.MARCHEN_DEPLOY_ENV === 'production'),
    __SITE_VERSION__: JSON.stringify(packageJson.version),
  },
  server: { port: 1107, host: true },
  preview: { port: 1107 },
  plugins: [tailwindcss(), react()],
})
