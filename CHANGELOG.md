# CHANGELOG


## [1.3.2](https://github.com/marchen-dev/marchen-player/compare/v1.3.1...v1.3.2) (2027-01-01)


### Bug Fixes

* **danmaku:** 按播放器宽度调整滚动弹幕过屏时间 ([89ce183](https://github.com/marchen-dev/marchen-player/commit/89ce183f1a3e1950f392fbd3a49dffab5a6c18cb))
* **player:** 改善 macOS 恢复播放和跳转后滚动弹幕的卡顿 ([4c40bc1](https://github.com/marchen-dev/marchen-player/commit/4c40bc1f17e80a3a5054eb6e38d1984f83ea1c99))
* **player:** 控制栏隐藏时保留设置面板的鼠标指针 ([ec54014](https://github.com/marchen-dev/marchen-player/commit/ec54014bbd6db60954c16f275ef8cce4ea32ef15))
* **player:** 移除远程视频不支持内嵌字幕的笼统提示 ([75a4cbf](https://github.com/marchen-dev/marchen-player/commit/75a4cbf889ccc4cd0686522bce9eeb906fa791b8))
* **window:** 修正 Windows 竖屏视频自动调整窗口及拖动缩放时的黑边 ([17be756](https://github.com/marchen-dev/marchen-player/commit/17be7569bb9d7a3290cdf5c58f6baf508d0e5e1d))

## [1.3.1](https://github.com/marchen-dev/marchen-player/compare/v1.3.0...v1.3.1) (2027-01-01)


### Bug Fixes

* **library:** 同步重新匹配的剧集关联，恢复优先播放遗漏的观看进度 ([c4b0fc7](https://github.com/marchen-dev/marchen-player/commit/c4b0fc70153b140ca30b3b9318b705adc3743b19))
* **subtitles:** 支持链式 SeekHead 和前置索引，修复 PGS 定位 ([432fcc5](https://github.com/marchen-dev/marchen-player/commit/432fcc51a40588e4da9a5a38fbc59a1ae750e300))


### Features

* **media-sources:** 展开目录路径并支持横向滚动和逐级返回 ([53209ff](https://github.com/marchen-dev/marchen-player/commit/53209ffed9eba9670bb83890385e0a7edab7c06b))
* **player:** 优化暂停与自动连播时的控制栏显隐，支持常驻底部进度条 ([6c67c3a](https://github.com/marchen-dev/marchen-player/commit/6c67c3a290a9e339c8d3fc395cda1816f012a989))
* **player:** 共享远程预读缓存并优化跳转与卡顿恢复 ([478ebbe](https://github.com/marchen-dev/marchen-player/commit/478ebbed8b86903ec087b0701be4c70aad50e5a9))
* **player:** 关闭播放时返回来源页面并恢复浏览位置 ([a41fe5d](https://github.com/marchen-dev/marchen-player/commit/a41fe5d74545c0914b988767616af086462f9490))
* **player:** 显示缓冲区间和网速并优化悬停预览 ([edff4e0](https://github.com/marchen-dev/marchen-player/commit/edff4e071363f627639e2290223d78812444133c))

# [1.3.0](https://github.com/marchen-dev/marchen-player/compare/v1.2.1...v1.3.0) (2026-12-31)


### Bug Fixes

* **danmaku:** 复制成功在悬停按钮反馈，保留播放器与官网的失败提示 ([89b9620](https://github.com/marchen-dev/marchen-player/commit/89b962096379846f7cb585288b60aab363721be2))
* **history:** 定位期间只保存已确认的播放进度 ([5ff5a07](https://github.com/marchen-dev/marchen-player/commit/5ff5a076fd509c432f8e403bfad4101015184070))
* **media:** 区分远程范围错误与失效租约并限制重复重试 ([68d98af](https://github.com/marchen-dev/marchen-player/commit/68d98af3857c7d404bdc71104ed7a6366a71a638))
* **player:** 加载视频和重连期间允许拖动桌面窗口 ([fcf8492](https://github.com/marchen-dev/marchen-player/commit/fcf849295c584ff1fd891103073e070ddfde7183))
* **player:** 统一翻译和缓存确认弹窗，隔离通知与弹窗快捷键 ([42d12b6](https://github.com/marchen-dev/marchen-player/commit/42d12b61f6b627e3ae540ceb09d5861f60d53c63))
* **player:** 修复 Windows 分数缩放下拖动窗口持续变大 ([f1220a8](https://github.com/marchen-dev/marchen-player/commit/f1220a873a0b7d74439d85c4e10cc153276b990f))
* **player:** 展开错误详情时保持标题和操作按钮位置稳定 ([a9a5056](https://github.com/marchen-dev/marchen-player/commit/a9a5056556404e821a7e5a3ff4b1fa02823049b4))
* **player:** 弹窗打开时暂停播放并按原状态恢复 ([2f11c65](https://github.com/marchen-dev/marchen-player/commit/2f11c65b8a35b76341bf1441952c5cc24733bfa7))
* **player:** 避免拖动音量和进度滑块边缘时误触拖拽 ([ecad83e](https://github.com/marchen-dev/marchen-player/commit/ecad83eb52f8d207796fb0375270ecc4f2bbf7ab))
* **site:** 将官网试玩加载背景换为《FX战士久留美》画面 ([f62d335](https://github.com/marchen-dev/marchen-player/commit/f62d335d47f05d3fa0f960ccc888e97c5d849c98))
* **subtitles:** 识别误标的 MP4，隔离内嵌扫描失败并保留外挂字幕 ([8823e4d](https://github.com/marchen-dev/marchen-player/commit/8823e4d60e449236c8215d16c444857aca12dba6))
* **subtitles:** 修复外挂和内嵌 SRT 定位标签显示异常并更新 1.3.0 说明 ([3ec0431](https://github.com/marchen-dev/marchen-player/commit/3ec0431e8ecc853afe7cc98be7df1d97c380702e))
* **subtitles:** 避免窗口拖动时画布尺寸抖动导致字幕闪烁 ([5afab6e](https://github.com/marchen-dev/marchen-player/commit/5afab6e8f0c459b9d9dc4bbe007059eb34b80b8c))
* **translation:** 修复热更新时翻译服务和下载确认状态残留 ([36e7c9d](https://github.com/marchen-dev/marchen-player/commit/36e7c9d4e65d261727e8cdb81a92f89a75b0255a))
* **web:** 保留 EdgeOne 备用部署的默认分文件缓存策略 ([66e4e0a](https://github.com/marchen-dev/marchen-player/commit/66e4e0a32d3aaede7bb4f4f4698d0084bc96d286))
* **web:** 将客户端下载入口指向官网下载区 ([9f6c144](https://github.com/marchen-dev/marchen-player/commit/9f6c1441a408b9242c22a741ef67fd3733245bbb))
* **web:** 移除示例番剧开播时的拖入视频引导 ([60f19a9](https://github.com/marchen-dev/marchen-player/commit/60f19a9444beea06294b0488467668d1629d5b08))


### Features

* **danmaku:** 按视频记住直接播放选择，关闭弹窗仅跳过本次 ([bd89bf3](https://github.com/marchen-dev/marchen-player/commit/bd89bf37830bdc9ad66991bc6420a8771191fd67))
* **library:** 增加影视库首屏及封面加载骨架屏 ([1bee32b](https://github.com/marchen-dev/marchen-player/commit/1bee32bedbf50c91b2cdd0c380e39340173421ec))
* **player:** 支持桌面端拖动画面移动窗口并隔离点击手势 ([9b937ea](https://github.com/marchen-dev/marchen-player/commit/9b937ea26a5e232eae9b224f75efb228328aab5c))
* **player:** 优化播放控件、分段选择器及拖拽交互 ([f20a137](https://github.com/marchen-dev/marchen-player/commit/f20a137390f43900ce96982c62b0314d91b7eaf7))
* **player:** 统一弹幕匹配、屏蔽和列表弹窗设计 ([393d52a](https://github.com/marchen-dev/marchen-player/commit/393d52a2d41cfc7f17cc6850516020e76d7b0c2c))
* **player:** 统一播放提示队列与弹幕、字幕导入反馈 ([f2c533c](https://github.com/marchen-dev/marchen-player/commit/f2c533c48f8bd1efd368d82c7d19fe266dad53ce))
* **player:** 统一播放器玻璃材质并让提示避开设置侧栏 ([f759b4e](https://github.com/marchen-dev/marchen-player/commit/f759b4e6a2f6a935146580dfc01ce9180a76827f))
* **player:** 重构弹幕选择弹窗并支持从视频链接导入弹幕 ([84f2873](https://github.com/marchen-dev/marchen-player/commit/84f28736491570b49a4712021be9d547273e8773))
* **player:** 调整弹幕匹配提示时长并按视频记住主动关闭 ([cf71ce0](https://github.com/marchen-dev/marchen-player/commit/cf71ce04848f708b6fee69315c08da9353fb2119))
* **player:** 精简音量与长按加速提示，统一播放通知并避让控制栏 ([dd3a958](https://github.com/marchen-dev/marchen-player/commit/dd3a95818571aef0e8affb662df2cc71af7fd969))
* **player:** 默认优先播放视频并提示后台匹配的剧集与弹幕数量 ([355f1d2](https://github.com/marchen-dev/marchen-player/commit/355f1d2c7e6e25dd327f24a1c38758b9f0d66dbe))
* **player:** Web 和桌面端记住音量并在开播前恢复 ([937a90d](https://github.com/marchen-dev/marchen-player/commit/937a90df1d2e2629e745eba63343f2042fcd7ba4))
* **sidebar:** 在桌面侧栏设置上方提供播放记录入口 ([6253388](https://github.com/marchen-dev/marchen-player/commit/62533887271148697ee0df4959868f15f78114f0))
* **site:** 支持产品截图放大预览 ([3ebd029](https://github.com/marchen-dev/marchen-player/commit/3ebd029114483d57e3edec756d70f6d46529d575))
* **site:** 移动端优先打开网页版，区分访问设备与桌面下载目标 ([a5d984d](https://github.com/marchen-dev/marchen-player/commit/a5d984d28a12834331ce9367eb3100d3f2b6dccb))
* **subtitles:** 识别外挂字幕和本地弹幕的文本编码，统一桌面与 Web 解码 ([df366e1](https://github.com/marchen-dev/marchen-player/commit/df366e11b78f0080157d819608feded89332e8e9))
* **web:** 更换示例番剧为《FX战士久留美》片段并调整官网试玩起点 ([cca6360](https://github.com/marchen-dev/marchen-player/commit/cca636043025018611fe13b99e4a87da7b4553de))


### Performance Improvements

* **library:** 用复合索引读取进度并按需加载影视库截图 ([e099d70](https://github.com/marchen-dev/marchen-player/commit/e099d7010af2927702eec56902efb17f753edc81))
* **library:** 预加载影视库首屏并批量读取缓存截图，减少切换时的灰卡闪烁 ([6867c78](https://github.com/marchen-dev/marchen-player/commit/6867c78d6b06f6d6620565db4ddd3c4406a960bf))
* **media:** 以强 ETag 和资源地址复用远程视频识别指纹 ([4302f7b](https://github.com/marchen-dev/marchen-player/commit/4302f7bbe2fcdb6382d5644bbdbd93a3bf6a4ca4))
* **media:** 按需创建媒体输入和元数据，复用读取租约 ([3d615a2](https://github.com/marchen-dev/marchen-player/commit/3d615a28ccc30a8fecfc6ea21757c32ddf95697f))
* **player:** 共享远程视频前缀并将后台识别与首帧加载解耦 ([4d04ff5](https://github.com/marchen-dev/marchen-player/commit/4d04ff585a0e57e28a0536aacbce4b31192bfd3a))


### Reverts

* Revert "docs: 将中英文 README 封面换为夜间版" ([0d45272](https://github.com/marchen-dev/marchen-player/commit/0d45272a41d83fa65f6bae9c24c2102da0854659))

## [1.2.1](https://github.com/marchen-dev/marchen-player/compare/v1.2.0...v1.2.1) (2026-12-26)


### Bug Fixes

* **player:** 扩大远程正片读取缓存并延长兼容内核解码超时 ([d2b9383](https://github.com/marchen-dev/marchen-player/commit/d2b938311bd93d2762fde383169eac94a84024bf))
* **player:** 格式识别失败时尝试原生播放并补充 Sentry 诊断 ([4b8cc38](https://github.com/marchen-dev/marchen-player/commit/4b8cc381fe756ba86c7ca6e964991d52411eceb7))


### Features

* **history:** 从实际播放画面更新缩略图并用分集剧照和海报补图 ([34ab78f](https://github.com/marchen-dev/marchen-player/commit/34ab78f1048b6261725a714161fbe017dce6eea8))
* **library:** 持久化影视库图片缓存，合并清理入口并添加加载微光 ([26b10be](https://github.com/marchen-dev/marchen-player/commit/26b10bed2bbc8f8872916701762e1c7692b38399))
* **player:** 按开发者模式显示诊断信息，精简音轨选择并展示视频编码 ([a0cd975](https://github.com/marchen-dev/marchen-player/commit/a0cd9753acd3cf2acb0cb84990184ddabaad2588))
* **settings:** 在通用设置中增加可持久化的开发者模式开关 ([f14f478](https://github.com/marchen-dev/marchen-player/commit/f14f478f6758346b4aea029e1c2920995e33246a))

# [1.2.0](https://github.com/marchen-dev/marchen-player/compare/v1.1.17...v1.2.0) (2026-12-25)


### Bug Fixes

* **audio:** 按声道布局混缩立体声并优化音轨选择器 ([bd6aadb](https://github.com/marchen-dev/marchen-player/commit/bd6aadb4c1836864f68a22761933c89a28406af4))
* **ui:** 保留拖放区域子组件状态并支持拖动标题栏 ([6c0c532](https://github.com/marchen-dev/marchen-player/commit/6c0c532525bf9bacc48ee359ede4f8170be0193b))


### Features

* **dialog:** 点击遮罩时提示使用关闭按钮 ([9b94962](https://github.com/marchen-dev/marchen-player/commit/9b9496292bcecba3523305315029ff8e8d8da5c8))
* **library:** 让首页继续观看进度条跟随 Banner 主题色 ([4d2fb36](https://github.com/marchen-dev/marchen-player/commit/4d2fb36f76a4358479241b257181b2448d6844f4))
* **library:** 优化可播放剧集的剧照展示并让选集跟随横幅配色 ([f489151](https://github.com/marchen-dev/marchen-player/commit/f489151dae325dc2ad7463a7ef86cd22dda2b422))
* **library:** 补充播放入口、横幅及选集交互埋点和统计说明 ([17ec445](https://github.com/marchen-dev/marchen-player/commit/17ec445e70421909f5373db05599d46720b40042))
* **library:** 重构影视库浏览和详情页并接入 TMDB 海报与剧照 ([2db76dc](https://github.com/marchen-dev/marchen-player/commit/2db76dc40320197cdcce0d9a37d277cc3923a072))
* **media-sources:** 支持自定义列表列宽和按媒体属性排序 ([4164eec](https://github.com/marchen-dev/marchen-player/commit/4164eeccbd3eab0d0f078e183e0d5a77aa09a603))
* **player:** 支持从历史记录加载时跳过续播进度 ([2a219c3](https://github.com/marchen-dev/marchen-player/commit/2a219c37e687963b2dae897cd1e4e3d733b55063))
* **player:** 支持按视频比例自动调整和恢复桌面窗口 ([bda7cd8](https://github.com/marchen-dev/marchen-player/commit/bda7cd88f912125f2ff19791fc7cb40fc8eb6622))
* **subtitles:** 按索引分段加载远程 Matroska 文本字幕并补读失败事件 ([dafe527](https://github.com/marchen-dev/marchen-player/commit/dafe527e259566a4371166a7e089212d3e30fe07))
* **telemetry:** 补充远程字幕、音频混缩和播放跳转统计 ([383b1df](https://github.com/marchen-dev/marchen-player/commit/383b1df3104c626245625bae5a123245afad9f92))
* **update:** 支持 Windows 正常退出时静默安装更新 ([00d3b1c](https://github.com/marchen-dev/marchen-player/commit/00d3b1cfe4a6c175aa63c21547d99d46129ad76c))

## [1.1.17](https://github.com/marchen-dev/marchen-player/compare/v1.1.16...v1.1.17) (2026-12-24)


### Bug Fixes

* **danmaku:** 在链接输入框提示支持 B 站和优酷 ([8b0fb42](https://github.com/marchen-dev/marchen-player/commit/8b0fb4253c3f41d4b582b139540988fbf330f9ac))
* **desktop:** 修复切换路由后双击视频无法切换播放的问题 ([25bc51c](https://github.com/marchen-dev/marchen-player/commit/25bc51c60b253a44b916f8ea3148b3c44d3260ba))
* **media-sources:** 修复滚动目录后标题栏无法拖动的问题 ([f931999](https://github.com/marchen-dev/marchen-player/commit/f9319991c5d8feb9691bf821e41cfb30897a3534))
* **playback-core:** 合并原生拖动定位请求并忽略过期的 seeked 事件 ([5255b6e](https://github.com/marchen-dev/marchen-player/commit/5255b6ee7b20ce3cc9b020d6f6f45b6b4597a54e))
* **player:** 避免控制栏拖动时重复更新截图避让区域导致卡死 ([fe5b50c](https://github.com/marchen-dev/marchen-player/commit/fe5b50c45357e17b70f87a58107dc3c46de6e879))
* **settings:** 准备更新时隐藏尚未确定的下载进度 ([a06fec1](https://github.com/marchen-dev/marchen-player/commit/a06fec127d3b1561f4acdfa2696f2d9f098c5d8d))


### Features

* **media-sources:** 直接恢复浏览目录，整合来源管理、搜索和排序 ([fb0e8f9](https://github.com/marchen-dev/marchen-player/commit/fb0e8f9f62c18e0316d2774ebb7a5e21b4f47030))
* **media-sources:** 添加条目右键菜单、详情和从头播放 ([8d2ce4e](https://github.com/marchen-dev/marchen-player/commit/8d2ce4ec5aa4f0d0bda8b528b996bf34f7d84b9d))
* **player:** H5 内核拖动进度条时实时更新画面，松手恢复播放状态 ([df5c797](https://github.com/marchen-dev/marchen-player/commit/df5c79703cf4f297abe29a66b2479ae9d0430e91))
* **site:** 添加官网中英文分享图 ([dfddc5f](https://github.com/marchen-dev/marchen-player/commit/dfddc5fb63773ea2669593631daae11ff8d31605))
* **telemetry:** 检测桌面端主进程和渲染进程卡死并记录播放操作 ([7ff46fa](https://github.com/marchen-dev/marchen-player/commit/7ff46fa9f2151b66ab4eb156479c44325ec261ff))

## [1.1.16](https://github.com/marchen-dev/marchen-player/compare/v1.1.15...v1.1.16) (2026-12-22)


### Bug Fixes

* **player:** 缩小进度条交互区域，减少拖动控制栏时的误触 ([a56252b](https://github.com/marchen-dev/marchen-player/commit/a56252bcac99121ac05c0c38454d5ccf305ccac9))
* **subtitles:** 增大文本字幕默认字号与描边 ([ddbbf16](https://github.com/marchen-dev/marchen-player/commit/ddbbf1612a88ec90a3c77194c590f6be47c75565))
* **update:** Windows 应用内更新静默安装并重启 ([f7e3039](https://github.com/marchen-dev/marchen-player/commit/f7e30391a9bcf4c38575750e557935199e3af25a))


### Features

* **player:** 支持播放中拖入并启用外挂字幕和本地弹幕 ([758177c](https://github.com/marchen-dev/marchen-player/commit/758177c57370fc7c4ef789b227240b5eaf080679))
* **subtitles:** 补充符号字体并支持桌面端按需加载系统字体 ([649f4bc](https://github.com/marchen-dev/marchen-player/commit/649f4bcf69f07b3b10824b9230a02e1ab7227dac))


### Performance Improvements

* **media:** 延迟解析 MKV 附件与元数据，减少开播读取开销 ([c342858](https://github.com/marchen-dev/marchen-player/commit/c34285859925fbc8888166c90810f4fc36aeb37b))
* **player:** 复用预览解码会话并按最近关键帧生成缩略图 ([4f5209c](https://github.com/marchen-dev/marchen-player/commit/4f5209c64a0c985033154bb4780a09f9c6845f8d))

## [1.1.15](https://github.com/marchen-dev/marchen-player/compare/v1.1.14...v1.1.15) (2026-12-19)


### Bug Fixes

* **danmaku:** 保留原文并在上屏时应用繁简和翻译偏好 ([5267d3f](https://github.com/marchen-dev/marchen-player/commit/5267d3fdd7fe45ed6dd5b0da1d2c6c16b7620855))
* **danmaku:** 暂停后方关联弹幕并优化轨道预排和小窗口布局 ([f79177c](https://github.com/marchen-dev/marchen-player/commit/f79177c9420d7ed8db86a641c5de00937abdc9fd))
* **danmaku:** 缓冲时暂停弹幕并去重播放状态更新 ([1b31982](https://github.com/marchen-dev/marchen-player/commit/1b31982a8bb37a5cae985dffd17e5b47c7d9b091))
* **player:** 限制音轨探测开销并在切换前校验音频数据 ([03102b7](https://github.com/marchen-dev/marchen-player/commit/03102b78d86607e62999e03ecef92953596b0194))
* **player:** 音频首帧读取失败时释放未呈现的视频帧 ([d913555](https://github.com/marchen-dev/marchen-player/commit/d913555f9b4112152a0c5ce3ed0cd73b922ed778))
* **player:** 兼容内核跳转、变速和切换音轨时保留画面，避免黑闪 ([9b7e8b0](https://github.com/marchen-dev/marchen-player/commit/9b7e8b053738dff802ac3947a13949a24544b5bf))
* **player:** HEVC 视频在 WebCodecs 解码失败时自动回退到 WASM 软解 ([3033418](https://github.com/marchen-dev/marchen-player/commit/3033418239345576de5d7200199c45944e10c895))


### Features

* **site:** 接入 PostHog 并关联官网试玩与播放器事件 ([5d00b53](https://github.com/marchen-dev/marchen-player/commit/5d00b536e6a9866f4a6c4baa47b3b3539a0062c8))
* **site:** 新增中英文官网、嵌入式示例播放与 R2 下载镜像 ([30b190b](https://github.com/marchen-dev/marchen-player/commit/30b190b8a13e48a2527a4bacfb3b35e39d4f7d34))
* **web:** 示例番剧开播时并行加载 Web 专属弹幕快照 ([dfb77af](https://github.com/marchen-dev/marchen-player/commit/dfb77afddb0be3d0c7018425ebc2156d955ba310))


### Performance Improvements

* **danmaku:** 批量测量并复用布局缓存，补充浏览器性能基准 ([2b388ab](https://github.com/marchen-dev/marchen-player/commit/2b388ab2d629018ba264f72008a0fa9b1a9108bb))
* **danmaku:** 复用排序键并跳过格式异常的弹幕 ([a6d085f](https://github.com/marchen-dev/marchen-player/commit/a6d085f6383236ce70bb7f7a49ebbc8a599de75f))
* **player:** 升级 HEVC SIMD 软解并优化兼容内核预取与倍速切换 ([0025d48](https://github.com/marchen-dev/marchen-player/commit/0025d48f723cb007f6f0b625de32580407c5c975))
* **player:** 兼容内核按媒体时间跳过过期视频帧并统计丢帧 ([b1d0677](https://github.com/marchen-dev/marchen-player/commit/b1d06770016f125fe3c6a738d2d16f30bbadb1bd))
* **player:** 减少兼容内核逐帧播放调用并延后进度通知 ([2cd468b](https://github.com/marchen-dev/marchen-player/commit/2cd468bce0d57781b4fd0b9a4cec0e2fcc017ddb))

## [1.1.14](https://github.com/marchen-dev/marchen-player/compare/v1.1.13...v1.1.14) (2026-12-19)


### Bug Fixes

* **update:** Windows 差分更新关闭多段范围请求，不再每次下载完整安装包 ([a02e950](https://github.com/marchen-dev/marchen-player/commit/a02e95032498a551ac343479cf9617345ad67b4f))


### Features

* 右下角远程通知，内容由 PostHog flag 下发 ([974986d](https://github.com/marchen-dev/marchen-player/commit/974986d1aef8fe6d0a039ec70ad958aa57350478))
* **player:** 兼容内核支持 Dolby TrueHD，默认音轨为空时自动换轨 ([39e8bda](https://github.com/marchen-dev/marchen-player/commit/39e8bdaeab8284a266d73c987e4edb49f7e208f5))
* **telemetry:** 支持读取 PostHog flag 的 payload 作为远程配置 ([bcc68d4](https://github.com/marchen-dev/marchen-player/commit/bcc68d413580dbb95237a5b358908d7b6db23252))
* **telemetry:** 桌面更新的检查、下载与安装埋点 ([004d924](https://github.com/marchen-dev/marchen-player/commit/004d92442bbf30733e04dba1d525fe596f3f2025))
* **update:** Windows / Linux 先从 R2 镜像检查与下载更新，失败回退 GitHub ([0beee79](https://github.com/marchen-dev/marchen-player/commit/0beee79e7fef7c46ea4c46fa20c635bb8532127b))


### Performance Improvements

* **sample:** 示例视频的分段读取不带 If-Match，避免逐段跨域预检 ([2a4cdc4](https://github.com/marchen-dev/marchen-player/commit/2a4cdc4a02212ddb2e77c696340e308e9bb4b36b))

## [1.1.13](https://github.com/marchen-dev/marchen-player/compare/v1.1.12...v1.1.13) (2026-12-18)


### Bug Fixes

* **danmaku-engine:** 轨道高度跟随当前字号，调整字号后单行弹幕不再多占一轨 ([413d726](https://github.com/marchen-dev/marchen-player/commit/413d72603697aa93959701d4963283108cd6ec28))
* **player:** 点击激活窗口时不触发画面单击暂停 / 播放 ([cb143d8](https://github.com/marchen-dev/marchen-player/commit/cb143d87479e5c02d9b46d46423cfb8ff42a27ea))
* **remote:** 网络链接打开失败时带错误码穿过 IPC ([d87a1ef](https://github.com/marchen-dev/marchen-player/commit/d87a1ef1948691e9daccd16f52ab4436a94c3625))


### Features

* **player:** 重做加载失败界面，按原因给出具体说明 ([ba9ec91](https://github.com/marchen-dev/marchen-player/commit/ba9ec9108153b7978e12297194433ce08df7f55f))
* **sample:** 新增示例视频来源与加载链路 ([8a53ceb](https://github.com/marchen-dev/marchen-player/commit/8a53ceb60b248633efcd3989ac09e66d1add8fea))
* **settings:** 关于页新增 QQ 交流群入口 ([ee3b226](https://github.com/marchen-dev/marchen-player/commit/ee3b2269d03d900e40fc95e8b64547f3198ff7d3))
* **web:** 空态新增「试试示例视频」，观看中引导下载桌面客户端 ([cb222ee](https://github.com/marchen-dev/marchen-player/commit/cb222ee5f240f90c9119b1b32f002591888566cd))

## [1.1.12](https://github.com/marchen-dev/marchen-player/compare/v1.1.11...v1.1.12) (2026-12-15)


### Bug Fixes

* **player:** 修复截图中半透明弹幕发黑 ([63484e9](https://github.com/marchen-dev/marchen-player/commit/63484e92089f3f5de158b01452e1df7a8b560ddc))
* **web:** 重置应用后立即刷新，避免数据库已关闭时继续操作 ([6f2e2e8](https://github.com/marchen-dev/marchen-player/commit/6f2e2e8e5d8d3a27ffe7354d636d5d2e39f5f225))

## [1.1.11](https://github.com/marchen-dev/marchen-player/compare/v1.1.10...v1.1.11) (2026-12-12)


### Features

* **player:** 新增播放器截图 ([28614ee](https://github.com/marchen-dev/marchen-player/commit/28614ee8ad057f9c8c31071b4919ef05dc12c098))

## [1.1.10](https://github.com/marchen-dev/marchen-player/compare/v1.1.9...v1.1.10) (2026-11-21)


### Bug Fixes

* **player:** 自动滚动展示链接弹幕导入反馈 ([8c451e9](https://github.com/marchen-dev/marchen-player/commit/8c451e9e4d638eecb3d714cb721727be7b617d6c))
* **player:** 按实际播放时间预排兼容内核音频 ([3a28918](https://github.com/marchen-dev/marchen-player/commit/3a2891840ee9c78fa84ecac892a1d238947b5bd0))


### Features

* **player:** 长按右方向键临时切换至 3 倍速 ([f455256](https://github.com/marchen-dev/marchen-player/commit/f455256085a682e5ce9162960634f3de1b10200e))
* **player:** 在播放偏好中加入键盘快捷键弹窗 ([436c3c2](https://github.com/marchen-dev/marchen-player/commit/436c3c2f800aa8f42c0f9cfb82656ff574b9c39a))
* **player:** 调整弹幕显示区域和字号滑块 ([56fc83d](https://github.com/marchen-dev/marchen-player/commit/56fc83d80b6208657ace13795a40d8497920ba22))

## [1.1.9](https://github.com/marchen-dev/marchen-player/compare/v1.1.8...v1.1.9) (2026-11-17)


### Features

* **media-sources:** 服务器地址未写协议时默认补全 http:// ([4ac3670](https://github.com/marchen-dev/marchen-player/commit/4ac3670fbc8ce67daf057dac7ce6573a6c537b96))
* **player:** 重构弹幕与字幕设置界面，改用滑块与分组布局 ([8b413bf](https://github.com/marchen-dev/marchen-player/commit/8b413bfba9298569deb26bade13d8aed46859177))
* **update:** Windows / Linux AppImage 发现新版本后自动后台下载，安装仍由用户确认 ([3aaed67](https://github.com/marchen-dev/marchen-player/commit/3aaed67ecb3d283206f7304fdf564b87605943de))

## [1.1.8](https://github.com/marchen-dev/marchen-player/compare/v1.1.7...v1.1.8) (2026-11-15)


### Bug Fixes

* **i18n:** 界面文案里的「本机」统一改为「本地」 ([7cf9725](https://github.com/marchen-dev/marchen-player/commit/7cf9725172ca5c5fc5946d0aa405b4c6491d462a))
* **player:** 窗口尺寸变化时保留弹幕并在停稳后按新尺寸恢复 ([979e767](https://github.com/marchen-dev/marchen-player/commit/979e76772a3d53e2c727c0055e7b1bd35f671158))


### Features

* **danmaku:** 新增弹幕翻译设置入口、列表对照与翻译模型清理 ([3e81d93](https://github.com/marchen-dev/marchen-player/commit/3e81d93ef47558c09c51fdd1402cc901e4e52963))
* **danmaku:** 新增弹幕翻译服务并接入渲染器 ([e34f6d0](https://github.com/marchen-dev/marchen-player/commit/e34f6d09d88f571231c3513aded09dc4456a9d6c))
* **i18n:** 文案包补全全部界面的简体中文与英文文案 ([3293ec5](https://github.com/marchen-dev/marchen-player/commit/3293ec53420dfdf53172b65183ebb12d7cb13f20))
* **i18n:** 主进程语言同步、镜像与应用菜单多语言 ([f7b7c14](https://github.com/marchen-dev/marchen-player/commit/f7b7c1460c7e4c3ab176e9e29dc513e8d1d7afbf))
* **i18n:** 放开界面语言，正式构建跟随系统语言并提供语言选项 ([8acaf91](https://github.com/marchen-dev/marchen-player/commit/8acaf91728893ad9624975bb4ed2974db38bb910))
* **i18n:** 新增 @marchen/i18n 文案包与语言解析 ([67f3a32](https://github.com/marchen-dev/marchen-player/commit/67f3a32ebb8299bcb8243c10651b0e30a6195e4d))
* **i18n:** renderer 接入界面语言 ([df4dc7a](https://github.com/marchen-dev/marchen-player/commit/df4dc7aaf056d17a1b0e03cabc9a1c7a81a2160d))
* **main:** 主进程的对话框与失败提示跟随界面语言，下载失败原因带错误码保存 ([fa00709](https://github.com/marchen-dev/marchen-player/commit/fa007097e44c10b69a5c340b5eeaaec9ac2537d2))
* **player:** 数量格式、默认字幕轨道与弹幕字形跟随界面语言 ([278c1c3](https://github.com/marchen-dev/marchen-player/commit/278c1c3d096b456eb47b56189d9723e73b1d3388))
* **renderer:** 播放器、影视库、媒体源、下载等全部界面迁移到文案包 ([2ff3abd](https://github.com/marchen-dev/marchen-player/commit/2ff3abd82a8e1a85b0be95c8fe71e50bf53a540c))
* **settings:** 设置弹窗迁移到文案包并新增语言选项 ([545b7b2](https://github.com/marchen-dev/marchen-player/commit/545b7b2bb7d417ad5fabcf6108fb2ed951325515))
* **shared:** 带错误码的用户错误，跨进程保留并按界面语言显示 ([261b736](https://github.com/marchen-dev/marchen-player/commit/261b736090c79dd2b8761d20398280f7f65fa61b))
* **telemetry:** Sentry 增加界面语言标签，错误可按语言筛选 ([ad52865](https://github.com/marchen-dev/marchen-player/commit/ad5286565ea25485dc288eef466517628f711001))
* **translation:** 接入 Bergamot 翻译引擎与后台调度 ([f86b428](https://github.com/marchen-dev/marchen-player/commit/f86b428832e5e16adf45c100662c9261dd7a05d8))
* **translation:** 新增翻译资源清单、分段下载与本机存放 ([16f8ca0](https://github.com/marchen-dev/marchen-player/commit/16f8ca04e53f1a36d766ef6e85e13942acbdeb5d))
* **ui:** 新增新功能 New 标记与登记表 ([79b4199](https://github.com/marchen-dev/marchen-player/commit/79b41991a61a62038d0108bc07d02a48b07ca20e))

## [1.1.7](https://github.com/marchen-dev/marchen-player/compare/v1.1.6...v1.1.7) (2026-11-12)


### Bug Fixes

* **player:** 同步窗口按钮显隐并保留原生全屏退出入口 ([a22c8be](https://github.com/marchen-dev/marchen-player/commit/a22c8be46bd4e98570e3407913ef84d63b8c8ccb))
* **player:** 收紧控制栏高度并在鼠标离窗时隐藏 ([b6cf3d4](https://github.com/marchen-dev/marchen-player/commit/b6cf3d4da43cf3f3930eb1b86b34e5fbdc8161b5))
* **player:** 保留侧栏动画并在展开时隐藏 Windows 窗口按钮 ([579a569](https://github.com/marchen-dev/marchen-player/commit/579a56913a3f73e85301f4de6a71ec157da25ea3))
* **player:** 恢复 Windows 窗口按钮透明样式 ([cbc0ffe](https://github.com/marchen-dev/marchen-player/commit/cbc0ffe33b2f062a53b4350266bf2627846e64af))

## [1.1.6](https://github.com/marchen-dev/marchen-player/compare/v1.1.5...v1.1.6) (2026-11-09)


### Features

* **api:** 自动线路改为对冲请求并记住更快的线路 ([3f3f16d](https://github.com/marchen-dev/marchen-player/commit/3f3f16d785827b85d38cb2df42e207705ab61a32))
* **downloads:** 下载页只显示已下载进度并去掉校验概念 ([59e2498](https://github.com/marchen-dev/marchen-player/commit/59e24984ee2247d1c5dad00055d4cb7710dbb70a))
* **subtitles:** 支持本地 MKV 内嵌 PGS 图片字幕 ([566e6a6](https://github.com/marchen-dev/marchen-player/commit/566e6a625e4248cc7b27b065897d2637715eaca2))
* **telemetry:** 上报不支持的内嵌字幕轨并细分字幕失败原因 ([ae0bb82](https://github.com/marchen-dev/marchen-player/commit/ae0bb8237079bb28a9e8e058c9ada3eb04f5fb09))

## [1.1.5](https://github.com/marchen-dev/marchen-player/compare/v1.1.4...v1.1.5) (2026-11-09)


### Bug Fixes

* **player:** 增大进度条与时间的间距并固定时间列宽度 ([dc3b404](https://github.com/marchen-dev/marchen-player/commit/dc3b40410fbc8f3be1fc779efbcd72aa9569c36b))
* **subtitle:** 支持 zlib 与头部剥离压缩的内嵌字幕轨 ([ad18653](https://github.com/marchen-dev/marchen-player/commit/ad18653e35a1e9f8ec2094710d7b1e646c559897))


### Features

* **danmaku:** 匹配弹窗支持本地导入开播并改善文件容错 ([c53ba84](https://github.com/marchen-dev/marchen-player/commit/c53ba8424f854c2adedc7ac81e1cf67ce4d7645a))
* **danmaku:** 弹幕字体大小档位扩充至 200% ([2aa3e39](https://github.com/marchen-dev/marchen-player/commit/2aa3e398ea8a3474f2c21159e41e84a017faf448))
* **player:** 默认开启点击画面暂停或播放 ([b4495c3](https://github.com/marchen-dev/marchen-player/commit/b4495c35fe6693bca65df52b4edd17aa2256ea0f))

## [1.1.4](https://github.com/marchen-dev/marchen-player/compare/v1.1.3...v1.1.4) (2026-11-07)


### Bug Fixes

* **web:** 标签页图标去掉白色底板并铺满画布，深浅色标签栏下都更清晰，主屏幕图标保留底板 ([d692b07](https://github.com/marchen-dev/marchen-player/commit/d692b0706742c0af9accd3e8b1a508f6c7bd5b3a))


### Features

* **api:** 弹弹play 代理请求按 dandan-proxy v1 规范签名，过期签名按服务器时间纠偏重试一次 ([ae8af8c](https://github.com/marchen-dev/marchen-player/commit/ae8af8c94b9866c79188e4be3fb619b34d5bc61c))
* **web:** 手机访问网页版时弹窗提示改用电脑打开，可分享链接或仍要继续，手机上不再弹出桌面客户端推广 ([9979216](https://github.com/marchen-dev/marchen-player/commit/99792160aa9d6e9ed5588966137994b239937a3c))

## [1.1.3](https://github.com/marchen-dev/marchen-player/compare/v1.1.2...v1.1.3) (2026-11-02)


### Bug Fixes

* **player:** 进度条悬停预览框缩小到 160×90，不再遮挡控制栏大半按钮 ([a5dcd59](https://github.com/marchen-dev/marchen-player/commit/a5dcd5995378e376aceb5533c00175c7fe785b8a))
* **player:** 首页猫耳标志悬停变为品牌色时播放三角填白，深色主题下不再显示为黑洞 ([307978f](https://github.com/marchen-dev/marchen-player/commit/307978fb39f2741199d73a7e582c7e416f23c308))


### Features

* **theme:** 统一深浅色主题 token，zinc 分层色阶并新增 field/raised，收编设置、侧栏与播放器色板，修正深色开关与分段选中，写入颜色约定，归档变更 ([b70da85](https://github.com/marchen-dev/marchen-player/commit/b70da8524e4bc01520555a0a9951fe8ab52ecde5))

## [1.1.2](https://github.com/marchen-dev/marchen-player/compare/v1.1.1...v1.1.2) (2026-11-01)


### Bug Fixes

* **desktop:** acquire single-instance lock before startup ([9bcab20](https://github.com/marchen-dev/marchen-player/commit/9bcab2056248e0ffc51b282784538eb9f8fef6af))
* **subtitles:** Jellyfin/Emby 内嵌字幕由服务端提供，不再提示远程视频不支持内嵌字幕，归档变更 ([9b2f94b](https://github.com/marchen-dev/marchen-player/commit/9b2f94b62d5c4f135ad775a013c0fb92f9f302d6))
* **subtitles:** skip zero-duration ASS events without disabling track ([0c599e9](https://github.com/marchen-dev/marchen-player/commit/0c599e99fc40d7ea31304aea6753f037d3fb504e))


### Features

* **icon:** 全平台统一为新应用图标，首页空状态悬停显示品牌色标志 ([2c37090](https://github.com/marchen-dev/marchen-player/commit/2c3709016bb902f3925d1bd26392a8f17b4b32ea))
* **player:** 加载失败改为在加载界面原地显示，按来源与错误码给出原因和操作，归档变更 ([cba2baa](https://github.com/marchen-dev/marchen-player/commit/cba2baab3f42b79353e5436a8a6a9e0f816ee225))
* **player:** 加载界面拉开层级并修复读取进度副标题闪烁，先播放按钮改为弹幕后台加载，归档变更 ([d8d60e6](https://github.com/marchen-dev/marchen-player/commit/d8d60e6dc1672d7d019a46165d98f2530e18ee43))
* **player:** 进度条预览框固定尺寸并保留旧帧，拖动收缩为时间气泡，控制栏隐藏忽略指针抖动，归档变更 ([04d853a](https://github.com/marchen-dev/marchen-player/commit/04d853a5179bc68df4f2e3a789e9c2c3f8fdc65d))

## [1.1.1](https://github.com/marchen-dev/marchen-player/compare/v1.1.0...v1.1.1) (2026-10-31)


### Bug Fixes

* **player:** 方向键快进快退不再唤起控制栏 ([10da286](https://github.com/marchen-dev/marchen-player/commit/10da2861e692bf37e984c924f51e2cefdd26e4cf))
* **request:** 最后一次尝试按接口放宽超时，避免手动线路弹幕超时，归档变更 ([d0803e4](https://github.com/marchen-dev/marchen-player/commit/d0803e433e4caa5250f4b52f586acf7a8785154e))
* **subtitle:** SRT/VTT 跳过坏块并放宽时间戳，字幕失败上报低基数原因 ([c5583f7](https://github.com/marchen-dev/marchen-player/commit/c5583f78ebbb556c2c75a3a85d85ef4760d03092))


### Features

* **about:** 更新下载进度改为细进度条并补充大小、速度与剩余时间 ([bf9151f](https://github.com/marchen-dev/marchen-player/commit/bf9151f67ce2a62dfb7957653466e6a24aba0984))
* **player:** 加载中直接播放改为先播放、弹幕在后台继续加载，归档变更 ([7fd86c5](https://github.com/marchen-dev/marchen-player/commit/7fd86c5ddd6423ce98015a37e43ddbbd26ace886))
* **player:** 加载界面改为按耗时分段的总进度条，归档变更 ([0ce9594](https://github.com/marchen-dev/marchen-player/commit/0ce9594be365adea73f314f5799a7f8b0e2d3a82))
* **player:** 控制栏自动隐藏延迟从 2.8s 降到 2.5s，归档变更 ([f0f6528](https://github.com/marchen-dev/marchen-player/commit/f0f65280a27ee523a351a17d37227edd7ef36366))
* **telemetry:** 启动时标记 GPU 加速状态，统计软件渲染用户 ([b590c8b](https://github.com/marchen-dev/marchen-player/commit/b590c8ba81cd02a8f1c1fde8bbdf0ff06ac8ac07))
* **telemetry:** 弹幕匹配补充跳过来源、候选数与各阶段耗时，归档匹配遥测变更 ([473c44a](https://github.com/marchen-dev/marchen-player/commit/473c44a153d674f083838129462b4fddf556ab9a))

# [1.1.0](https://github.com/marchen-dev/marchen-player/compare/v1.0.7...v1.1.0) (2026-10-25)


### Features

* **labs:** 「通过 URL 播放」默认开启 ([0a8bed7](https://github.com/marchen-dev/marchen-player/commit/0a8bed7e8b46857732cc409325a3ebc15f5afc14))
* **media-sources:** 新增 Jellyfin、Emby、WebDAV 媒体源 ([b9b9de9](https://github.com/marchen-dev/marchen-player/commit/b9b9de99baa5ed1dd2860b21168bf236547001b5))
* **player:** 新增优先播放视频开关，弹幕在后台加载后接入 ([ec39108](https://github.com/marchen-dev/marchen-player/commit/ec39108a72dfb055f758ca573b342eb4d4149f53))
* **web:** 网页图标改为独立 SVG 来源并补充站点结构化数据 ([833ab07](https://github.com/marchen-dev/marchen-player/commit/833ab07f06812572c8bdbc73f8d2eae9749c2697))
* **web:** 首次访问时推荐下载桌面客户端 ([ff0e07c](https://github.com/marchen-dev/marchen-player/commit/ff0e07c515004a905708e327eb857d4acafa0c62))

## [1.0.7](https://github.com/marchen-dev/marchen-player/compare/v1.0.6...v1.0.7) (2026-10-17)


### Features

* **desktop:** 新增 Linux x64 / arm64 桌面发行 ([#171](https://github.com/marchen-dev/marchen-player/issues/171)) ([8d0d06f](https://github.com/marchen-dev/marchen-player/commit/8d0d06f116ac4c0b207bea4ebc9743bd2d783c50))

## [1.0.6](https://github.com/marchen-dev/marchen-player/compare/v1.0.5...v1.0.6) (2026-10-11)


### Bug Fixes

* **player:** 拖入单个视频时恢复同目录播放列表 ([60327d1](https://github.com/marchen-dev/marchen-player/commit/60327d1aadadf50d99bb54fa1978ee0754f206f5))


### Features

* **danmaku:** 支持全局不透明度调整 ([2d2feed](https://github.com/marchen-dev/marchen-player/commit/2d2feed6c2a770bbc6ddb0cb83d9e3198c26bbc5))
* **danmaku:** 恢复 seek 后的弹幕快照与播放进度 ([91a5c22](https://github.com/marchen-dev/marchen-player/commit/91a5c22b721883691e5a3a0b1f7a00ccd42b0659))
* **player:** 支持画中画与点击画面暂停播放 ([e0f4951](https://github.com/marchen-dev/marchen-player/commit/e0f4951f7e9d9c55d58f2a14539bba63536461c2))
* **player:** 打开播放列表与连播前重新扫描剧集 ([24d827f](https://github.com/marchen-dev/marchen-player/commit/24d827f323c7408100322817e4c2aee8b126c4d2))
* **player:** 播放列表按文件名公共部分分组折叠 ([5a089a5](https://github.com/marchen-dev/marchen-player/commit/5a089a56c5ec24d017074c1e58ebfba66875d4fe))

## [1.0.5](https://github.com/marchen-dev/marchen-player/compare/v1.0.4...v1.0.5) (2026-10-10)


### Bug Fixes

* 同步关于页与分享封面的应用图标 ([889e5a8](https://github.com/marchen-dev/marchen-player/commit/889e5a843d018ecb0c30455e63caa308dc129822))


### Features

* 支持 API 主备线路切换并更新站点域名 ([8b2950f](https://github.com/marchen-dev/marchen-player/commit/8b2950f054e0eff1253f56e5a2dd3f878670a6a3))

## [1.0.4](https://github.com/marchen-dev/marchen-player/compare/v1.0.3...v1.0.4) (2026-10-05)


### Bug Fixes

* **player:** 播放时 toast 使用播放器色板并修正弹幕导入区的行距 ([e768e4e](https://github.com/marchen-dev/marchen-player/commit/e768e4e65eb05b1e9b6c56160442af913a5932e7))


### Features

* **danmaku:** 新增弹幕列表弹窗 ([4e6c240](https://github.com/marchen-dev/marchen-player/commit/4e6c240cb680ecb88b406f2b3c64c29f634b87ae))
* **danmaku:** 新增弹幕屏蔽与悬停工具条 ([9f91089](https://github.com/marchen-dev/marchen-player/commit/9f9108914b0a22380fbc4ad99c286429ede4819f))
* **history:** 新增播放记录弹窗 ([72ada94](https://github.com/marchen-dev/marchen-player/commit/72ada9428ef315498d607916b7793e532bdce43d))

## [1.0.3](https://github.com/marchen-dev/marchen-player/compare/v1.0.2...v1.0.3) (2026-10-04)


### Features

* **danmaku:** 允许固定弹幕与滚动弹幕同排显示 ([aea8e7a](https://github.com/marchen-dev/marchen-player/commit/aea8e7ae2abd695c55167c35e53eb665aae20c6c))
* **danmaku:** 在客户端转换繁体弹幕并支持即时切换 ([3ba9667](https://github.com/marchen-dev/marchen-player/commit/3ba9667e051908bf6597c7ed5f188db0c3c57af5))
* **library:** 将继续观看上限提高至 30 部 ([b7232fd](https://github.com/marchen-dev/marchen-player/commit/b7232fd17dbdf323ea517c64902af09bf389cfbb))

## [1.0.2](https://github.com/marchen-dev/marchen-player/compare/v1.0.1...v1.0.2) (2026-10-02)


### Features

* **feedback:** 新增本地诊断日志与问题反馈入口 ([d37e4b2](https://github.com/marchen-dev/marchen-player/commit/d37e4b270a590edc645e9224f657a62dcf911c1d))
* **library:** 新增卡片右键菜单与媒体来源标记 ([97ddc03](https://github.com/marchen-dev/marchen-player/commit/97ddc03e9a42bc3c150c1aa3eabee0bcc31ac766))
* **settings:** 展示缓存占用并支持分项清理 ([e977d97](https://github.com/marchen-dev/marchen-player/commit/e977d97685f0b269e6931e380ee6764320c24150))

## [1.0.1](https://github.com/marchen-dev/marchen-player/compare/v1.0.0...v1.0.1) (2026-09-29)


### Bug Fixes

* **window:** 修复 Windows 标题栏按钮点击区域 ([29d7b91](https://github.com/marchen-dev/marchen-player/commit/29d7b912da869b7d94775d6258872dc54201161d))

# [1.0.0](https://github.com/marchen-dev/marchen-player/compare/v1.0.0-alpha.2...v1.0.0) (2026-09-29)


### Features

* **downloads:** 补充下载诊断与埋点并清理空目录 ([556b8e3](https://github.com/marchen-dev/marchen-player/commit/556b8e387fa564102c290eac8ebbf55683b57f4d))

# [1.0.0-alpha.2](https://github.com/marchen-dev/marchen-player/compare/v1.0.0-alpha.1...v1.0.0-alpha.2) (2026-09-29)


### Bug Fixes

* 修复文件关联打开并简化弹幕复制与设置 ([d70c16c](https://github.com/marchen-dev/marchen-player/commit/d70c16cec8ba2aacfd74bf1673b12ad4dc0a2a28))
* **ci:** 更新 Electron 44 原生模块 ABI 映射 ([47eb4c0](https://github.com/marchen-dev/marchen-player/commit/47eb4c0792b8fc1f26ec361cd558395534b54175))
* **ci:** 补齐依赖构建审批并清理过期环境配置 ([c9cc865](https://github.com/marchen-dev/marchen-player/commit/c9cc865ffc92e6592b684297aa6c217d34245e35))


### Features

* 支持B站链接弹幕并完善播放器界面 ([7089c4c](https://github.com/marchen-dev/marchen-player/commit/7089c4c26b26dce3f613f8104565e0a122c88d54))
* **downloads:** 支持 HTTP 并发下载并优化下载交互与主题 ([e8f04f0](https://github.com/marchen-dev/marchen-player/commit/e8f04f0781a45c40879bb4f417177ffb71d73396))
* **downloads:** 新增 Electron BT 下载与播放联动 ([5489a55](https://github.com/marchen-dev/marchen-player/commit/5489a552f6104f8b606d0e7623ae17dadabcd274))
* **player:** 显示远程读取进度与媒体传输信息 ([68ccada](https://github.com/marchen-dev/marchen-player/commit/68ccadaf2fe84bca3b8a24b202b71f7c7c866633))

# [1.0.0-alpha.1](https://github.com/marchen-dev/marchen-player/compare/v1.0.0-alpha.0...v1.0.0-alpha.1) (2026-09-27)


### Bug Fixes

* **player:** recover from matching and danmaku loading failures ([d0e8097](https://github.com/marchen-dev/marchen-player/commit/d0e8097000f9de49988f22b0fdfb702dc3cc55ca))
* **subtitles:** remove reread tracks button and unused retry state ([c936533](https://github.com/marchen-dev/marchen-player/commit/c936533e16e1afab84e5819cdcc44e86ab56b914))


### Features

* **player:** add desktop URL playback and linked danmaku sources ([5ac5dbc](https://github.com/marchen-dev/marchen-player/commit/5ac5dbcc60208ce5c80180d723c16e4a37f6504b))
* **player:** show matched anime details and quick danmaku toggle ([1fbd064](https://github.com/marchen-dev/marchen-player/commit/1fbd064e1db6c575a4e0ce2ca53c6635f1dd5bf0))
* **subtitles:** add persistent font size scaling ([310c7f7](https://github.com/marchen-dev/marchen-player/commit/310c7f7dd18b515f524d574c4634ab958ec5f909))
* **web:** add SEO metadata and social sharing card ([b273b2e](https://github.com/marchen-dev/marchen-player/commit/b273b2e6ca53de2c438a6339ceecd589956d1b40))

# [1.0.0-alpha.0](https://github.com/marchen-dev/marchen-player/compare/v0.1.0...v1.0.0-alpha.0) (2026-09-23)


### Bug Fixes

* allow Linux media installer builds in CI ([c50500b](https://github.com/marchen-dev/marchen-player/commit/c50500b7d78051f9202e0bbfa04f958b66e7bd5a))
* **build:** isolate telemetry tests from deployment environment ([6fc1609](https://github.com/marchen-dev/marchen-player/commit/6fc1609a1b577146f87cdae3a5fb9c0db209f243))
* ci ([4cd19c1](https://github.com/marchen-dev/marchen-player/commit/4cd19c1f954e466b8a2d3eb0b396a612f3c5d5f3))
* ci ([5819a21](https://github.com/marchen-dev/marchen-player/commit/5819a21e1bf0d209b539e705f30868416673fceb))
* ci ([9ef6cc8](https://github.com/marchen-dev/marchen-player/commit/9ef6cc80f19593e6c78dced039b9f980dc3a82aa))
* **ci:** handle CRLF assertions and hidden source maps ([2983f86](https://github.com/marchen-dev/marchen-player/commit/2983f86daf612d5c373cadf9514bb5d17d11c2b6))
* **ci:** normalize Windows ASAR paths in package checks ([a396b15](https://github.com/marchen-dev/marchen-player/commit/a396b154ee779953dec1a77d9f737ee1b8e6557f))
* **ci:** provide public API URL for PR web builds ([6904ff6](https://github.com/marchen-dev/marchen-player/commit/6904ff6f0d64fb9652038851187b3966704c99e2))
* **danmaku:** prevent overlapping comments after history restore ([6113310](https://github.com/marchen-dev/marchen-player/commit/6113310c7ff999d64cab84b2646e620559692eef))
* **desktop:** enable DevTools shortcuts in packaged apps ([ca9b7a4](https://github.com/marchen-dev/marchen-player/commit/ca9b7a48dd8bd6c611431abfa439efbe281179d0))
* **dev:** preserve media isolation headers on conditional responses ([4eedffd](https://github.com/marchen-dev/marchen-player/commit/4eedffdfdd6e5315eaae813545ae609a7a49a27f))
* **player-ui:** inherit scoped dark colors in menus and dialogs ([1c7cfd7](https://github.com/marchen-dev/marchen-player/commit/1c7cfd7e4c47e11cfcbb5714436c0b084119f2a6))
* **player:** hide cursor and close button with controls ([5d80445](https://github.com/marchen-dev/marchen-player/commit/5d80445bf1c8d33820fc798034c63d42590ecdf5))
* **player:** prevent mouse clicks from leaving button focus ([6a53d62](https://github.com/marchen-dev/marchen-player/commit/6a53d62c8a1819ca5f8d02a4aced8ec5f931df3d))
* pnpm lock ([ef950e1](https://github.com/marchen-dev/marchen-player/commit/ef950e1730b9817ecf710c86ede6a026af361860))
* **subtitles:** handle empty events and upgrade mediabunny ([3bb4094](https://github.com/marchen-dev/marchen-player/commit/3bb409400a276dabbd42e11d687f9a07c0571819))
* **subtitles:** optimize indexed loading and report renderer failures ([d5c3288](https://github.com/marchen-dev/marchen-player/commit/d5c32880a8bdc27b8161e9174f1cace5a4a644e8))
* **web:** deploy EdgeOne API handler and follow danmaku redirects ([7a66e95](https://github.com/marchen-dev/marchen-player/commit/7a66e95efe091614923877f598dba4df7f07d736))
* **web:** include hidden chunks in source map upload and cleanup ([9d8070d](https://github.com/marchen-dev/marchen-player/commit/9d8070d7805e470ea861864f418278639fbe1584))
* **web:** request API directly and remove fullscreen selected style ([2e4fbe3](https://github.com/marchen-dev/marchen-player/commit/2e4fbe3633a38baf6e17134c5d6cc57937106521))
* **web:** serve module and wasm assets with correct MIME types ([8e200dc](https://github.com/marchen-dev/marchen-player/commit/8e200dc7a4f0e33699b2cafd29d83e87f89daea4))


### Features

* add ai settings tab ([3a89b42](https://github.com/marchen-dev/marchen-player/commit/3a89b42dcd69ded65b606d93bd984ffb1552d6f5))
* add loading step description ([8faa461](https://github.com/marchen-dev/marchen-player/commit/8faa461e6c4b0f09d46dd135e917abd2720c7f7c))
* add rewrite library spec ([374af1c](https://github.com/marchen-dev/marchen-player/commit/374af1c09be9bcc6b85d87cb9f9cfa75ec9a41cd))
* **danmaku:** harden collision engine ([320fb40](https://github.com/marchen-dev/marchen-player/commit/320fb4013e4623eb4393369dc1ee7c653c532c9d))
* enhance library functionality by simplifying search and sorting, redesigning UI components, and refactoring player loading service for improved performance and maintainability ([78a726c](https://github.com/marchen-dev/marchen-player/commit/78a726cc608848780377258cbf81badfe35bfa25))
* implement library management by adding a new library table, updating history records, and enhancing episode tracking functionality ([ec2c463](https://github.com/marchen-dev/marchen-player/commit/ec2c463bb90e0406f4408117f90c1c01845cf1d9))
* improve DetailOverlay scrolling performance and consistency, enhancing user navigation between content sections ([cf83316](https://github.com/marchen-dev/marchen-player/commit/cf8331659cef3c21774fcf1d7e33f29a1a5702f6))
* **media:** add compatibility playback and telemetry ([6c5f1fc](https://github.com/marchen-dev/marchen-player/commit/6c5f1fc7e21da514c84bd56d13a220d1a0fc359c))
* **player:** expand supported video container imports ([c9a3d7a](https://github.com/marchen-dev/marchen-player/commit/c9a3d7a60f635c9a75793af44454c42070042163))
* **player:** present compatibility playback through video streams ([89e45ab](https://github.com/marchen-dev/marchen-player/commit/89e45aba48d97109a08c900e263bed2088e0d106))
* **player:** refine desktop playback controls ([173e45a](https://github.com/marchen-dev/marchen-player/commit/173e45a69f4b1cd75f08829fe46cf675ac8f46d3))
* **player:** replace FFmpeg playback with shared H5 and Canvas engines ([c1efb59](https://github.com/marchen-dev/marchen-player/commit/c1efb594a561a45a8a253179cf4e091ade0a1b45))
* **player:** replace xgplayer with native runtime ([b6aed11](https://github.com/marchen-dev/marchen-player/commit/b6aed1112bab4763f4f6d5580fbc833af8c423f9))
* **player:** unify local danmaku import in renderer ([a19a44c](https://github.com/marchen-dev/marchen-player/commit/a19a44c2b71bd976c50e1629109cc5bc12904c42))
* rewrite library UI to align with Infuse style, enhancing visual density and interaction while maintaining existing data models ([ac1594a](https://github.com/marchen-dev/marchen-player/commit/ac1594afea2ed98917708407543dea3f5ee06a9a))
* **ui:** refine player and app settings ([6bd0c4b](https://github.com/marchen-dev/marchen-player/commit/6bd0c4be96311cce67f98a04a49623c40a589630))
* unify scrolling behavior in DetailOverlay for improved user experience, enhancing visual flow between banner and content ([84a73ec](https://github.com/marchen-dev/marchen-player/commit/84a73ec72a47f05f794c5ee735526b8045183cd4))
* update episode tracking and display in library, enhancing user experience with progress indicators and last watched episode functionality ([681091a](https://github.com/marchen-dev/marchen-player/commit/681091a1f8b76a2c7bf028a2012cadf85d1c1e93))
* update marchen spec ([2ec21e6](https://github.com/marchen-dev/marchen-player/commit/2ec21e686914f71e1f6ca2576843f22724047188))
* **updater:** add native Sparkle and staged release channels ([329134c](https://github.com/marchen-dev/marchen-player/commit/329134c2468e5d1790f6caeda2d5136c24f0176d))
* **web:** prepare independent EdgeOne releases with observability gates ([705122c](https://github.com/marchen-dev/marchen-player/commit/705122cea9257981c8f288359b9688ae172f7048))


### Performance Improvements

* **startup:** load renderer modules alongside telemetry initialization ([9d22607](https://github.com/marchen-dev/marchen-player/commit/9d22607dce7494ad5fcb9f94d57c1dd4877e2dc3))

# [0.1.0](https://github.com/marchen-dev/marchen-player/compare/v0.1.0-alpha.0...v0.1.0) (2025-08-30)


### Bug Fixes

* ci ([4611825](https://github.com/marchen-dev/marchen-player/commit/4611825767a4d220d05b519aaffb9ee207d53115))
* danmaku 404 causing the video to fail to load ([728f761](https://github.com/marchen-dev/marchen-player/commit/728f7613aed69ba418c4927c60f2e1062841fbfe))
* loading flicker issue ([a0e0410](https://github.com/marchen-dev/marchen-player/commit/a0e04105952e6aa0cc4742a3a81b3a6ab125f109))
* reduce pop-up notifications ([b0f11d8](https://github.com/marchen-dev/marchen-player/commit/b0f11d8957b42768b308f43bb96e6461170b158e))


### Features

* add release notes ([d57f4f8](https://github.com/marchen-dev/marchen-player/commit/d57f4f8ff619b59263e9c5c3baf19c319ac6abd3))

# [0.1.0-alpha.0](https://github.com/marchen-dev/marchen-player/compare/v0.0.4...v0.1.0-alpha.0) (2025-04-05)


### Features

* add release note ([5702432](https://github.com/marchen-dev/marchen-player/commit/570243294d231eae6c7618606e514882a0f7bffe))
* enable hardware decoding on linux ([82d08ca](https://github.com/marchen-dev/marchen-player/commit/82d08caccf82e847174fb666e5e3977c67200259))

## [0.0.4](https://github.com/marchen-dev/marchen-player/compare/v0.0.3...v0.0.4) (2025-03-26)


### Bug Fixes

* ci ([4a5da4d](https://github.com/marchen-dev/marchen-player/commit/4a5da4d20abd2607cd1cb940f60ad2fdda1b4714))
* insufficient permissions for ffprobe in linux ([12ef620](https://github.com/marchen-dev/marchen-player/commit/12ef620852294621a8091fef228b7bc4ef59f6d4))


### Features

* add release note ([852dc5c](https://github.com/marchen-dev/marchen-player/commit/852dc5c73778080aecbd112260a8127e6f3d0a9b))
* enable hardware decoding on linux ([b8cfbdc](https://github.com/marchen-dev/marchen-player/commit/b8cfbdc8fa8f0aafc87238edf94f02f77223e242))

## [0.0.3](https://github.com/marchen-dev/marchen-player/compare/v0.0.2...v0.0.3) (2025-03-16)


### Bug Fixes

* ci ([f1d1b7a](https://github.com/marchen-dev/marchen-player/commit/f1d1b7a8ea238e9a7813c84cfaa165acfe00e7ac))
* subtitles disappearing when resizing the window ([eb1c6cf](https://github.com/marchen-dev/marchen-player/commit/eb1c6cf51ca290051c595dac6af2a3bdce9ffd82))


### Features

* add pnpm onlyBuiltDependencies ([dc3cba6](https://github.com/marchen-dev/marchen-player/commit/dc3cba62c886b9476a93fb9c1af6341db3e2cc06))
* add subtitle parsing error prompt ([1f7d199](https://github.com/marchen-dev/marchen-player/commit/1f7d199956a89c981929f3eccc5332ff052e54ab))

## [0.0.2](https://github.com/marchen-dev/marchen-player/compare/v0.0.1...v0.0.2) (2025-02-26)


### Bug Fixes

* add fallback subtitle font ([ee47ffb](https://github.com/marchen-dev/marchen-player/commit/ee47ffbfda09756852aca996a529240942b5bd28))
* embedded subtitles were loaded multiple times ([74709a2](https://github.com/marchen-dev/marchen-player/commit/74709a25d26c620c7e5593ce4c6bc104d7180273))


### Features

* web version adds reset webpage ([7e00d20](https://github.com/marchen-dev/marchen-player/commit/7e00d20673106768c395d9d4bb4329c27ecd6a1d))

## [0.0.1](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.8...v0.0.1) (2025-02-20)


### Bug Fixes

* network path beginning in English cannot be recognized ([967e5a0](https://github.com/marchen-dev/marchen-player/commit/967e5a0273b03684609fdfe3ef10d0c4983a2381))


### Features

* support converting traditional chinese danmakus to simplified chinese ([0327f34](https://github.com/marchen-dev/marchen-player/commit/0327f34620e7d13867003fa3fcd23ffb852c213d))
* support parsing json format danmaku files ([90f6aba](https://github.com/marchen-dev/marchen-player/commit/90f6abac7be7430ff81469d8f55ff53b73facbad))

## [0.0.1-beta.8](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.7...v0.0.1-beta.8) (2025-02-16)


### Bug Fixes

* sentry initialization ([44112c7](https://github.com/marchen-dev/marchen-player/commit/44112c7a5f834d8dd8ec0f210acb76b7427485a6))
* windows network path is not recognized ([a60854d](https://github.com/marchen-dev/marchen-player/commit/a60854d29a50c5b9ee0d88d3a5d5a8f03b6e64dd))


### Features

* add sentry's react router integration ([06680ce](https://github.com/marchen-dev/marchen-player/commit/06680ce5c6cd5e8ee0c3b34d9668c89d093572e3))

## [0.0.1-beta.7](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.6...v0.0.1-beta.7) (2025-02-11)


### Bug Fixes

* unable to open video settings and subtitle matching failed ([4836f98](https://github.com/marchen-dev/marchen-player/commit/4836f9825525768c277418b42ed85d18dc770712))
* unable to uncheck the source of dandanplay ([5477b4a](https://github.com/marchen-dev/marchen-player/commit/5477b4a95e38d6eadd1eec5a6f769cdf3d471c39))


### Features

* add loading subtitle prompt in the video sheet ([0ee5657](https://github.com/marchen-dev/marchen-player/commit/0ee565746429fcb9970fe20dd79b2a90bed50025))
* add update error message ([fade5d4](https://github.com/marchen-dev/marchen-player/commit/fade5d4a02951ada3746218e19f9ef87fa09bf55))
* allow to enable or disable mini progress ([bdbc818](https://github.com/marchen-dev/marchen-player/commit/bdbc818b930e769bdd17dbfd36835b472f762b36))

## [0.0.1-beta.6](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.5...v0.0.1-beta.6) (2025-02-08)


### Bug Fixes

* load danmaku error ([849e6d3](https://github.com/marchen-dev/marchen-player/commit/849e6d348dd4f4d3f20c5a9dfa1ab1d7723f0ce5))
* react query enable key ([31da782](https://github.com/marchen-dev/marchen-player/commit/31da78215ccd522477166d9310938e71954691db))


### Features

* add a button to clear danmaku cache ([8f8ee26](https://github.com/marchen-dev/marchen-player/commit/8f8ee260dcea4db17f745fba187ab0ba4e5ba94e))
* add launch at login setting ([914938e](https://github.com/marchen-dev/marchen-player/commit/914938e67eb806b400bdd6a1eddf76f1460f9832))
* add show post setting ([4c9e561](https://github.com/marchen-dev/marchen-player/commit/4c9e5611a63afc5662e1283bb55acc504c964d1e))
* support danmaku caching ([de3af5e](https://github.com/marchen-dev/marchen-player/commit/de3af5e9f2c2265ed575d0c71f2f3eadf7ca0acc))

## [0.0.1-beta.5](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.4...v0.0.1-beta.5) (2025-01-27)


### Bug Fixes

* repeated danmaku problem ([b949f69](https://github.com/marchen-dev/marchen-player/commit/b949f694c403f84ae7a952acb83bf3143e5b5d32))
* setting dialog error ([9207258](https://github.com/marchen-dev/marchen-player/commit/92072582f0c908977cb026f0cb2709d0dc19df80))


### Features

* add release notes ([d264049](https://github.com/marchen-dev/marchen-player/commit/d2640491a0569178e4131ab243abd62ec532d710))
* add request error message ([874635a](https://github.com/marchen-dev/marchen-player/commit/874635af2526f4178205996e54799ce1681143a5))
* remove electron unhandled ([a225e55](https://github.com/marchen-dev/marchen-player/commit/a225e55f00ec0e6c3a728f3b0b4cd0cc7f61d69c))
* use next theme ([f9f6c9c](https://github.com/marchen-dev/marchen-player/commit/f9f6c9c318b185ffc940184c50839e5c4621472f))

## [0.0.1-beta.4](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.3...v0.0.1-beta.4) (2025-01-16)


### Bug Fixes

* history records lost ([1106edb](https://github.com/marchen-dev/marchen-player/commit/1106edb46978c15527145fc70b076ebc90dbd6c5))
* playlist title cannot be displayed ([fca55ae](https://github.com/marchen-dev/marchen-player/commit/fca55ae90d65770b6d93e65a55169ea8050c701e))


### Features

* add ci secrets ([c8eeeb5](https://github.com/marchen-dev/marchen-player/commit/c8eeeb54343af08881b55569a794ccddad64771b))
* add social media button ([1f90654](https://github.com/marchen-dev/marchen-player/commit/1f9065442566519f4f89e64412ec5595a4c56b28))
* optimize icon click effect ([2cf1398](https://github.com/marchen-dev/marchen-player/commit/2cf139859967f94a2541b28c27bc46c4253c2c11))
* support automatically mount subtitle files in the folder ([5c066e1](https://github.com/marchen-dev/marchen-player/commit/5c066e193a88bdf34a08fc18501c41edc56b2ef5))
* support clear danmaku cache ([ce97d2c](https://github.com/marchen-dev/marchen-player/commit/ce97d2c38f2a9e574aae251fe3fd27e0e8ada1a4))

## [0.0.1-beta.3](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.2...v0.0.1-beta.3) (2025-01-08)


### Bug Fixes

* adjust windows titlebar when playing ([57ef400](https://github.com/marchen-dev/marchen-player/commit/57ef400779da4f6edc04be7692f255e3b6684c11))
* manual danmaku cannot be displayed ([4c9d039](https://github.com/marchen-dev/marchen-player/commit/4c9d039fedb2b9873f305afd675dae10dc9b3e36))


### Features

* add auto play next setting ([bd68742](https://github.com/marchen-dev/marchen-player/commit/bd687426f7d2820cb25a51cd086536f4381ee810))
* add user-select none ([dde17c7](https://github.com/marchen-dev/marchen-player/commit/dde17c700c1580f9e29676a59d2511f7303586d9))
* support rematch danmaku ([310f717](https://github.com/marchen-dev/marchen-player/commit/310f717f2e1883c384b472a2265ddd979bfb034f))

## [0.0.1-beta.2](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.1...v0.0.1-beta.2) (2024-12-27)


### Bug Fixes

* ci ([4534b6a](https://github.com/marchen-dev/marchen-player/commit/4534b6a3bb5e3009f3d057e972c0f419dab5fff9))
* ci ([dd4d4ba](https://github.com/marchen-dev/marchen-player/commit/dd4d4bac5a5a22cc9c65231ca1ed5aeef827419f))
* subtitle loading not displaying ([b1020fa](https://github.com/marchen-dev/marchen-player/commit/b1020faa1276c5e85cff7d2ac010a8300daffe38))


### Features

* add bug template for github issues ([a4aad7b](https://github.com/marchen-dev/marchen-player/commit/a4aad7b8ba6f7a5d7db3347034cc9a79992177bc))
* add import button ([9729c66](https://github.com/marchen-dev/marchen-player/commit/9729c66439aecb4c952f49ae68e8bae1ca5fac75))
* can save the last danmaku settings when loading animation ([0057e61](https://github.com/marchen-dev/marchen-player/commit/0057e6159800d64057063f239efedb8c1c06a990))
* import danmaku from local XML file ([be7c623](https://github.com/marchen-dev/marchen-player/commit/be7c623b3ec54483e557450cafa80d6b176af5b0))
* Import danmaku through address ([a7ed89b](https://github.com/marchen-dev/marchen-player/commit/a7ed89bf831a89cc484d89cdcbf56c13ab54c142))
* Import danmaku through address ([b6e6476](https://github.com/marchen-dev/marchen-player/commit/b6e6476b92df7ea3b569244c113851be5e1b6ae3))
* load multiple platform danmaku ([b5fe8b4](https://github.com/marchen-dev/marchen-player/commit/b5fe8b46e69d647de49b9406690d7c919d827b63))
* support dock to display recently played files ([5fbf397](https://github.com/marchen-dev/marchen-player/commit/5fbf39752985601f6bdabb5fabd77e7ac0153fb8))
* support switching danmaku on different platforms ([cdb3e24](https://github.com/marchen-dev/marchen-player/commit/cdb3e2410adbcf94871e5b25165c543288424028))


### Performance Improvements

* optimize the loading of danmaku process ([554681c](https://github.com/marchen-dev/marchen-player/commit/554681c59d374bcbe3e0a6917da2ba59e89bc2e7))
* optimize the loading of danmaku process ([13427a9](https://github.com/marchen-dev/marchen-player/commit/13427a9d8799a6f53a62123df1bb6aff1f2083ec))

## [0.0.1-beta.1](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-beta.0...v0.0.1-beta.1) (2024-12-10)


### Bug Fixes

* ci ([cd9473b](https://github.com/marchen-dev/marchen-player/commit/cd9473be23061930891ca3cc5e3c745c6346dbf6))
* select cannot expand ([3bdace1](https://github.com/marchen-dev/marchen-player/commit/3bdace11bfb2e8f6795ca1121b5633c8706219db))


### Features

* support subtitle time offset ([e6062da](https://github.com/marchen-dev/marchen-player/commit/e6062dab9e85e4a9a2c149f7482537abc0a3b478))

## [0.0.1-beta.0](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.11...v0.0.1-beta.0) (2024-12-08)


### Bug Fixes

* danmaku offset when continuing to play ([6ba001c](https://github.com/marchen-dev/marchen-player/commit/6ba001cb0368d1298caa6cdc486aa110c8ce0e23))
* player settings content is too long to display ([81ba16c](https://github.com/marchen-dev/marchen-player/commit/81ba16ccd530975134fbc8342cd59d81dc5079aa))


### Features

* adapt to react router v7 ([649d4f5](https://github.com/marchen-dev/marchen-player/commit/649d4f532e9d4e7d43004914b0c271f8b9aa5e4f))
* adapt to react19 ([6346694](https://github.com/marchen-dev/marchen-player/commit/63466949b66bf207e17ab92b174dc7087a901a60))
* add loading and exiting video animation ([6a1eb38](https://github.com/marchen-dev/marchen-player/commit/6a1eb382da83efbd09f2230fed04afeaa3cca706))
* Integrate sentry ([7faf61b](https://github.com/marchen-dev/marchen-player/commit/7faf61b0bf36585c6d5f81d60047c6c73b0a9603))

## [0.0.1-alpha.11](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.10...v0.0.1-alpha.11) (2024-12-05)


### Bug Fixes

* clicking too quickly when importing anime would pop up multiple file selection boxes ([d513152](https://github.com/marchen-dev/marchen-player/commit/d513152197dd5ab42984df1dabc297cf7176c1d9))
* settings button is missing ([b98c61b](https://github.com/marchen-dev/marchen-player/commit/b98c61b3d0aadf239da4b46e45bdffb775537d8c))
* unable to switch danmaku during playback ([c8fbd8f](https://github.com/marchen-dev/marchen-player/commit/c8fbd8fb790700321b873310a671f46a4345da81))


### Features

* add a new exit button in the upper left corner ([d56514d](https://github.com/marchen-dev/marchen-player/commit/d56514d3b7c4e8d3c2d01f32d09c8b004a2a3de5))
* add playlist ([758b55f](https://github.com/marchen-dev/marchen-player/commit/758b55f25714426300072439cc1a3b7e4ca5b952))
* support rematch danmaku when playing anime ([3f23532](https://github.com/marchen-dev/marchen-player/commit/3f23532e055f72b9fdcf02ecf210abd4ce095be0))

## [0.0.1-alpha.10](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.9...v0.0.1-alpha.10) (2024-12-04)


### Bug Fixes

* video cannot be paused ([35476c6](https://github.com/marchen-dev/marchen-player/commit/35476c6bc8f55d0222b5caa846b3e5d429ffd0f2))


### Features

* release note ([4485662](https://github.com/marchen-dev/marchen-player/commit/44856629e8690c163f6ffb111fde37e5ad1195ea))

## [0.0.1-alpha.9](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.8...v0.0.1-alpha.9) (2024-12-04)


### Bug Fixes

* ci ([17ff1a7](https://github.com/marchen-dev/marchen-player/commit/17ff1a770c804fddfd38e25ce335cffda43066af))
* toast cannot be displayed in full screen of the web version ([117ff7b](https://github.com/marchen-dev/marchen-player/commit/117ff7b3a1b1289d338c6a333a4ae465e404f776))


### Features

* limit single instance ([dcb0728](https://github.com/marchen-dev/marchen-player/commit/dcb07280d89228453ceb20a8f015e2f6300e1fb4))
* limit the number of history records ([71354de](https://github.com/marchen-dev/marchen-player/commit/71354de8029be9b1fd4a072363dfe534d2140251))
* support file association ([aafa367](https://github.com/marchen-dev/marchen-player/commit/aafa3672adf7187ee40a0c0e0da2b50ec2c930be))
* use system full screen to replace browser full screen ([ad0c639](https://github.com/marchen-dev/marchen-player/commit/ad0c639707880cb03db3c5d69829c7d6f783e038))

## [0.0.1-alpha.8](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.7...v0.0.1-alpha.8) (2024-12-01)


### Bug Fixes

* after dragging and dropping the video, it is not possible to switch episodes. ([bba47f5](https://github.com/marchen-dev/marchen-player/commit/bba47f55b42089431d151c81d6b7976c794cd288))
* cover height is lost within the history page ([3a39962](https://github.com/marchen-dev/marchen-player/commit/3a3996283231bdb816941b68b168fd83bcd2cbd4))
* release note error problem ([2b77515](https://github.com/marchen-dev/marchen-player/commit/2b7751513971da1ee23c008acaafb5f11e9d5c94))


### Features

* danmaku support dynamic switching between simplified and traditional Chinese ([6d92595](https://github.com/marchen-dev/marchen-player/commit/6d92595a4d4627ec85bae766702524ebf2cf5ed2))
* display release note after the update is complete. ([71b2c90](https://github.com/marchen-dev/marchen-player/commit/71b2c9046742633ad61eacde96b7ba67a41b135d))
* support manual rematching of historical records with danmaku ([150f5dc](https://github.com/marchen-dev/marchen-player/commit/150f5dc2dbd82ad576732051336e90f8c571d887))
* supports automatic and manual episode switching ([56f5dd9](https://github.com/marchen-dev/marchen-player/commit/56f5dd921ffa1827b5cb3b8f563487ae39c03956))

## [0.0.1-alpha.7](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.6...v0.0.1-alpha.7) (2024-11-24)


### Bug Fixes

* unable to update automatically ([b0f40c5](https://github.com/marchen-dev/marchen-player/commit/b0f40c5a2277f0b2538e796457f2797dabc21d0d))


### Features

* release notes ([665c938](https://github.com/marchen-dev/marchen-player/commit/665c93880f8dc55f866d5c76b29e50e1a8637991))
* support manual update retrieval ([439ed65](https://github.com/marchen-dev/marchen-player/commit/439ed6593bca18b4fdb93d934c1965989a96aca3))
* update progress ([7e9de12](https://github.com/marchen-dev/marchen-player/commit/7e9de12ba21cda0e0d4970724da46d16fc4df4f1))

## [0.0.1-alpha.6](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.5...v0.0.1-alpha.6) (2024-11-22)


### Bug Fixes

*  install deps when using windows ([bb49953](https://github.com/marchen-dev/marchen-player/commit/bb49953111227c97d25428b7ac18f51a991e31ac))
* deps download ([2ac3727](https://github.com/marchen-dev/marchen-player/commit/2ac372786cd69e608ef534c468e14ff2f392eaff))
* deps install ([b7478ad](https://github.com/marchen-dev/marchen-player/commit/b7478adabca1fdeb9c6b99e458456c1ddb8e0b61))


### Features

* clear unused ffmpeg dependencies during build ([47e8f8c](https://github.com/marchen-dev/marchen-player/commit/47e8f8c304b22f13fb24b0a8fb1f37bf19697a2c))

## [0.0.1-alpha.5](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.4...v0.0.1-alpha.5) (2024-11-21)


### Bug Fixes

* add strict mode ([915acb1](https://github.com/marchen-dev/marchen-player/commit/915acb11770cbce13b74a051e80f65e6701ecaff))
* ci ([6839f5a](https://github.com/marchen-dev/marchen-player/commit/6839f5ac619035b24f432c2480774873c9ae6790))
* display issue with selecting subtitles interface ([73cb224](https://github.com/marchen-dev/marchen-player/commit/73cb2241c03fa3bfe228f9ebdf1f47e5b88d9f84))
* libass font file import issue ([f3d65bf](https://github.com/marchen-dev/marchen-player/commit/f3d65bfaaef53e5e0fb58bdbf94435108cfeea52))
* multiple subtitle issues ([b4378a1](https://github.com/marchen-dev/marchen-player/commit/b4378a14089798ff6d4522e07e8433d6ef8dc264))
* subtitle can't import ([2e50458](https://github.com/marchen-dev/marchen-player/commit/2e50458f755ffd4beab44054d875ddf97cd6e321))
* subtitle import problem ([99c337e](https://github.com/marchen-dev/marchen-player/commit/99c337e08d257f95277065f3a94af77302dcd390))
* subtitle overlap ([0dbc76b](https://github.com/marchen-dev/marchen-player/commit/0dbc76b9b817deca783d501f533b5bd8919a2153))
* subtitles cannot be displayed during initialization ([5bc3a66](https://github.com/marchen-dev/marchen-player/commit/5bc3a66d74c760387650bf26157ce4f622b0e9e4))


### Features

* add import subtitle UI ([bb8ed4b](https://github.com/marchen-dev/marchen-player/commit/bb8ed4b8d5b2146a86966d3368b24767e7f00e88))
* app signature ([f49007a](https://github.com/marchen-dev/marchen-player/commit/f49007a3def92e10c96c0fda6143679f682ad1b7))
* auto updater config ([36ed7d8](https://github.com/marchen-dev/marchen-player/commit/36ed7d8673fd6807b9e1b6b37ac7d6c9100210f4))
* error handling page ([65d3bd1](https://github.com/marchen-dev/marchen-player/commit/65d3bd15a3e92170699a3314aa2c59dd03df824f))
* extract subtitles from mkv ([529c8ad](https://github.com/marchen-dev/marchen-player/commit/529c8ad9c25f0a1fce019846bff0b7ddf88a3429))
* optimize select hover effect ([08e0153](https://github.com/marchen-dev/marchen-player/commit/08e0153f58ddca4a05f7fa9026e272ce2f841259))
* player setting sheet ([99e939d](https://github.com/marchen-dev/marchen-player/commit/99e939d93cd4fb0a67283bb70707833103f63f67))
* set damaku when the animation is playing ([e3ad012](https://github.com/marchen-dev/marchen-player/commit/e3ad012ea92ae204b9736b658a8427e7b81345f6))
* split player settings accordion ([4a9ccc9](https://github.com/marchen-dev/marchen-player/commit/4a9ccc99ee51cd145db3816f1bef32c0976c7346))
* Support automatic recognition of embedded subtitles for playback ([4c185fd](https://github.com/marchen-dev/marchen-player/commit/4c185fd79ba67865ed4985b0f10c3b3f30f84cf1))
* support importing embedded subtitles in videos ([ebb8cc6](https://github.com/marchen-dev/marchen-player/commit/ebb8cc6225a7089293b56855ae5e27cb34833c95))
* support manual subtitle import ([a4bf6b5](https://github.com/marchen-dev/marchen-player/commit/a4bf6b5cb5fbdd7863da9062269ec4aee6887202))
* use showMessage Box sync ([6286e15](https://github.com/marchen-dev/marchen-player/commit/6286e1540138e667f3b3eab781dffaefa942b68f))

## [0.0.1-alpha.4](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.3...v0.0.1-alpha.4) (2024-11-05)


### Bug Fixes

* path issue of ffmpeg under Windows ([7c782b5](https://github.com/marchen-dev/marchen-player/commit/7c782b59dd4fd7a86769535e3a8893be8ff6bd89))


### Features

* control the display area of the danmaku ([be7a4ea](https://github.com/marchen-dev/marchen-player/commit/be7a4eafa9ded59a8a16a40a83fb795048b6e65f))
* relative time in anime history ([58f4905](https://github.com/marchen-dev/marchen-player/commit/58f49052af1b9cc0debd9bd064c32142b44e605e))
* remove noto sans sc ([2da6a4c](https://github.com/marchen-dev/marchen-player/commit/2da6a4cbe9f29d2502fd32049e4ac57204d5c90e))
* support ass subtitle import ([4835ddf](https://github.com/marchen-dev/marchen-player/commit/4835ddfc294f7683e068fedf2d8643ef0df77c30))
* support srt and vtt subtitle import ([8e92fa3](https://github.com/marchen-dev/marchen-player/commit/8e92fa307803cbdc79f19a71866828d2c1b68399))


### Performance Improvements

* adjust the order of player icons ([26754ae](https://github.com/marchen-dev/marchen-player/commit/26754aec14e0d06bd861ae5df84a91e7e48efdd5))
* optimize the client import subtitle button ([12c2038](https://github.com/marchen-dev/marchen-player/commit/12c203877f10c1d8b8d993e836fc99f84548f137))

## [0.0.1-alpha.3](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.2...v0.0.1-alpha.3) (2024-10-29)


### Bug Fixes

* anime cannot be played ([ffab23d](https://github.com/marchen-dev/marchen-player/commit/ffab23df2869e5fad32f790f4cdbc7d670da0296))
* when switching tabs, the timeline cannot disappear ([60ada24](https://github.com/marchen-dev/marchen-player/commit/60ada24a35473f80cd1b3aede9b6c359d4190d3b))


### Features

* adapt thumbnail layout ([e11eea9](https://github.com/marchen-dev/marchen-player/commit/e11eea9d73b5d0ef47ef661199fce60030250b95))
* adapt web version dialog ([52c3110](https://github.com/marchen-dev/marchen-player/commit/52c311087e923f0a7b5eb1eadc844cba68a2e9d9))
* clear historical data ([9535e94](https://github.com/marchen-dev/marchen-player/commit/9535e94796d92af651b44565b76733308e6283dd))
* page transition animation ([72d5ca0](https://github.com/marchen-dev/marchen-player/commit/72d5ca0d09c2cba093a1767a1c122a7ad07b9137))
* react query devtools ([5636c6e](https://github.com/marchen-dev/marchen-player/commit/5636c6eb45a6484698965a2cac296d7934bcab44))
* simplified and traditional chinese danmaku dynamic switching ([10237f7](https://github.com/marchen-dev/marchen-player/commit/10237f79d07e815b5a39b916bf38456c1b0ab854))
* switch thumbnail and poster ([a73a25f](https://github.com/marchen-dev/marchen-player/commit/a73a25f02854a3fe931bfe9001ba7f8f5c6c8bc2))


### Performance Improvements

* expand router layout padding ([1c86690](https://github.com/marchen-dev/marchen-player/commit/1c866900ce5e326c20e4b0d0123990f1c84c5b06))
* packaged toast ([4c21203](https://github.com/marchen-dev/marchen-player/commit/4c21203eb23fa58899c2b5c1718246b16d02ca7d))

## [0.0.1-alpha.2](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.1...v0.0.1-alpha.2) (2024-10-25)


### Bug Fixes

* adjust api url in env example ([3f7082c](https://github.com/marchen-dev/marchen-player/commit/3f7082cb5b80c851b088364e986ec8671aeedd9e))
* can't load anime ([4576c6c](https://github.com/marchen-dev/marchen-player/commit/4576c6c73b1771956e15996c589f2cc4a61b9401))
* **deps:** update dependency tailwind-merge to v2.5.3 ([#30](https://github.com/marchen-dev/marchen-player/issues/30)) ([3836806](https://github.com/marchen-dev/marchen-player/commit/3836806561a19eedeb7307fb21ee1462ac1f8db8))
* **deps:** update dependency tailwind-merge to v2.5.3 ([#40](https://github.com/marchen-dev/marchen-player/issues/40)) ([d9740bb](https://github.com/marchen-dev/marchen-player/commit/d9740bbb5bdd976cefc9728933f4b86e73f218d3))
* **deps:** update radix-ui-primitives monorepo ([#31](https://github.com/marchen-dev/marchen-player/issues/31)) ([24b9710](https://github.com/marchen-dev/marchen-player/commit/24b97108e7afb9122c8c2c37d4cddba088db0f33))
* history progress cannot be displayed ([146f3b5](https://github.com/marchen-dev/marchen-player/commit/146f3b517d8547774d1f70c65b5f789af88c5007))
* windows can't load anime ([be57b5b](https://github.com/marchen-dev/marchen-player/commit/be57b5b37aae94af4b93d9babfd250194bd55924))


### Features

* custom marchen protocol ([0495ca1](https://github.com/marchen-dev/marchen-player/commit/0495ca11c85427a663d66fcc28bbe9d53617cac7))
* history page add anime cover preview ([d6b4b88](https://github.com/marchen-dev/marchen-player/commit/d6b4b887b44569ea41576ed917d7881be484952a))
* history record percentage ([07f65f4](https://github.com/marchen-dev/marchen-player/commit/07f65f4b6045bbdc6cadc7efac05350b815335c8))
* history records sorted by update time ([f3731d0](https://github.com/marchen-dev/marchen-player/commit/f3731d071164c3649af436e228f0471abb7229ad))
* network check ([3c8d994](https://github.com/marchen-dev/marchen-player/commit/3c8d99439adcc7c24871eeeddf2a62a1a00744f3))
* play animes through history records ([948639a](https://github.com/marchen-dev/marchen-player/commit/948639a92be994f7d22846f1c777b49781abef79))
* update renovate extends ([d7fb5c2](https://github.com/marchen-dev/marchen-player/commit/d7fb5c2051bab1ea508857ac12bc55e0e1b16e1a))

## [0.0.1-alpha.1](https://github.com/marchen-dev/marchen-player/compare/v0.0.1-alpha.0...v0.0.1-alpha.1) (2024-10-22)


### Bug Fixes

* adjust modal shadow ([b67b72f](https://github.com/marchen-dev/marchen-player/commit/b67b72f0db95058c003257916c21ddd2a6a9135f))
* ci ([39f91e0](https://github.com/marchen-dev/marchen-player/commit/39f91e00acf13a3afc59e957f29a259b60a7bbf0))
* ci ([63aa818](https://github.com/marchen-dev/marchen-player/commit/63aa8184569b875cd85ba16fe4ce58e15bea587d))
* **deps:** update dependency ofetch to v1.4.1 ([337abbc](https://github.com/marchen-dev/marchen-player/commit/337abbcf578f565c4125ecbb3696bc1437a32c47))
* rename logo.tsx to Logo.tsx ([de9fe44](https://github.com/marchen-dev/marchen-player/commit/de9fe44eb76ec208cff77e4a7860328bd1d9bad2))


### Features

* about setting ([9804191](https://github.com/marchen-dev/marchen-player/commit/98041913c76e289725b143edbb98decd5caf5efc))
* allow video playback without loading comments ([6267ff6](https://github.com/marchen-dev/marchen-player/commit/6267ff66f39c4ef4c34350333ca0ea981e45d7b6))
* atom with storage ([ab46e45](https://github.com/marchen-dev/marchen-player/commit/ab46e453b94eeb75b03a0f37cc4c14ce5c98803e))
* danmaku text shadow ([64bdb74](https://github.com/marchen-dev/marchen-player/commit/64bdb74b6e2b4e323bb01ef6901a175659a14176))
* header show icon ([e8b30a9](https://github.com/marchen-dev/marchen-player/commit/e8b30a9feca4387b068b31b5e7a07dd9908b5482))
* imperative modal ([22797a7](https://github.com/marchen-dev/marchen-player/commit/22797a7251000e3313629828e3e875f3324a9b74))
* initial indexdb ([4e3c2cd](https://github.com/marchen-dev/marchen-player/commit/4e3c2cd4723c231b8f343f8e2216020e76f5502e))
* manual search for danmaku comments ([96e787e](https://github.com/marchen-dev/marchen-player/commit/96e787e144ec46bfa5a10cf9b16a38e1c04af05c))
* minimum width and height of the window ([f83cd54](https://github.com/marchen-dev/marchen-player/commit/f83cd54476c8d56f747f5deb8a3a60b879014bbb))
* optimize display of the logo in dark mode ([7db3cd3](https://github.com/marchen-dev/marchen-player/commit/7db3cd3836ac385f9c770c4cc63c0b15b08a3501))
* partial status bar menu configuration ([fea6598](https://github.com/marchen-dev/marchen-player/commit/fea6598770af0d8732255ee8b536068c40a50980))
* reduce danmaku text shadow ([2abb6ab](https://github.com/marchen-dev/marchen-player/commit/2abb6ab92b1661eeb0b0a4545340c9a5d13dc391))
* setting window ([f9eb03e](https://github.com/marchen-dev/marchen-player/commit/f9eb03e6bed7fdb834db792973997ca38fba9a58))


### Performance Improvements

* player prvoider ([8006a58](https://github.com/marchen-dev/marchen-player/commit/8006a58c0d5796aa6ab19dcdae5394f6c255e1c8))

## [0.0.1-alpha.0](https://github.com/marchen-dev/marchen-player/compare/0c3019d8ef56374c1a9ebbe76beb0bd40f60135a...v0.0.1-alpha.0) (2024-10-12)


### Bug Fixes

*  turn off switching to electron app on every file change ([5faf6fe](https://github.com/marchen-dev/marchen-player/commit/5faf6fec7d726275e6b2c6b1f939b33c4558cf89))
* ci ([18c7ebe](https://github.com/marchen-dev/marchen-player/commit/18c7ebe03715dd732ba88ecaa70beb6c70418cf7))
* ci ([3a35f7c](https://github.com/marchen-dev/marchen-player/commit/3a35f7c5473107c9b0d6cfcde3bccfd502ac22dc))
* ci ([56553d5](https://github.com/marchen-dev/marchen-player/commit/56553d50113981933cb87f220e2f622c1d45cad6))
* ci ([3f7a296](https://github.com/marchen-dev/marchen-player/commit/3f7a296cc3879eb587db983c18bdd8a02cc2f919))
* ci ([6bfa8cf](https://github.com/marchen-dev/marchen-player/commit/6bfa8cfa957d1f30f496fd9fe12120030f2ffeec))
* ci ([1efb09c](https://github.com/marchen-dev/marchen-player/commit/1efb09ce7b5a82dc8d2cd5710fb4c0b2ea9f5581))
* ci ([4bdbd88](https://github.com/marchen-dev/marchen-player/commit/4bdbd88fae59c8fa1dcbe45a48e98dfc3ef10465))
* ci ([01f08c4](https://github.com/marchen-dev/marchen-player/commit/01f08c43c32e56d012a18dc364c948b1994eafd4))
* ci ([2caa7ff](https://github.com/marchen-dev/marchen-player/commit/2caa7ff9f1b0b6a5db8b4a886a508eb2a17dd550))
* ci release ([77c0cfd](https://github.com/marchen-dev/marchen-player/commit/77c0cfdb992610067ea2dc56225ffa5f533e79fa))
* **deps:** update dependency @tanstack/react-query to v5.51.24 ([#12](https://github.com/marchen-dev/marchen-player/issues/12)) ([8ab541c](https://github.com/marchen-dev/marchen-player/commit/8ab541c382565a1c522f783752f771d12dbd313c))
* **deps:** update dependency @tanstack/react-query to v5.55.2 ([#16](https://github.com/marchen-dev/marchen-player/issues/16)) ([48cfa31](https://github.com/marchen-dev/marchen-player/commit/48cfa318c5615d57b6a75ab2034c2efcfbb1fb3b))
* **deps:** update dependency @tanstack/react-query to v5.55.4 ([#31](https://github.com/marchen-dev/marchen-player/issues/31)) ([3b8308d](https://github.com/marchen-dev/marchen-player/commit/3b8308d919737c04a31b94e2efb354576db97c7e))
* **deps:** update dependency @tanstack/react-query to v5.56.2 ([#37](https://github.com/marchen-dev/marchen-player/issues/37)) ([2e8e207](https://github.com/marchen-dev/marchen-player/commit/2e8e207ff2441dedb66b1680343a685276fc8cf0))
* **deps:** update dependency @tanstack/react-query to v5.59.8 ([#24](https://github.com/marchen-dev/marchen-player/issues/24)) ([da84b3a](https://github.com/marchen-dev/marchen-player/commit/da84b3aae9605657a7866efe543b7dc3552a8995))
* **deps:** update dependency electron-updater to v6.3.4 ([#28](https://github.com/marchen-dev/marchen-player/issues/28)) ([9ecd0df](https://github.com/marchen-dev/marchen-player/commit/9ecd0dfe995083c21f4edb90ca26b3c2895a78d5))
* **deps:** update dependency electron-updater to v6.3.9 ([#19](https://github.com/marchen-dev/marchen-player/issues/19)) ([8018ade](https://github.com/marchen-dev/marchen-player/commit/8018ade85bd247a12344036eea58a01e4c73c80f))
* **deps:** update dependency jotai to v2.10.0 ([#9](https://github.com/marchen-dev/marchen-player/issues/9)) ([3354c81](https://github.com/marchen-dev/marchen-player/commit/3354c815ca07255ac90f0b70d85d7095fe9b5ea4))
* **deps:** update dependency lucide-react to ^0.439.0 ([#23](https://github.com/marchen-dev/marchen-player/issues/23)) ([3e926bf](https://github.com/marchen-dev/marchen-player/commit/3e926bfea3c459e7e2b7971a03143a0e392bb210))
* **deps:** update dependency lucide-react to ^0.441.0 ([#40](https://github.com/marchen-dev/marchen-player/issues/40)) ([39d4be4](https://github.com/marchen-dev/marchen-player/commit/39d4be4f4dab73c4c7e2543e3329e39f4f4daf9d))
* **deps:** update dependency lucide-react to ^0.451.0 ([#11](https://github.com/marchen-dev/marchen-player/issues/11)) ([da7efdd](https://github.com/marchen-dev/marchen-player/commit/da7efddbae95bf256aed298dcfd5ae807a9351d9))
* **deps:** update dependency ofetch to v1.4.0 ([#53](https://github.com/marchen-dev/marchen-player/issues/53)) ([2cb0130](https://github.com/marchen-dev/marchen-player/commit/2cb01301a19d781af6dea75dc6e9eaa7e522cec5))
* **deps:** update dependency ofetch to v1.4.1 ([#20](https://github.com/marchen-dev/marchen-player/issues/20)) ([8421519](https://github.com/marchen-dev/marchen-player/commit/842151959abfff15ed8ec4149e52d995b6d9682b))
* **deps:** update dependency react-router-dom to v6.26.1 ([#11](https://github.com/marchen-dev/marchen-player/issues/11)) ([9b93c4c](https://github.com/marchen-dev/marchen-player/commit/9b93c4c2595e4fc86a492f2750093a37e12c6310))
* **deps:** update dependency react-router-dom to v6.26.2 ([#33](https://github.com/marchen-dev/marchen-player/issues/33)) ([4f8f58f](https://github.com/marchen-dev/marchen-player/commit/4f8f58f394b7f073f112c00478b6a36b1a7e99f4))
* **deps:** update dependency tailwind-merge to v2.5.3 ([#21](https://github.com/marchen-dev/marchen-player/issues/21)) ([3fb6aa1](https://github.com/marchen-dev/marchen-player/commit/3fb6aa18d27e054309c58066a574f7a0cbef5116))
* **deps:** update fontsource monorepo to v5.1.0 ([#41](https://github.com/marchen-dev/marchen-player/issues/41)) ([fac529b](https://github.com/marchen-dev/marchen-player/commit/fac529bc5adb8c4c5ab5eb278a11c8e9a1981cb4))
* **deps:** update radix-ui-primitives monorepo ([beebeeb](https://github.com/marchen-dev/marchen-player/commit/beebeeb9eef4ac84c02ceb5c38a287b9d482e8e1))
* esilint ([56768c0](https://github.com/marchen-dev/marchen-player/commit/56768c03950116e6d3e592a955fec8f5b5634c7c))
* Importing the same hash video cannot match the danmu ([995b7c2](https://github.com/marchen-dev/marchen-player/commit/995b7c23ed9997f59280724f156cac2c352baeb1))
* npm user name ([cbbe9ba](https://github.com/marchen-dev/marchen-player/commit/cbbe9baa1a8a31fce53bc077feffa8548083d32d))
* pnpm lock ([b173938](https://github.com/marchen-dev/marchen-player/commit/b17393802e1ad70cc2f70feae6357a4064f700d3))
* pnpm lock file ([b9eb86d](https://github.com/marchen-dev/marchen-player/commit/b9eb86d83e7749f32cdfad2a1c91b329918f4bb4))
* reduce icon gap ([f133569](https://github.com/marchen-dev/marchen-player/commit/f13356989d23a2553c418fa65c92cfd2aa360984))
* refetch after maximum ([13ed564](https://github.com/marchen-dev/marchen-player/commit/13ed564ffdcffe1229196822068d172911f92d40))
* ua ([d059dff](https://github.com/marchen-dev/marchen-player/commit/d059dff3b78ff20151b2ffe058033156c5d1cb4e))
* windows executableName ([70d6f73](https://github.com/marchen-dev/marchen-player/commit/70d6f732984b8ba20e6cf2fcdeaf5281ba4965ce))


### Features

* add renovate.json ([#1](https://github.com/marchen-dev/marchen-player/issues/1)) ([ea76ce1](https://github.com/marchen-dev/marchen-player/commit/ea76ce15ef6ecdfa2dd8a0c5eb66606df882c226))
* app icon ([9c40e44](https://github.com/marchen-dev/marchen-player/commit/9c40e44296ef3d746684198d6d84d7a02fb44a05))
* artplayer config ([48004a9](https://github.com/marchen-dev/marchen-player/commit/48004a9cf975303215a7d139f7c32f4af471cb8b))
* artplayer deps ([67e6edc](https://github.com/marchen-dev/marchen-player/commit/67e6edc4867a4800794028e935f8d4cca4229d93))
* auto update app ([0ff764a](https://github.com/marchen-dev/marchen-player/commit/0ff764a7cf796c47e7d9efb124ad6f11e2ce46bb))
* automatic deployment ([eebe136](https://github.com/marchen-dev/marchen-player/commit/eebe13673dded71c9084927ec1091195ce334858))
* bump version ([5a305e1](https://github.com/marchen-dev/marchen-player/commit/5a305e138a218e1195915c2268b1b3e306b8f843))
* click to add new video ([68fc945](https://github.com/marchen-dev/marchen-player/commit/68fc945e0dcb4802c04001b86ac55d46054e2fa0))
* click to component ([fe12f4d](https://github.com/marchen-dev/marchen-player/commit/fe12f4da897e77b06f957f7f90dbec85c36050f1))
* custom font and dark mode ([494ad2a](https://github.com/marchen-dev/marchen-player/commit/494ad2ac316238774fa15b85f314d37990d1dee7))
* daisyui ([9870db0](https://github.com/marchen-dev/marchen-player/commit/9870db0280903d9401a9ac33988de57d6e309206))
* danmu.js ([0cf9f5c](https://github.com/marchen-dev/marchen-player/commit/0cf9f5c9b4fa95111cfac84979b91e283cc8fd27))
* dark mode ([4f9a447](https://github.com/marchen-dev/marchen-player/commit/4f9a447e2ead5ed69ec00fe24f04ecf163063e9e))
* destroy player when switching videos ([c3e7060](https://github.com/marchen-dev/marchen-player/commit/c3e7060f1dd417bc499a8ceb8002918686749def))
* display the specific anime name and the number of danmu when playing anime ([edaf033](https://github.com/marchen-dev/marchen-player/commit/edaf03301f46358f139a3f72db0d2dc05f448616))
* Dock with DanDanPlay interface ([e469fe8](https://github.com/marchen-dev/marchen-player/commit/e469fe8232ae7a2feb9014e22c67944d40a78e04))
* drag to play the video ([4eee322](https://github.com/marchen-dev/marchen-player/commit/4eee322e8f1c7a5ba53568d4da2bbcc98321e0fd))
* electron builder ([14acb5f](https://github.com/marchen-dev/marchen-player/commit/14acb5f74e6c58e6854357609c8c8ed5d286bb46))
* eslint config ([0c3019d](https://github.com/marchen-dev/marchen-player/commit/0c3019d8ef56374c1a9ebbe76beb0bd40f60135a))
* init loading timeline ([ce2a47e](https://github.com/marchen-dev/marchen-player/commit/ce2a47eeb4f68c81613ad9f45a9c58f0cdce6f13))
* loading progress ([e4c8cf8](https://github.com/marchen-dev/marchen-player/commit/e4c8cf871884ea56d3366ab71452180864f17649))
* logo font ([fa986e6](https://github.com/marchen-dev/marchen-player/commit/fa986e6afcb2a0efc8d0d13bacce04b7d4fb4875))
* match toast ([5d29864](https://github.com/marchen-dev/marchen-player/commit/5d2986461e8db329a918034240571a21021d371e))
* maximum button ([070c363](https://github.com/marchen-dev/marchen-player/commit/070c36328d292572ab43e0cf3200430b3ea4e31d))
* MIT LICENSE ([7fa502d](https://github.com/marchen-dev/marchen-player/commit/7fa502df45f238f4ab29e64c43b3c42c793252c4))
* narrow the import click range ([22a8a13](https://github.com/marchen-dev/marchen-player/commit/22a8a13373950012903e9aa9d64571700c784428))
* prettier ([6fd58fd](https://github.com/marchen-dev/marchen-player/commit/6fd58fdb6a400b9d40caaaf3aab3aad1530eb2da))
* routes ([fd989a0](https://github.com/marchen-dev/marchen-player/commit/fd989a02efdf68d0e47c2c1fa8ed71f4d8a74ed1))
* routing switch ([93b76fb](https://github.com/marchen-dev/marchen-player/commit/93b76fbda12c1412199831a652dcb167b7157e78))
* shadcn toast ([91c1006](https://github.com/marchen-dev/marchen-player/commit/91c1006b4ad8a35cb4251ef72be3a495619792a6))
* show tool ([f9fe0cc](https://github.com/marchen-dev/marchen-player/commit/f9fe0cc8d1fb8b85a70593b6f94068e5de3fa881))
* sidebar layout ([d56032a](https://github.com/marchen-dev/marchen-player/commit/d56032ac7e39f68fcab37b812755406a941af0d4))
* tailwind config ([128ef48](https://github.com/marchen-dev/marchen-player/commit/128ef48afc6ed36bb74c5dfe49cdbf63e8f34032))
* tipc ([e32ffeb](https://github.com/marchen-dev/marchen-player/commit/e32ffeb8f704aba6acc00c7c085465d2f7e8325d))
* title bar for windows ([b049f34](https://github.com/marchen-dev/marchen-player/commit/b049f346f611c116d12572526aae2381a4761808))
* vite host ([d39b0e4](https://github.com/marchen-dev/marchen-player/commit/d39b0e452bac8d013a84b8d8ee5348094a44e67d))
* vite server export 0.0.0.0 ([3dd9a78](https://github.com/marchen-dev/marchen-player/commit/3dd9a7834f6463daa9fa0ead8f16d92f12f8624b))
* web toast ([195e97c](https://github.com/marchen-dev/marchen-player/commit/195e97c141e7dd7712b5f8ed1f541cffeb7cb03d))
* website icon ([fbb793a](https://github.com/marchen-dev/marchen-player/commit/fbb793a08fc50b398daabe68bda7a908109d0b14))
* when there is no exact match, manually select the anime ([a427ade](https://github.com/marchen-dev/marchen-player/commit/a427ade585d53b740852ca87b3c292a7fa24911c))
* windows titlebar ([b3ed388](https://github.com/marchen-dev/marchen-player/commit/b3ed38830d2d69db2f5bb2e0a5160e9aba8bd8a2))
* xgplayer ([a4e4364](https://github.com/marchen-dev/marchen-player/commit/a4e43649fb873bc12e822f0fa7814b733a6c417e))


### Performance Improvements

* Improve hash computation speed ([a402d19](https://github.com/marchen-dev/marchen-player/commit/a402d19eda56bdfc02fc95f914dfdf53824e3c30))


### Reverts

* xgplayer ([69a86fd](https://github.com/marchen-dev/marchen-player/commit/69a86fdb2bf620714a72da49d9e25ccc10ce663f))
