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

应用端回归使用本机 Chrome 和 FFmpeg，独立测试目录生成短片。底层解码回归由同级 SDK 仓库运行。

```sh
pnpm media:prepare
node scripts/player-engine/tests/sdk-playback.mjs
(cd ../marchen-play && pnpm test:browser && node scripts/parity.mjs)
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
