import fs from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'

import react from '@vitejs/plugin-react'
import { defaultClientConditions, defineConfig, loadEnv } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { mediaIsolationPlugin } from './src/main/build/media-isolation'
import { createSentryBuildPlugin } from './src/main/build/sentry-vite'
import {
  createTelemetryDefine,
  resolveTelemetryBuildMetadata,
} from './src/main/build/telemetry-metadata'
import { readApiRouteConfig, readApiSignConfig } from './src/renderer/src/request/api-route-config'
import { readSampleAssetsBase } from './src/renderer/src/services/sample/config'
import { readTranslationAssetsBase } from './src/renderer/src/services/translation/assets/config'

const __dirname = dirname(fileURLToPath(import.meta.url))
const packageJson = JSON.parse(fs.readFileSync(join(__dirname, 'package.json'), 'utf-8'))

const ROOT = './src/renderer'

const vite = ({ mode }: { mode: string }) => {
  const env = loadEnv(mode, __dirname, '')
  readApiRouteConfig(env)
  // 签名配置格式错误时在构建期失败，避免打包后的应用启动即报错
  readApiSignConfig(env)
  // 翻译资源基址可选：留空则弹幕翻译不可用，填了但格式非法才失败
  readTranslationAssetsBase(env)
  // 示例视频基址可选：留空则 Web 空态不显示示例入口，填了但格式非法才失败
  readSampleAssetsBase(env)
  const telemetryDefine = createTelemetryDefine(
    resolveTelemetryBuildMetadata({ target: 'web', version: packageJson.version, mode }),
  )

  return defineConfig({
    build: {
      outDir: resolve(__dirname, 'out/web'),
      target: 'esnext',
      sourcemap: 'hidden',
      rollupOptions: {
        input: {
          main: resolve(ROOT, '/index.html'),
        },
      },
    },
    root: ROOT,
    cacheDir: resolve(__dirname, 'node_modules/.vite-web'),
    envDir: resolve(__dirname, '.'),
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
        '@pkg': resolve('./package.json'),
        '@renderer': resolve('src/renderer/src'),
        '@marchen-dev/electron-ipc': resolve('packages/electron-ipc/src'),
        '@marchen-dev/player-ui': resolve('packages/player-ui/src'),
        '@marchen-dev/shared': resolve('packages/shared/src'),
        '@marchen-dev/i18n': resolve('packages/i18n/src/index.ts'),
      },
    },
    base: '/',
    server: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      },
      port: 1106,
      host: true,
    },
    preview: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      },
    },
    plugins: [
      {
        name: 'marchen-web-indexing',
        // 只有正式部署可被索引；开发和未声明环境的本地构建也保守禁用。
        // 仅在 Web 构建注册，避免向共享 HTML 写入永久 noindex。
        transformIndexHtml: () =>
          env.MARCHEN_DEPLOY_ENV === 'production'
            ? []
            : [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' }],
      },
      mediaIsolationPlugin(),
      tailwindcss(),
      react(),
      viteStaticCopy({
        targets: [
          // 示例快照仅供 Web 使用，不放进 Electron 共用的 public。
          { src: 'web-public/samples/*.json.gz', dest: 'samples', rename: { stripBase: true } },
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
      createSentryBuildPlugin({
        metadata: resolveTelemetryBuildMetadata({
          target: 'web',
          version: packageJson.version,
          mode,
        }),
        authToken: env.SENTRY_AUTH_TOKEN,
        org: env.SENTRY_ORG,
        project: env.SENTRY_PROJECT,
        // Vite 可能生成 .dist-*.js；glob 默认跳过点开头文件，上传与清理必须同时覆盖。
        assets: 'out/web/**/{*,.*}.{js,mjs,cjs,map}',
        mapsToDelete: 'out/web/**/{*,.*}.map',
      }),
    ],

    define: {
      APP_NAME: JSON.stringify(packageJson.name),
      ...telemetryDefine,
    },
  })
}
export default vite
