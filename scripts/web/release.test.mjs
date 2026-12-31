import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { it } from 'vitest'
import { readApiRouteConfig, readApiSignConfig } from '../../src/renderer/src/request/api-route-config.ts'

it('签名变量缺失时 Web 正式构建失败，错误只含变量名', () => {
  const env = { ...process.env, VITE_API_SIGN_KID: 'w1', VITE_API_SIGN_KEY: '' }
  const result = spawnSync(process.execPath, ['scripts/web/release-build.mjs'], { env, encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /VITE_API_SIGN_KEY/)
  assert.ok(readFileSync('scripts/web/release-build.mjs', 'utf8').includes('readApiSignConfig(process.env)'))
})

it('签名配置同时缺省时不签名，只给一半或 kid 非法时报错且不输出密钥', () => {
  assert.equal(readApiSignConfig({}), null)
  assert.deepEqual(readApiSignConfig({ VITE_API_SIGN_KID: ' w1 ', VITE_API_SIGN_KEY: ' key ' }), { kid: 'w1', key: 'key' })
  assert.throws(() => readApiSignConfig({ VITE_API_SIGN_KID: 'w1' }), /VITE_API_SIGN_KEY/)
  assert.throws(() => readApiSignConfig({ VITE_API_SIGN_KEY: 'never-print' }), /VITE_API_SIGN_KID/)
  assert.throws(() => readApiSignConfig({ VITE_API_SIGN_KID: 'w 1', VITE_API_SIGN_KEY: 'never-print' }), (error) => /VITE_API_SIGN_KID/.test(error.message) && !error.message.includes('never-print'))
})

it('缺少正式配置时在构建和上传之前失败，不输出秘密值', () => {
  const env = { ...process.env, SENTRY_AUTH_TOKEN: 'test-secret-never-print', VITE_SENTRY_DSN: '', VITE_POSTHOG_KEY: '' }
  const result = spawnSync(process.execPath, ['scripts/web/release-build.mjs'], { env, encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /缺少发布变量/)
  assert.ok(!`${result.stdout}${result.stderr}`.includes(env.SENTRY_AUTH_TOKEN))
})

it('翻译资源基址缺失时 Web 正式构建失败', () => {
  const env = { ...process.env, VITE_TRANSLATION_ASSETS_URL: '' }
  const result = spawnSync(process.execPath, ['scripts/web/release-build.mjs'], { env, encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /VITE_TRANSLATION_ASSETS_URL/)
  // 桌面发行同样列为必填，避免只改一处
  assert.match(readFileSync('.github/workflows/release.yml', 'utf8'), /required=\([^)]*VITE_TRANSLATION_ASSETS_URL/)
})

it('edgeOne 只发布 out/web，所有资源声明相同 COEP，HashRouter 不吞掉缺失资源', () => {
  const config = JSON.parse(readFileSync('edgeone.json', 'utf8'))
  assert.equal(config.outputDirectory, 'out/web')
  assert.equal(config.rewrites, undefined)
  assert.ok(config.headers.find(rule => rule.source === '/*').headers.some(header => header.key === 'Cross-Origin-Embedder-Policy' && header.value === 'credentialless'))
})

it('edgeOne 保留按文件哈希区分的默认缓存策略', () => {
  const config = JSON.parse(readFileSync('edgeone.json', 'utf8'))
  for (const rule of config.headers) {
    if (rule.source === '/*' || rule.source === '/assets/*') {
      assert.ok(!rule.headers.some(header => header.key.toLowerCase() === 'cache-control'), rule.source)
    }
  }
})

it('两端读取主备环境变量，地址不再写死在请求策略中', () => {
  const source = readFileSync('src/renderer/src/request/api-route-client.ts', 'utf8')
  assert.ok(!source.includes('dandan-proxy.suemor'))
  assert.ok(readFileSync('src/renderer/src/lib/env.ts', 'utf8').includes('readApiRouteConfig(import.meta.env)'))
})

it('两条线路都必填，合法 HTTPS 地址保留对应身份并移除末尾斜杠', () => {
  const config = { VITE_API_CLOUDFLARE_URL: ' https://cf.example.com/api/v2/ ', VITE_API_EDGEONE_URL: 'https://eo.example.com/api/v2' }
  assert.deepEqual(readApiRouteConfig(config), { cloudflare: 'https://cf.example.com/api/v2', edgeone: 'https://eo.example.com/api/v2' })
  for (const key of Object.keys(config)) {
    assert.throws(() => readApiRouteConfig({ ...config, [key]: '' }), new RegExp(key))
    for (const value of ['bad-url', 'http://insecure.example.com/api/v2', 'https://example.com/api/v2?x=1', 'https://example.com/api/v2#x']) {
      assert.throws(() => readApiRouteConfig({ ...config, [key]: value }), new RegExp(key))
    }
  }
})
