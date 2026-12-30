import fs from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import { defaultClientConditions, loadEnv } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { mediaIsolationPlugin } from './src/main/build/media-isolation'
import { createSentryBuildPlugin } from './src/main/build/sentry-vite'
import {
  createTelemetryDefine,
  resolveTelemetryBuildMetadata,
} from './src/main/build/telemetry-metadata'
import { readApiRouteConfig, readApiSignConfig } from './src/renderer/src/request/api-route-config'
import { readTranslationAssetsBase } from './src/renderer/src/services/translation/assets/config'

const __dirname = dirname(fileURLToPath(import.meta.url))
const packageJson = JSON.parse(fs.readFileSync(join(__dirname, 'package.json'), 'utf-8'))
const metadata = resolveTelemetryBuildMetadata({
  target: 'electron',
  version: packageJson.version,
  mode: process.env.NODE_ENV ?? 'development',
})
const telemetryDefine = createTelemetryDefine(metadata)
// 与 Web 发布一致，显式包含点号开头的 chunk，确保上传后也会删除其 map。
const sentryPlugin = (output: 'main' | 'preload' | 'renderer') =>
  createSentryBuildPlugin({
    metadata,
    authToken: process.env.SENTRY_AUTH_TOKEN,
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    assets: `out/${output}/**/{*,.*}.{js,mjs,cjs,map}`,
    mapsToDelete: `out/${output}/**/{*,.*}.map`,
  })

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '')
  readApiRouteConfig(env)
  // 签名配置格式错误时在构建期失败，避免打包后的应用启动即报错
  readApiSignConfig(env)
  // 翻译资源基址可选：留空则弹幕翻译不可用，填了但格式非法才失败
  readTranslationAssetsBase(env)
  return {
    main: {
      build: { sourcemap: 'hidden' },
      plugins: [sentryPlugin('main')],
      define: telemetryDefine,
      optimizeDeps: {
        include: [
          'mediabunny',
          '@mediabunny/ac3',
          '@mediabunny/dts',
          '@mediabunny/truehd',
          '@soundtouchjs/audio-worklet',
        ],
      },
      resolve: {
        alias: {
          '@main': resolve('src/main'),
          '@marchen-dev/sparkle-updater': resolve('packages/sparkle-updater/src/index.ts'),
          '@pkg': resolve('./package.json'),
          '@marchen-dev/electron-ipc': resolve('packages/electron-ipc/src'),
          '@marchen-dev/player-ui': resolve('packages/player-ui/src'),
          '@marchen-dev/shared': resolve('packages/shared/src'),
          '@marchen-dev/i18n': resolve('packages/i18n/src/index.ts'),
        },
      },
    },
    preload: {
      build: { sourcemap: 'hidden' },
      plugins: [sentryPlugin('preload')],
      define: telemetryDefine,
    },
    renderer: {
      // 与 Web 和独立测试隔离，防止另一实例重建预打包目录后，播放时按需加载的解码器失效。
      cacheDir: resolve(__dirname, 'node_modules/.vite-electron-renderer'),
      worker: { format: 'es' },
      optimizeDeps: {
        include: [
          'mediabunny',
          '@mediabunny/ac3',
          '@mediabunny/dts',
          '@mediabunny/truehd',
          '@soundtouchjs/audio-worklet',
        ],
      },
      resolve: {
        // SDK 资源已由 media:prepare 部署到 marchen/，避免再打包自动资源。
        conditions: ['marchen-static', ...defaultClientConditions],
        dedupe: ['react', 'react-dom', '@marchen-dev/player'],
        alias: {
          '@renderer': resolve('src/renderer/src'),
          '@pkg': resolve('./package.json'),
          '@marchen-dev/electron-ipc': resolve('packages/electron-ipc/src'),
          '@marchen-dev/player-ui': resolve('packages/player-ui/src'),
          '@marchen-dev/shared': resolve('packages/shared/src'),
          '@marchen-dev/i18n': resolve('packages/i18n/src/index.ts'),
        },
      },
      plugins: [
        mediaIsolationPlugin(),
        tailwindcss(),
        react(),
        viteStaticCopy({
          targets: [
            {
              src: [
                '../../node_modules/@mediabunny/truehd/LICENSE',
                '../../node_modules/@mediabunny/truehd/licenses/ffmpeg',
              ],
              dest: 'licenses/truehd',
              rename: { stripBase: true },
            },
            {
              src: '../../node_modules/@jellyfin/libass-wasm/dist/js/subtitles-octopus-worker.wasm',
              dest: 'assets',
              rename: { stripBase: true },
            },
          ],
        }),
        sentryPlugin('renderer'),
      ],
      build: { sourcemap: 'hidden' },
      define: {
        APP_NAME: JSON.stringify(packageJson.name),
        ...telemetryDefine,
      },
      server: {
        headers: {
          'Document-Policy': 'include-js-call-stacks-in-crash-reports',
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'credentialless',
        },
        host: '0.0.0.0',
      },
    },
  }
})
