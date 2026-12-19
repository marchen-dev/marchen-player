/**
 * 官网正式构建：客户端打包 → 服务端渲染包 → 按语言预渲染出静态 HTML。
 *
 * 默认输出到 out/site，EdgeOne 以 apps/site 为根目录，输出到其下的 dist。
 * `/index.html`（简体中文）与 `/en/index.html`（English），
 * 每页带各自的标题、描述、canonical 与 hreflang，搜索引擎拿到的是完整内容。
 * 服务端渲染包只在构建期使用，写到 out/site-ssr，不随站点发布。
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'

const SITE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO_ROOT = resolve(SITE_ROOT, '../..')
const OUT = process.argv.includes('--edgeone')
  ? join(SITE_ROOT, 'dist')
  : join(REPO_ROOT, 'out/site')
const SSR_OUT = join(REPO_ROOT, 'out/site-ssr')
const ORIGIN = 'https://marchen.suemor.com'
const CONFIG = join(SITE_ROOT, 'vite.config.ts')

await build({ configFile: CONFIG, logLevel: 'warn', build: { outDir: OUT } })
await build({
  configFile: CONFIG,
  logLevel: 'warn',
  build: {
    ssr: join(SITE_ROOT, 'src/entry-server.tsx'),
    outDir: SSR_OUT,
    emptyOutDir: true,
    copyPublicDir: false,
  },
})

const { render, LANGUAGE_PATHS, MESSAGES, SITE_LANGUAGES } = await import(
  pathToFileURL(join(SSR_OUT, 'entry-server.js')).href
)
const template = await readFile(join(OUT, 'index.html'), 'utf8')

const escape = (value) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')

// 只有正式部署允许收录，与播放器 Web 构建的规则一致
const indexable = process.env.MARCHEN_DEPLOY_ENV === 'production'

for (const language of SITE_LANGUAGES) {
  const { meta } = MESSAGES[language]
  const path = LANGUAGE_PATHS[language]
  const head = [
    `<title>${escape(meta.title)}</title>`,
    `<meta name="description" content="${escape(meta.description)}" />`,
    `<link rel="canonical" href="${ORIGIN}${path}" />`,
    ...SITE_LANGUAGES.map(
      (other) =>
        `<link rel="alternate" hreflang="${other}" href="${ORIGIN}${LANGUAGE_PATHS[other]}" />`,
    ),
    `<link rel="alternate" hreflang="x-default" href="${ORIGIN}/" />`,
    `<meta property="og:title" content="${escape(meta.title)}" />`,
    `<meta property="og:description" content="${escape(meta.description)}" />`,
    `<meta property="og:url" content="${ORIGIN}${path}" />`,
    `<meta property="og:type" content="website" />`,
    indexable ? '' : '<meta name="robots" content="noindex" />',
  ]
    .filter(Boolean)
    .join('\n    ')
  const html = template
    .replace('<html lang="zh-CN">', `<html lang="${language}">`)
    .replace('<!--site-head-->', head)
    .replace('<!--site-html-->', render(language))
  const file = join(OUT, path, 'index.html')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, html)
  console.log(`预渲染 ${path} → ${file.replace(`${REPO_ROOT}/`, '')}`)
}

await rm(SSR_OUT, { recursive: true, force: true })
