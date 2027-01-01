# HEVC 发布包资源

活动入口为 `pnpm media:prepare`，开发和构建命令自动执行。依赖精确锁定为
`@suemor/libav-hevc@0.2.0`，完整性由 pnpm-lock.yaml 固定；复制前逐个校验包内
manifest 的文件体积及 SHA-256。保留原始文件名，资源、许可证及 sources 一起复制到
`public/marchen/workers/hevc` 和 `public/marchen/licenses/libav-hevc`，无需运行时 CDN 或本仓库编译 FFmpeg。

0.2.0 的单线程和多线程软解均要求 WebAssembly SIMD128。解码器提供 direct/threads 模式的同步内存诊断，固定 5 个 pthread Worker（含调度线程），
初始线性内存 24 MiB，上限 768 MiB，均按实例计算。播放器仍保留接口缺失时返回 null 的兼容处理。
配置 4 个解码线程不等于只创建 4 个 Worker，线性内存不代表进程 RSS。
必要库修复应在独立 libav.js 仓库发布后更新依赖。

以下低层接包实验通过 Git 读取 84f28736 的原适配器作为对照，需要完整历史。实际播放器使用 SDK。

```sh
node scripts/player-engine/tests/package-regression.mjs "$MARCHEN_HEVC_SAMPLE" 60 60
```

输出 `test-results/player-engine/package-smoke.json`。不等同于正式播放器长期播放、
Electron 打包或线上跨源隔离验收。发布包升级不自动重跑完整矩阵。

## 扩展接入与生命周期检查

仅在适配器、生命周期或渲染链路改变时运行：

```sh
node scripts/player-engine/tests/package-regression.mjs "$MARCHEN_HEVC_SAMPLE" 60 180 --extended
```

所有模式只读取当前安装的发布包资源。扩展模式覆盖 hvcC/Annex B、时间戳、真实 Worker 重建/取消及呈现短测，输出 package-regression.json；不重复库侧内存扩容、固定池和上限测试。库侧验证由独立 libav.js 仓库负责。

应用端回归使用本机 Chrome 和 FFmpeg，独立测试目录生成短片。底层解码回归在 SDK 仓库单独运行，应用端无需克隆 SDK。

```sh
pnpm media:prepare
node scripts/player-engine/tests/sdk-playback.mjs
```

旧自建构建器、配置与补丁已移除。历史验证结论保留在变更的 evidence 记录中，其旧路径仅用于说明当时的验证过程。

## HDR 色彩参考

参考环境独立于应用依赖，安装在本机缓存中：

```sh
brew install ffmpeg-full
python3 -m venv .cache/player-color-reference
.cache/player-color-reference/bin/pip install -r scripts/player-engine/tests/color-reference-requirements.txt
MARCHEN_REFERENCE_FFMPEG="$(brew --prefix ffmpeg-full)/bin/ffmpeg" node scripts/player-engine/tests/color-contract.mjs
```

可通过 MARCHEN_REFERENCE_PYTHON 指定参考 Python。PQ使用FFmpeg zscale；HLG使用Colour的BT.2100亮度相关EOTF后接FFmpeg tone-map，避免把zimg逐通道近似作为精确HLG参考。8组范围/位深对比固定容差3，不因失败放宽。输出包含实际GPU画布和独立参考图，均是合成色块。候选固定1000nit源峰值，完整播放器动态元数据及HDR输出另行验收。

## 目录边界

`tests/` 保留可重复运行的回归；`experiments/` 为历史 HDR/video spike，不进入发布门禁。`subtitle-session-regression.mjs` 只断言 Worker、Canvas 与已加载轨道资源复用，不再通过导入另一个 Vite 模块统计扫描次数。临时产物写入 test-results，根目录 .tmp 也已忽略。

## 桌面远程缓存

播放器使用同版本的 @marchen-dev/player 和 @marchen-dev/player-react。0.2.0 起通过 @marchen-dev/player/remote 接入共享缓存。升级两个包后运行 pnpm media:prepare，同步更新 Worker、WASM 和许可证。

主播放通过 IPC 在当前租约上启用 RemoteBuffer。原生 video 与兼容内核通过同一个 marchen://media 地址读取。辅助请求使用 `?aux`，可以命中已有数据，但不会移动预读位置。指纹继续通过原有前缀缓存计算。主进程保留鉴权、重定向和内容版本校验。

直链视频与 WebDAV、Emby、Jellyfin 的连接测试、登录、目录、海报、字幕和视频读取共用 Electron 独立内存网络分区，跟随系统代理及绕过规则。每次重定向都重新检查鉴权来源，不使用会话 Cookie。登录 POST 只允许同源跳转，以免密码随请求正文跨站转发。若服务端将登录重定向到其他域名或协议，请直接配置最终服务地址。具体网络出口由代理规则决定。

桌面端为每个主播放租约设置 600 秒、256 MiB 的前向预读目标，先达到任一限制就停止主动预读。连续缓存低于 300 秒或 128 MiB 时补充，后向预算 32 MiB。完整页共用 288 MiB 内存预算，关闭租约后释放。

已正常推进过的远程播放出现缓冲时，播放器按当前倍速请求约 2 秒播放量。缓存未命中的主播放请求在首个可交付页面到达后等待连续数据，最长额外等 3 秒。优先用容器索引，无法定位时用平均码率估算。网络取数时间另计。首次打开、定位、切核、片尾不足目标时长和辅助请求不等待，暂停或切换位置会解除等待。

连续缓存达到 2 MiB 后，后台最多同时预读两个相邻范围。暂停期间预读遇到临时失败也会在冷却后重试。网速统计最近 1000 毫秒的响应体字节，按采样间隔做指数平滑，连续一秒没有流量后归零。

兼容内核的时间条仅显示已缓存索引能确认的连续区间。原生内核合并 video.buffered 与主进程已缓存的时间区间，暂停时也显示预读进度。媒体信息里「远程缓存占用」只计入主进程完整的缓存页，不包括指纹、解码器和 Chromium 的内存。读速统计位于前缀缓存之前，包含后台指纹和预读流量。

回归时分别使用原生 MP4 与兼容 MKV，检查冷启动、跨区间往返、快速连续定位、切集释放及加载提示。以主进程日志中的 playback_seek_completed 计时，区分首次定位、命中缓存和超时。比较版本时固定带宽和往返延迟，直链测试另记。

### 进度条悬停预览

时间标签和最终 Seek 使用原始指针位置。取图目标就近取整到本地 0.5 秒、远程 1 秒。已有图片直接复用，未命中时本地和远程已缓冲区的取帧间隔分别为 34 和 67 毫秒，远程未缓冲区等待目标稳定 100 毫秒。连续等待 150 毫秒显示转圈，旧图保留至新图到达，失败只显示时间。

队列只保留最新目标。过期结果不显示，正在解码的预览最多再运行 150 毫秒，以便复用 Worker。关闭预览会话时立即取消，SDK 在空闲 30 秒后释放预览 Worker。远程索引位置和连续辅助读取按最多 2 MiB 合并。正片缓冲不足或定位期间不扩大辅助请求，预览失败不触发正片预读退避。
