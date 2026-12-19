# EdgeOne Web 独立发布

当前 Web 使用 EdgeOne 项目 marchen-player（Git 关联 marchen-dev/marchen-player），不是 GitHub Actions 经 SSH 上传。仓库内的 edgeone.json 会覆盖下一次 EdgeOne 构建的安装命令、构建命令和输出目录；本次未改云端、未推送或触发部署。

## 首次接入前

1. 在控制台确认生产环境的关联分支和自动部署开关。不要把含未验证代码的分支直接关联生产；先建立或使用预览环境。当前截图没有展示这些值，因此不在文档中猜测分支名。
2. Node 配置为 24.5.0（腾讯云构建文档列出的 24.x 预装版本），pnpm 固定 11.24.0。实际构建日志必须确认版本成功；若该项目运行环境不提供此版本，先在控制台选择可用的 Node 24，再同步 edgeone.json。不要退回 Node 22 忽略 engines。
3. 安装命令为 `npx --yes pnpm@11.24.0 install --frozen-lockfile`；输出 `out/web`；构建命令为 `npx --yes pnpm@11.24.0 run build:web:release`。不要将命令退回普通 build:web 绕过检查。
4. 仅提交源码、锁文件、运行资源准备脚本与配置。不要上传整个工作目录。`.tmp`、out、dist、test-results 是本地输出；public/wasm/libav 与 audio/soundtouch 由 media:prepare 生成，许可证及随包源码保留。

## 环境变量

在 EdgeOne 对应环境配置，修改后需要新部署生效，不把秘密写进 Git：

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

release 为 `Marchen@版本+完整提交SHA`；生产 environment=production、dist=web，预览 environment=preview、dist=web-preview。告警和仪表盘筛选 production，预览事件不能作为正式 DAU/失败率。Git 提交必须存在；本地未提交工作不会由 EdgeOne 构建。

构建入口先校验环境和 Node，然后依次执行类型检查、lint、运行时测试、发布入口/API 配置测试、Web 构建与 Source Map/资源门禁。凭据缺失或上传失败应阻断构建。构建成功不代表线上部署已成功，因此构建阶段不登记 Sentry production deploy。

## API 与资源

- 共享 HTML 提供品牌元信息和分享卡片，正式地址固定为 `https://marchen-play.suemor.com/`。仅 `MARCHEN_DEPLOY_ENV=production` 的 Web 构建允许索引，preview 和未声明环境会注入 `noindex`；发布前核对 HTML，避免把预览产物直接复用到生产。不要用 robots.txt 阻止抓取这些页面，否则搜索引擎无法读取 noindex。
- 分享封面为 `src/renderer/public/og-image.png`（1200×630），修改品牌后可用 `node scripts/web/generate-social-card.mjs` 重新生成；需要本机 Chrome，或通过 `CHROME_EXECUTABLE_PATH` 指定浏览器。字体和图标来自仓库及已安装依赖，构建不启动浏览器。部署后检查 `/og-image.png` 返回 PNG，分享平台缓存可能延迟更新。

- Web / Electron / 本地开发均直连环境变量配置的 API：`VITE_API_CLOUDFLARE_URL` 为主、`VITE_API_EDGEONE_URL` 为备，不使用本地 Vite API 代理。修改本地 `.env` 后重启开发服务；线上修改 EdgeOne 构建变量后重新部署。Electron 地址在打包时注入，GitHub Actions 使用同名 Repository Secrets，不读取旧 `VITE_API_URL` Secret。请求按 dandan-proxy v1 规范签名（见 AGENTS.md「代理与签名」），Electron 同名 Secrets 使用 `d1`。两条线路须允许正式、预览和本地开发 Origin，以及 `marchen://app`；JSON POST 预检和最终响应均须通过浏览器跨域检查。设置 → 通用可选择自动、Cloudflare 或 EdgeOne；自动模式备用成功后会话内优先备用 5 分钟，再由下一正常请求尝试主线路，手动模式不自动降级。
- edgeone.json 全路径配置 COOP same-origin / COEP credentialless，保持当前播放器隔离策略。仍需实测平台在 200/304 与缓存命中时均返回一致头。
- 初期使用 no-cache 重验证策略；不把无 hash 的 libass WASM 或 Worklet 设为一年 immutable。可后续对确定内容寻址的文件细分缓存。
- 应用是 HashRouter，无需把所有缺失路径重写为 index.html；不存在的 Worker/WASM 应真实返回 404。
- 线上检查 `.wasm` MIME 为 application/wasm，JS/MJS 为 JavaScript；API 返回 JSON，不是 SPA HTML。部署响应头需要在实际托管环境复验。

## 预览验收与生产发布

```text
提交确定版本 → EdgeOne 预览构建通过 → 预览域名验收
→ 通过项目的生产发布入口发布该版本 → 正式域名复验
```

预览和正式域名各执行：

- Chrome/Edge 桌面：H5 原生与兼容内核播放；Mujica/Arcane 内嵌字幕与外挂 SRT；暂停、seek、切轨；浅色应用主题下来源菜单和匹配弹窗。
- 刷新、重复打开至少三轮，确认 libass Worker 无 COEP blocked；记录 crossOriginIsolated 和实际解码后端。Safari/Firefox 不声明兼容内核支持，原生不支持时应清晰失败。
- DevTools 实查 HTML、字幕 Worker、WASM 的响应头、状态和 MIME，覆盖首次 200 与重验证 304，缺失资源 404。仅 curl 成功不证明 Worker 启动。
- PostHog 中确认 app_session_started、video_import_completed、playback_started；测试一次字幕受控失败，确认 subtitle_failed 与 Sentry SUBTITLE_* issue，关联版本和会话。
- 受控异常必须能还原源码行号；确认告警接收方收到通知。不要把代码中存在 SDK 等同于云端已收到。
- 生产发布成功并完成复验后再登记部署记录；若使用 Sentry release deploy 功能，放在实际成功之后，不能放在 EdgeOne 构建中。

保留发布前的部署 ID、提交 SHA 和域名。失败时在 EdgeOne 部署记录使用已验证版本的回滚/重新发布入口（以当前控制台提供的操作为准），再复验域名、缓存及资源。切回代码不保证撤销数据库变更；当前更改没有数据库迁移。缓存中的旧页面也应纳入恢复验证。

## 本地验证边界

`pnpm build:web` 仍供本地无凭据构建，可能保留 hidden .map，不能直接作为正式产物。`pnpm build:web:release` 是严格云端入口，本地没有凭据时应失败；不要用假凭据跑完整上传。

本次不改变现有 Replay 采集策略。默认未统一遮罩文本，公开推广前需要按已有产品决定核对采集范围。

官方参考：
- https://pages.edgeone.ai/document/edgeone-json
- https://edgeone.cloud.tencent.com/pages/document/162936788693114880
- https://edgeone.cloud.tencent.com/pages/document/162936866445025280

## 官网和播放器分开发布

| 入口 | EdgeOne 项目根目录 | 构建命令 | 输出目录（相对项目根目录） |
| --- | --- | --- | --- |
| 官网 `marchen.suemor.com` | `apps/site` | `node scripts/build.mjs --edgeone` | `dist` |
| 播放器 `marchen-play.suemor.com` | `./` | `npx --yes pnpm@11.24.0 run build:web:release` | `out/web` |

- 新建官网项目 `marchen-site`，导入同一个 GitHub 仓库的 `main` 分支，框架选择 Other，根目录指定 `apps/site`。该目录的 `edgeone.json` 在仓库根目录安装共享依赖，跳过 Electron 安装脚本，再从官网目录构建。仅在生产环境设 `MARCHEN_DEPLOY_ENV=production`，预览默认禁止索引。官网统计复用播放器的 `VITE_POSTHOG_KEY`，`VITE_POSTHOG_HOST` 填 `https://t.suemor.com`。二者任一缺失仍可构建，但不会启动统计。无需复制其他播放器变量。
- 根目录的 `edgeone.json` 只供播放器项目使用。检查官网日志应出现 `apps/site/dist/en/index.html`，若出现 `build:web:release`，先核对项目根目录。使用临时域名验证官网中英文页面与静态资源，不启用 SPA 回退。若平台无法访问上层工作区，仓库根目录本地执行 `MARCHEN_DEPLOY_ENV=production pnpm build:site`，可直接上传 `out/site` 内的静态文件。
- 先验证播放器新域名的 HTTPS、两条 API 的预检及最终响应、翻译资源 HEAD 和 Range、示例视频播放与跳转，再切换官网域名。官网弹幕画布只使用预设弹幕。点击播放后由播放器 iframe 请求示例视频和真实弹幕。旧域名的历史与设置不迁移。
- 官网客户端从更新镜像读取版本，失败时回退至构建版本。上线前核对下载链接、镜像跨域和 GitHub Release 产物。官网不需要播放器签名密钥。播放器项目必须配置 `VITE_SAMPLE_ASSETS_URL` 才能提供官网演示。

### 官网统计验收

- 生产环境配置上述两个 PostHog 变量，官网不需要 Sentry 配置。预览和开发默认不上报。调试时可设 `VITE_TELEMETRY_DEBUG=true`，建议配独立测试 key，避免模拟访问进入正式项目。
- 官网与播放器都要更新，建议先发播放器。旧官网的嵌入请求仍能识别为 `site_embed`，但没有 `demo_id`。核对英文和中文页面各产生一次 `$pageview` 和一次 `site_view`，检查来源、区块曝光、重试与下载点击。详见 [官网事件口径](observability-runbook.md#官网与试玩)。
- 核对 PostHog 项目已启用 Session Replay，并检查代理对官网来源的事件、配置、回放和扩展脚本请求。用拦截器阻断 SDK 时应仍能点击下载、启动试玩。

### 官网演示嵌入

- 官网点击播放后加载 `https://marchen-play.suemor.com/?embed=sample&lang=zh-CN&demo_id=<id>&attempt=1#/player`。顶层直接访问仍走普通播放器。嵌入双方校验来源和窗口，消息只负责就绪、开始和退出，片源固定来自播放器清单。演示的 Jotai 应用设置和播放器设置只保存在内存，不自动预加载翻译模型。示例本身不写入播放记录。
- 播放器响应的 CSP `frame-ancestors` 应允许官网，检查 CDN 没有附加阻止跨域嵌入的 `X-Frame-Options`。如果官网使用 CSP，其 `frame-src` 需允许播放器域名。检查两边 Permissions Policy 没有禁用全屏等需要委派的能力。保留独立播放器现有的隔离头，嵌入页不依赖多线程 HEVC。
- 本地同时启动 `pnpm dev:web` 和 `pnpm dev:site`，访问 `http://localhost:1107/`。来源配对见 `packages/shared/src/sample-embed.ts`，预览域名变更需要两边共同发布。上线前实测有声起播、浏览器拦截后的静音回退、解除静音、全屏、设置、Esc 逐层退出以及移除 iframe 后停止音频。
