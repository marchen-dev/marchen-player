# 官网与 Web 播放器发布

## ESA Pages 生产部署

两个项目都连接 `marchen-dev/marchen-player` 的 `main`，根目录为 `/`，使用 Node.js 24.x 和 pnpm 11.24.0。函数文件路径留空。推送前检查两个项目的自动部署开关及待发布提交范围。

| 项目 | 正式域名 | 构建命令 | 静态资源目录 |
| --- | --- | --- | --- |
| marchen-site | marchen.suemor.com | `node apps/site/scripts/build.mjs` | `./out/site` |
| marchen-player | marchen-play.suemor.com | `npx --yes pnpm@11.24.0 run build:web:release` | `./out/web` |

- 官网安装命令为 `npx --yes pnpm@11.24.0 install --frozen-lockfile --ignore-scripts --prod=false`。
- 播放器安装命令为 `npx --yes pnpm@11.24.0 install --frozen-lockfile`。正式发布保留 `build:web:release` 的验证步骤。
- 只部署对应静态目录。播放器的 `media:prepare` 会生成运行资源，保留许可证及随包源码。不要打包工作目录、临时日志或 Source Map。
- 官网只配置 `MARCHEN_DEPLOY_ENV`、`VITE_POSTHOG_KEY`、`VITE_POSTHOG_HOST`。生产环境设为 `production`，预览使用 `preview`。官网预渲染中文和英文两份 HTML，部署后分别检查 `/` 和 `/en/`。

## 播放器构建环境变量

在对应项目配置构建变量，调整后重新构建。凭据仅存放在部署平台的加密配置中。

| 变量 | 用途 |
| --- | --- |
| MARCHEN_DEPLOY_ENV | 必填 preview 或 production，须与控制台目标环境一致 |
| VITE_API_CLOUDFLARE_URL / VITE_API_EDGEONE_URL | 两条 API 基址，分别为 `https://dandan-proxy.suemor.cc/api/v2` / `https://dandan-proxy.suemor.com/api/v2`；都必填，须为有效 HTTPS 地址 |
| VITE_API_SIGN_KID / VITE_API_SIGN_KEY | API 请求签名，必填：KID 为 `w1`，KEY 与 dandan-proxy `SIGN_KEYS` 中的 `w1` 一致。会随前端公开，只用于区分 Web 流量和轮换，不要复用真实密码 |
| VITE_SAMPLE_ASSETS_URL | 空态「播放示例番剧」的存储桶基址，填 `https://assets.suemor.com/marchen/samples`；可选，留空则不显示示例入口，格式非法时构建失败 |
| VITE_TRANSLATION_ASSETS_URL | 弹幕翻译的引擎与模型存储桶基址，填 `https://assets.suemor.cc/marchen/translation`；正式构建必填，缺失或格式非法时构建失败 |
| VITE_SENTRY_DSN | 客户端 Sentry 项目配置 |
| VITE_POSTHOG_KEY / VITE_POSTHOG_HOST | 产品事件采集；Web 的 HOST 填 PostHog 托管反向代理 `https://t.suemor.com`（CNAME 至 proxyhog，规避广告拦截），Electron 发行仍用 GitHub Secrets 中的官方地址 |
| SENTRY_AUTH_TOKEN / SENTRY_ORG / SENTRY_PROJECT | 构建期 Source Map 上传；禁止添加 VITE_ 前缀 |

release 为 `Marchen@版本+完整提交SHA`；生产 environment=production、dist=web，预览 environment=preview、dist=web-preview。告警和仪表盘筛选 production，预览事件不能作为正式 DAU/失败率。Git 提交必须存在；云端只构建已推送的提交。

构建入口先校验环境和 Node，然后依次执行类型检查、lint、运行时测试、发布入口/API 配置测试、Web 构建与 Source Map/资源门禁。凭据缺失或上传失败应阻断构建。构建成功不代表线上部署已成功，因此构建阶段不登记 Sentry production deploy。

## API 与资源

- 共享 HTML 提供品牌元信息和分享卡片，正式地址固定为 `https://marchen-play.suemor.com/`。仅 `MARCHEN_DEPLOY_ENV=production` 的 Web 构建允许索引，preview 和未声明环境会注入 `noindex`；发布前核对 HTML，避免把预览产物直接复用到生产。不要用 robots.txt 阻止抓取这些页面，否则搜索引擎无法读取 noindex。
- 分享封面为 `src/renderer/public/og-image.png`（1200×630），修改品牌后可用 `node scripts/web/generate-social-card.mjs` 重新生成；需要本机 Chrome，或通过 `CHROME_EXECUTABLE_PATH` 指定浏览器。字体和图标来自仓库及已安装依赖，构建不启动浏览器。部署后检查 `/og-image.png` 返回 PNG，分享平台缓存可能延迟更新。

- Web 和 Electron 直连两条 dandan-proxy 线路。`VITE_API_EDGEONE_URL` 保留历史变量名，网站托管迁移无需改名。API 签名见 AGENTS.md。新域名需检查两条 API 线路的跨域预检与实际响应，以及翻译资源和示例视频的 HEAD、Range 请求。
- 在 ESA「规则 → 转换规则 → 修改响应头 → ESA 到客户端」为播放器主机添加两个静态头，`Cross-Origin-Opener-Policy: same-origin` 和 `Cross-Origin-Embedder-Policy: credentialless`。官网不套用该规则。验证独立播放器的 `crossOriginIsolated` 和 `SharedArrayBuffer`，并在播放 HEVC 时核对实际解码模式。

- 应用是 HashRouter，无需把所有缺失路径重写为 index.html；不存在的 Worker/WASM 应真实返回 404。
- 线上检查 `.wasm` MIME 为 application/wasm，JS/MJS 为 JavaScript；API 返回 JSON，不是 SPA HTML。部署响应头需要在实际托管环境复验。

## ESA 入口缓存

下列规则需要在 ESA 控制台配置。仓库里的 `edgeone.json` 仅用于备用平台。

1. 在「规则 → 转换规则 → 修改响应头 → ESA 到客户端」新增自定义规则，操作选「静态 → 添加」，名称 `Cache-Control`，值 `no-cache`。按以下表达式匹配正式入口。查询参数不影响路径，播放器的 `#/player` 片段不会发给服务器。

```text
(http.host eq "marchen.suemor.com" and http.request.uri.path in {"/" "/index.html" "/en" "/en/" "/en/index.html"}) or (http.host eq "marchen-play.suemor.com" and http.request.uri.path in {"/" "/index.html"})
```

2. `no-cache` 允许浏览器保存 HTML，但复用前须重新验证。边缘节点可能仍有旧 HTML。建议在「规则 → 缓存规则」对同一表达式设置边缘缓存过期时间为「不缓存」，保留其他文件的节点缓存。若选择短时缓存，发布或回滚后刷新入口 URL，并核对带参数入口。
3. 不要把 `no-cache` 扩大到全站，也不要给整个 `/assets/` 设置一年缓存。带内容哈希的 JS、CSS 可以长期缓存，固定路径的字幕 WASM、Worker、Worklet 需要随版本更新。
4. 部署后用 GET 查看最终响应。确认 HTML 有且只有预期的缓存策略，播放器仍有隔离头，入口引用的脚本与本次构建一致。浏览器正常再次访问时确认哈希资源能复用。`X-Site-Cache-Status` 反映节点缓存，不能代替浏览器缓存验证。

```sh
for url in https://marchen.suemor.com/ https://marchen.suemor.com/en/ 'https://marchen-play.suemor.com/?entry_source=site'; do
  echo "$url"
  curl -fsSL --compressed -D - -o /dev/null "$url" | grep -Ei '^(HTTP/|server:|cache-control:|cross-origin-|x-site-cache-status:)'
done
```

参考 [ESA 修改响应头](https://help.aliyun.com/zh/edge-security-acceleration/esa/user-guide/modify-outgoing-response-header) 和 [边缘缓存规则](https://help.aliyun.com/zh/edge-security-acceleration/esa/user-guide/to-configure-the-edge-cache-expiration-time-by-using-rules)。

## 预览验收与生产发布

记录当前部署版本和提交 SHA。先在预览环境验证，生产部署后在正式域名复验。测试域名需单独授权 API 来源和试玩配对，不要放宽来源校验。

- Chrome/Edge 桌面：H5 原生与兼容内核播放；Mujica/Arcane 内嵌字幕与外挂 SRT；暂停、seek、切轨；浅色应用主题下来源菜单和匹配弹窗。
- 刷新、重复打开至少三轮，确认 libass Worker 无 COEP blocked；记录 crossOriginIsolated 和实际解码后端。Safari/Firefox 不声明兼容内核支持，原生不支持时应清晰失败。
- DevTools 实查 HTML、字幕 Worker、WASM 的响应头、状态和 MIME，覆盖首次 200 与重验证 304，缺失资源 404。仅 curl 成功不证明 Worker 启动。
- PostHog 中确认 app_session_started、video_import_completed、playback_started；测试一次字幕受控失败，确认 subtitle_failed 与 Sentry SUBTITLE_* issue，关联版本和会话。
- 受控异常必须能还原源码行号；确认告警接收方收到通知。不要把代码中存在 SDK 等同于云端已收到。
- 生产发布成功并完成复验后再登记部署记录；若使用 Sentry release deploy 功能，放在实际成功之后，不要在构建阶段登记。

回滚时分别恢复受影响项目的已验证版本，刷新入口并复验缓存和资源。数据库升级不会随代码回滚自动撤销。涉及 Dexie 版本变化时，先用已升级的浏览器数据验证旧版能否打开。

## 本地验证边界

`pnpm build:web` 仍供本地无凭据构建，可能保留 hidden .map，不能直接作为正式产物。`pnpm build:web:release` 是严格云端入口，本地没有凭据时应失败；不要用假凭据跑完整上传。

## EdgeOne 备用部署

保留两个项目的配置。切回前先检查备用版本、域名绑定和 HTTPS 证书。官网使用 `apps/site` 为根目录，按 `apps/site/edgeone.json` 执行 `node scripts/build.mjs --edgeone` 并发布 `dist`。播放器使用仓库根目录的 `edgeone.json` 发布 `out/web`，保持隔离头与 WASM、MJS 类型配置。采用 [EdgeOne 默认缓存策略](https://pages.edgeone.ai/document/configuring-cache)，核对带哈希资源长期缓存、无哈希文件重新验证。

## 官网验收

- 官网客户端从更新镜像读取版本，失败时回退至构建版本。上线前核对下载链接、镜像跨域和 GitHub Release 产物。官网不需要播放器签名密钥。播放器项目必须配置 `VITE_SAMPLE_ASSETS_URL` 才能提供官网演示。

### 官网统计验收

- 生产环境配置上述两个 PostHog 变量，官网不需要 Sentry 配置。预览和开发默认不上报。调试时可设 `VITE_TELEMETRY_DEBUG=true`，建议配独立测试 key，避免模拟访问进入正式项目。
- 官网与播放器都要更新，建议先发播放器。旧官网的嵌入请求仍能识别为 `site_embed`，但没有 `demo_id`。核对英文和中文页面各产生一次 `$pageview` 和一次 `site_view`，检查来源、区块曝光、重试与下载点击。详见 [官网事件口径](observability-runbook.md#官网与试玩)。
- 核对 PostHog 项目已启用 Session Replay，并检查代理对官网来源的事件、配置、回放和扩展脚本请求。用拦截器阻断 SDK 时应仍能点击下载、启动试玩。

### 官网演示嵌入

- 官网点击播放后加载 `https://marchen-play.suemor.com/?embed=sample&lang=zh-CN&demo_id=<id>&attempt=1#/player`。顶层直接访问仍走普通播放器。嵌入双方校验来源和窗口，消息只负责就绪、开始和退出，片源固定来自播放器清单。演示的 Jotai 应用设置和播放器设置只保存在内存，不自动预加载翻译模型。示例本身不写入播放记录。
- 播放器响应的 CSP `frame-ancestors` 应允许官网，检查 CDN 没有附加阻止跨域嵌入的 `X-Frame-Options`。如果官网使用 CSP，其 `frame-src` 需允许播放器域名。检查两边 Permissions Policy 没有禁用全屏等需要委派的能力。保留独立播放器现有的隔离头，嵌入页不依赖多线程 HEVC。
- 本地同时启动 `pnpm dev:web` 和 `pnpm dev:site`，访问 `http://localhost:1107/`。来源配对见 `packages/shared/src/sample-embed.ts`，预览域名变更需要两边共同发布。上线前实测有声起播、浏览器拦截后的静音回退、解除静音、全屏、设置、Esc 逐层退出以及移除 iframe 后停止音频。
