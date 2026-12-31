# Marchen 可观测性运行手册

## 当前事件口径

所有安装数按匿名 install_id 去重。Web 清除站点数据或重置会产生新 ID，不等于自然人身份。独立 Web 活跃筛选 environment=production、app_target=web，排除 entry_source=site_embed，历史缺失来源的事件保留。

| 指标                  | 当前事件                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DAU / WAU / MAU、留存 | app_session_started 的唯一 install_id                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 启动到播放漏斗        | 同一 app_session_id 下 video_import_started → video_import_completed → media_prepare_completed → playback_started，按 operation_id 关联一次导入                                                                                                                                                                                                                                                                                                                                                       |
| 功能使用率            | feature_used 的 feature/action                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 自动切兼容率          | playback_engine_changed，trigger=automatic、to=compat、result=success；按唯一 operation_id 去重，分母为同窗口唯一 video_import_started operation_id                                                                                                                                                                                                                                                                                                                                                   |
| 播放失败              | playback_failed；区分 attempt_id 的失败尝试与用户最终未能播放，恢复成功不可直接计为最终失败                                                                                                                                                                                                                                                                                                                                                                                                           |
| 加载模式              | video_import_completed / danmaku_match_completed / playback_ready 的 load_mode：complete 等弹幕就绪再播放，play_first 设置开启的先开播、后台接入弹幕，play_now 为设置关闭时用户在加载中点「先播放，弹幕后台加载 / 先播放 / 直接播放」临时转为先开播；video_import_completed 在点击前上报，仍记原设置。三种模式分开对比                                                                                                                                                                              |
| 开播与弹幕到达        | playback_ready.duration_ms 为导入开始到可播放（play_now 下即用户点击的时刻）；danmaku_match_completed.duration_ms 为导入开始到匹配结果确定。complete 下两者同时发生，play_first / play_now 下后者晚于前者；result 的 unmatched / failed 只在 play_first / play_now 出现                                                                                                                                                                                                                               |
| 匹配阶段耗时          | danmaku_match_completed 的 matching_ms（匹配接口与回退）、user_wait_ms（停在候选选择框）、danmaku_load_ms（弹幕下载）为各阶段累计停留时长，未经过的阶段不出现；优先播放的后台阶段同样计入；video_import_completed.hash_ms 为 hashing 步骤耗时，用来区分远程来源慢在识别前缀还是导入                                                                                                                                                                                                                   |
| 新视频匹配率拆解      | 用 match_origin 排除 history（播放记录直接命中），其余按 result 分组。play_now 上线后用户提前开播不再产生 none，而是 load_mode=play_now 加后台最终 result，按 skip_from_step 拆：matching 多为等不及（可看最终是否匹配上），loading_danmaku 为等弹幕下载不及，waiting_user 为「稍后选择」（结合 candidate_count，0 通常为弹弹play 不认识该视频），match_failed 为接口失败后先播放；旧客户端仍为 result=none 加 skip_from_step。cancelled 的 skip_from_step 为被切走时的步骤。以上字段上线前的数据为空 |
| 首帧                  | playback_started.time_to_first_frame_ms，按 engine/backend/dist 分组                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| seek | playback_seek_completed 使用 SDK 的 seeking 和 seekend，按 sessionId 与 requestId 在本地配对，耗时和结果取自 SDK。切音轨和取消拖动回到原位置（scrub-cancel）引起的重定位不计入，切核本身不结算定位。按 source_type、engine 和 seek_distance_s（与上次播放位置的绝对秒差）分组，筛选 result=success 后看 duration_ms 分位数。原生内核的 target_buffered 表示开始跳转时目标落在媒体缓冲区内，无法推断网络缓存是否命中。兼容内核不填。 |
| 远程内封文本字幕 | subtitle_remote_text_session 在已创建的选轨会话释放时汇总一次。source_type 区分 webdav 和 remote-url。first_cue_ms 从开始解析选轨到收到首条字幕，整段未收到时缺省。cue_count 为收到的事件数。read_bytes 累计成功读取的字节（含索引，可能命中缓存），range_retries 和 window_retries 分别统计底层范围请求和预读窗口重试。interruptions 记录中断次数，recoveries 记录其后重新完成预读的次数，含跳转后恢复。选轨前失败另查 subtitle_failed。 |
| 多声道混缩 | audio_downmix_session 在兼容内核释放媒体时按实际使用手动混缩的音轨汇总一次。按 codec 和 input_channels 分组，用 sum(limited_frames) / sum(sample_frames) 计算已排程音频块中混缩峰值超过阈值的采样帧占比。左右同时超限计一次，保持及恢复期未超限的帧不计入分子。 |
| 卡顿                  | playback_ended 的 stall_count、stall_duration_ms、watched_ms，显著卡顿阈值 1 秒                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 文本解码 | import_text_decoded：每次读取外挂字幕或本地弹幕时记录 kind（subtitle / xml / json）、encoding（解码器规范名）、method（bom / xml / utf16_pattern / utf8 / detector / fallback）、confidence（仅检测库返回分数，其他为 null）。fallback 表示按 UTF-8 容错读取。恢复历史和重选也可能触发，事件仅表示完成解码，不代表解析或导入成功。 |
| 字幕失败              | subtitle_failed.stage：resolve / renderer / catalog / import / bitmap（位图字幕 PGS 会话在播放中失败，2026-11-09 起）；用户取消、跳转中止不计故障。Sentry issue 按 stage + reason 聚合，原始错误的说明与调用栈在 context `subtitle.message` / `subtitle.stack` 及关联异常（cause）里，排查 reason=unknown 时看这里（2026-12-16 起，此前只有固定标题）。本地内嵌字幕扫描失败时仍尝试加载外挂和恢复历史。EBML 元素头解析失败时，Sentry 的 `subtitle.container` 记录文件头特征 format、前 8 字节以内的十六进制 header、元素绝对偏移 elementOffset 和首字节 firstByte。确认以 ISO BMFF 的 ftyp 盒开头时静默跳过扫描。 |
| 字幕失败原因          | subtitle_failed.reason：read_failed / not_downloaded / unsupported_format / too_large / vtt_header / timestamp_invalid / empty / container_invalid / block_invalid / event_invalid / text_encoding / decompress_failed / track_missing / unknown；后六项来自内嵌字幕解析（2026-11-09 起，此前内嵌失败几乎都记为 unknown，前后不可直接对比）；SRT / VTT 个别坏块会跳过并给出 warning，只有整份无可用字幕才计失败；stage=bitmap 时 reason 为位图会话原因码：index_missing（没有可用索引）/ block_invalid / decode_failed / read_failed / worker_failed（预算超限不报错，只淘汰缓存或缩小解码范围），个别块失败只计入会话汇总、不单独上报 |
| 内嵌字幕能力边界      | subtitle_track_unsupported：列出内嵌轨时每条不支持的轨道记一次（同一媒体同一轨道每次会话只记一次），codec 为枚举（pgs / vobsub / dvbsub / textst / webvtt / usf / kate / arib / ass / ssa / srt / other），reason 为 codec / bitmap_codec（未接入的图片字幕，如 VobSub）/ missing_index（PGS 所在文件完全没有 Cues）/ encrypted / compression_algo / multi_encoding / time_scale，container 为 mkv / mk3d / webm / other。这是能力边界统计，不是故障，不进 Sentry；用户能否选择不影响计数。用于评估 PGS 等格式的需求量。2026-11-09 起 PGS 已支持，pgs 只在 missing_index 等情况下出现，此前的 pgs / codec 计数不能与之后直接对比 |
| 位图字幕会话          | subtitle_bitmap_session（关键事件）：每次关闭 PGS 字幕或结束播放记一次。mode 为 index（按字幕 Cues 定位）/ scan（缺少字幕索引，借视频索引有限扫描）；first_bitmap_ms 为打开会话到第一次送出有内容位图的耗时（整段没有字幕时缺省）；read_bytes 为会话实际读取的字节数；max_backtrack 为跳转后往回找 epoch 起点的最大步数；block_failures / decode_failures 为跳过的坏块与合成失败数；hdr 表示应用了 HDR 提亮；engine 为 native / compat；stats_missing=true 表示 Worker 未在关闭时限内回报统计 |
| GPU 软件渲染占比      | app_session_started.gpu_acceleration：hardware / partial（视频解码退回软件）/ software（合成退回软件）；仅桌面端，按 install_id 去重                                                                                                                                                                                                                                                                                                                                                                  |

**选择弹幕弹窗**：首次匹配时，点击「先播放」、右上角关闭或按 Esc 均触发一次 `feature_used(danmaku_match, play_now)`，此前关闭会取消打开视频。播放中重新匹配的关闭不计入。视频链接预览和导入失败分别记录为 `danmaku_link_preview` 和 `danmaku_link_import`，取消及已失效的请求不报错。

**口径断点（直接播放）**：加载页按钮由「直接播放」（跳过弹幕）改为「先播放，弹幕稍后加载」（本次临时优先播放，匹配失败页仍为「直接播放」），选集弹窗按钮改为「稍后选择」；`feature_used(danmaku_match, skip)` 改为 `feature_used(danmaku_match, play_now)`，仅在选集弹窗触发。上线前后的 result=none 不可直接对比。

关键事件有本地 outbox（见 outbox.ts），并不代表服务端一定已收妥。终端关闭、网络及采集拦截会造成缺失，漏斗应按相同时间窗与操作去重，不混用事件条数和安装数。

### SDK 播放错误分类

桌面媒体读取失败时，SDK 将网络中断和无效分段映射为应用的 `network`，将文件版本变化映射为 `source-unavailable`。原生媒体错误码 1～4 分别归入 `aborted`、`network`、`decode`、`not-supported`。切源等主动取消不作为异常上报。排查时结合错误上下文里的 `nativeCode`、`httpStatus`、`stage` 和 `retryable`，后者表示读取器允许重试，不代表重试成功或剩余次数。自动切换内核成功不计为最终播放失败。

桌面远程播放分段请求遇到网络异常、408、429 或 5xx 时，主进程最多追加两次尝试（退避 250 / 500 ms）。已处理的响应带 `X-Marchen-Retry-Exhausted`，渲染进程不再对这次响应追加请求。流式响应已经开始后发生的中断仍由读取端处理。主进程不会把远程请求异常统一改写为 404。

同一播放会话遇到租约失效、媒体源 401 / 403 或浏览器原生网络错误时最多重新打开一次。恢复成功仅记录 recovered 的操作日志。最终失败才展示错误并报告 `engine_start`，错误上下文 `playback` 提供可用的 HTTP 状态、SDK 错误码、原生错误码和失败阶段。文件变化或分段校验失败不自动续租。

## Sentry

MediaBunny 无法识别封装时，自动和原生模式会尝试原生播放。成功出画记为 `media_prepare_completed.reason = native-format-fallback`。强制兼容模式或原生尝试失败时，`player.prepare_source` 保留原始格式异常，Sentry 的 `diagnostics.media` 包含文件扩展名 `extension`、大小 `size_bytes`、前至多 32 字节的十六进制 `header_hex`（读取失败为 null）以及尝试原生播放时的 `native_error`。这些明细不进入产品事件。

查询标签：release、dist、app_target、runtime、platform、arch、package_type、error_code、gpu_acceleration（桌面端，主进程启动后写入）。字幕主动降级错误使用 SUBTITLE_RESOLVE_FAILED / SUBTITLE_RENDERER_FAILED / SUBTITLE_CATALOG_FAILED / SUBTITLE_IMPORT_FAILED / SUBTITLE_BITMAP_FAILED。字幕失败上报只构造阶段与错误类型的稳定诊断错误（为聚合而非隐私），失败原因放在 subtitle_reason 标签与 diagnostics.subtitle.reason，fingerprint 按阶段加原因聚合（`['subtitle', stage, reason]`，2026-11-09 起；此前只按阶段，旧 issue 会停止增长并拆分为按原因的新 issue）。组件捕获错误后不能仅 setError，必须显式经过 telemetry 边界。

Web 使用 @sentry/react；Electron 使用对应 SDK。Source Map 构建期上传，运行时变量不包含上传认证。SDK 接入、日志和单元测试成功不证明线上事件、源码还原或告警已验收。

## 采集与脱敏策略

按产品决定完整上报，客户端不做任何隐私遮蔽或脱敏：

- Sentry 与 PostHog 不改写 URL、token、本地路径、文件名、界面文本或输入框内容；`sendDefaultPii` 开启。
- 两端回放均不遮蔽文字与输入（PostHog `mask_all_text` / `maskAllInputs` 与 Sentry `maskAllText` / `maskAllInputs` 均为 false）。
- 唯一的回放屏蔽是弹幕运动层的 `data-telemetry-replay-block`，原因是高频 DOM mutation 会拖垮录制和播放，不是隐私；Sentry 也忽略该层上的 UI breadcrumb。视频、canvas 字幕与缩略图本来就不录像素，无需屏蔽。
- `services/telemetry/bound.ts` 只限制长度、深度、集合大小并消除循环引用，防止 payload 被拒收，不承担脱敏职责。
- Sentry 服务端默认的 Data Scrubber 与 IP 存储限制仍会替换 password/token 等字段，客户端代码覆盖不到；需要完整数据时到 Sentry 项目设置 → Security & Privacy 关闭 “Data Scrubber”“Use Default Scrubbers”“Prevent Storing of IP Addresses”。

结构化产品事件（PostHog capture）仍只带白名单枚举与数值，这是为了聚合维度稳定、避免高基数，不是隐私限制；需要明细排障时看回放、breadcrumb 与 Sentry context。

## 发布

Web 走 [EdgeOne 独立发布](./web-edgeone-release.md)，不再由 Electron tag 协调。release=Marchen@版本+提交，生产 dist=web/environment=production，预览 dist=web-preview/environment=preview。构建校验变量、上传 Source Map 并检查不携带 .map；生产 deploy 记录应晚于实际发布成功。

Electron tag workflow 继续完成桌面各平台的 Source Map、release 和安装包发布。Main/Preload/Renderer 的诊断独立于 Web 发布。

桌面 dist 为 `darwin-arm64`、`win32-x64`、`linux-x64`、`linux-arm64`。`package_type` 区分安装形态：`mac-app`、`nsis`、`appimage`、`deb`，开发态为 `unpackaged`，Web 为 `web`；Sentry main 端作为 tag，renderer 与 PostHog 作为公共属性。Linux 上 `appimage` 走应用内自动更新、`deb` 只提示下载，评估 Linux 版本分布与崩溃率时按 `package_type` 拆开看；兼容内核回退率按 `dist` 分组观察 Linux 软解占比。

## 本地验证

开发默认不上报，只有显式 VITE_TELEMETRY_DEBUG=true 才临时打开。分别验证会话、播放漏斗、字幕错误、React 异常、Source Map、回放和告警；检查结束关闭诊断窗口。不要将本地 .env 的秘密提交。回放只排除弹幕运动层；实际采集范围需要在后台核实。

FFmpeg/Gateway/media.generation 与 compat_fallback_triggered 为历史版本口径，不适用于现在的 native/compat 内核；历史事件不直接拼接为同一条性能趋势。

## 下载与远程导入事件

- `download_add_result`：HTTP／磁力／种子元数据读取、创建请求的结果与耗时。
- `download_state_changed`：新建、完成、失败、选集变化，含类型、选中文件数、容量及已完成字节。`elapsed_ms` 是自任务创建以来的墙钟时间（含暂停），不是纯传输耗时。
- `download_action_result`：暂停、继续、重试、删除、播放、打开目录及选集操作的结果；删除只记录是否同时删除文件。
- `download_progress_stalled`：运行任务连续 60 秒无已完成字节增长，每个停滞阶段只报一次；HTTP 排队、暂停和校验阶段不计入。BT 附带本轮接收量、节点数和校验失败次数，不上传节点地址。
- 优先播放下首次打开直链或媒体源时，`remote_import_result` / `media_source_open_result` 的 `fingerprint_deferred=true` 表示导入完成后才等待指纹结果。此时 `fingerprint=false`、`received_bytes=0` 不是指纹失败或没有网络传输；后台读取耗时归入后续匹配阶段。对比首帧需看实际播放事件，不能只用导入时长。
- `remote_import_result`：远程导入成功、失败或取消，含耗时、是否恢复历史、是否取得指纹及读取字节数，不上传指纹值。开启优先播放、已选择直接播放或已匹配剧集时，同一上游地址的强 ETag 和大小一致可复用历史指纹。此时 `fingerprint=true`、`received_bytes=0`，只表示跳过识别片段，不含探测和实际播放流量。
- `video_import_started.source` 增加 `remote_url` / `download`，影视库远程记录仍标为 `library`。
- `feature_used` 补充弹幕复制结果、节点详情打开、文件列表展开及下载设置保存；不包含弹幕原文或保存目录。

## 媒体源事件

媒体源（WebDAV / Jellyfin / Emby）仅桌面端提供，`provider` 取 `webdav` / `jellyfin` / `emby`。错误码取自 `@marchen-dev/shared/media-sources` 的 `MEDIA_SOURCE_ERROR_CODES`：`auth_failed`（仅 401）、`forbidden`（403，账号有效但无该项权限，不标记重新登录）、`unreachable`、`certificate`、`unsupported_version`、`range_unsupported`、`not_found`、`content_changed`、`source_removed`、`invalid_input`、`invalid_response`。

- `media_source_saved`：添加、编辑、重新登录（`action` 为 `add` / `update` / `relogin`）的结果；失败时带 `error_code`。保存前必须测试连接通过，所以失败基本代表连接测试失败。
- `media_source_browse_failed`：浏览某一层级失败。`auth_failed` 之后来源会被标记为需要重新登录，同一来源后续浏览不再发请求，直到重新登录。
- `media_source_open_result`（关键事件，走 outbox）：打开条目（provider 租约 + 按需读取最多 16 MiB 识别前缀）的结果，与 `remote_import_result` 同口径：`duration_ms`、`restoring`（命中已有播放记录）、`fingerprint`（是否取得指纹）、`received_bytes`；取消不算失败。来源已被移除时查不到 `provider`，不上报这条事件。
- `video_import_started.source` 增加 `media_source`（从媒体源页面或媒体源播放列表打开）；从影视库、播放记录续播媒体源条目仍分别标为 `library` / `history`。
- `video_import_completed.media_kind`：视频的实际来源类型，`local` / `web_file` / `remote_url` / `media_source`，与入口 `source` 正交。按来源对比开播、首帧与卡顿时用它，经 `operation_id` 关联播放事件；该字段上线前的数据没有它。
- `feature_used(media_source, action, value)`：`open_source`（进入来源，value 为 provider）、`enter`（进入下一层，value 为节点类型）、`switch_view`（value 为 `grid` / `list`）、`refresh`、`remove`（value 为 provider）、`open_from_player`（播放器空态入口）。
- 运营错误（`reportOperationalError`，`ipc` 域，error_code 形如 `IPC_AUTH_FAILED`）：
  - 涉及操作：`media_source_add` / `media_source_update` / `media_source_relogin`、`media_source_remove`、`media_source_browse`、`media_source_open`。
  - 用户环境造成的错误码（`auth_failed`、`forbidden`、`unreachable`、`certificate`、`unsupported_version`、`not_found`、`content_changed`、`source_removed`）只记 warning 日志，不作为 Sentry 异常，避免 NAS 关机、输错密码刷屏；`invalid_response`、`range_unsupported`、`invalid_input` 更可能是自身缺陷，仍上报异常。该分类只对 `MediaSourceError` 生效。产品事件的 `error_code` 不受影响，照常统计。
  - 已降级、只记 warning 日志：`media_source_siblings`（没有上一集 / 下一集）、`media_source_subtitles`（字幕列表读取失败）、`media_source_read_subtitle`（异常本身已由 `SUBTITLE_RESOLVE_FAILED` 上报，这里补上带错误码的诊断记录）。
- 海报代理（`marchen://source-image`）失败只返回 404，界面显示占位图，不上报，以免浏览一页产生大量错误。
- 服务器地址、条目路径、标题都属于高基数值，不放进事件属性；排障时看 Sentry context 和 breadcrumb。凭证只保存在主进程的 `media-sources.json`，不会出现在 renderer 的请求或日志中。

## 网页端客户端推荐

- `feature_used(desktop_promo, action)`：网页端首次访问时右下角的「下载桌面客户端」卡片。`shown` 为展示（播放器空闲 3 秒后出现），`download` 为点击下载，`dismiss` 为关闭或「以后再说」。
- 点击下载或关闭后在 localStorage 写入 `marchen:desktop-promo-seen`，不再出现；展示中开始播放会暂时收起，不算看过，所以同一安装可能出现多次 `shown`，转化率按唯一 install_id 去重计算。

## 网页端示例视频

只在 Web 端、配置了 `VITE_SAMPLE_ASSETS_URL` 时出现，入口是空态的「播放示例番剧」。示例的加载与播放沿用常规链路：`video_import_started.source = sample`、`video_import_completed.media_kind = sample`、`danmaku_match_completed.match_origin = sample`，之后的 `playback_*`（开播、卡顿、失败、结束时的观看时长）按 `operation_id` 关联。

- `sample_requested`：点击入口。
- `sample_load_failed`：示例打不开。`stage = resource` 为开播前核对文件（HEAD）失败，`playback` 为播放内核报错；`http_status` 来自失败后补发的 HEAD（0 表示请求本身失败），用来区分 CDN 回源失败（如海外节点 522）与浏览器解码问题。
- `sample_progress`：实际观看（只计播放中，不含暂停、拖动、卡顿）到 1 / 5 / 10 分钟及播完各报一次；关闭页面时 `playback_ended` 可能丢失，用它看用户看到哪里离开。
- `sample_converted`：看过示例后，同一次打开页面里第一次加载了自己的视频；`watched_ms` 为此前示例累计观看时长。
- `feature_used(sample_promo, action)`：观看中右下角的下载客户端提示。`shown` 的 value 为 `触发方式:第几次`（触发方式 first / interval / pause），`download` / `dismiss` / `auto_hide` 的 value 为第几次出现。提示内容固定为一条，列出桌面版的三个亮点。出现规则集中在 `services/sample/promo-policy.ts` 的 `SAMPLE_PROMO`，调参前先看各触发方式、各次出现的点击率。

## 桌面更新事件

主进程不接 PostHog：检查、下载的结果记在更新状态的 `outcome` 里推给页面，由 `services/telemetry/updates.ts` 按编号去重后上报。Windows 与 Linux AppImage 走 electron-updater，三个事件都有；Mac 由 Sparkle 原生窗口处理，只有 `desktop_update_applied`。

- 两个事件都带 `source`（最终使用的更新源：`mirror` 为 R2 镜像，`github`）与 `fell_back`（是否从镜像回退过）。镜像直接成功率 = `source = mirror` 的比例；回退救回率 = `fell_back = true` 且成功的比例。主进程日志里每次回退有一条 `updater / mirror_fallback`，带阶段与错误码。
- `desktop_update_checked`：检查结束。`trigger` 为 `startup`（启动 10 秒后自动）或 `manual`（关于页、菜单）；`result` 为 `available` / `up_to_date` / `failed`。`error_code` 是 electron-updater 的 code、网络错误名（如 `ERR_CONNECTION_TIMED_OUT`）或 `http_<状态码>`，用来看大陆用户连不上 GitHub（渠道文件在 raw.githubusercontent.com）的比例。
- `desktop_update_downloaded`：下载结束。`mode` 为 `differential`（按 blockmap 只下变化的块）或 `full`；`fallback_reason` 为尝试差分失败、退回完整下载的原因（`range_unsupported` 下载服务器不支持多段范围、`old_installer_missing` 没有缓存的旧安装包、`blockmap_missing` 等）；`downloaded_bytes` 为实际下载量，`file_size` 为完整安装包大小。
- `desktop_update_applied`：更新后第一次启动，`from_version` → `to_version`，确认安装成功。
- `feature_used(desktop_update, install_clicked, <版本>)`：仅记录关于页手动安装。Windows 默认在正常退出时静默安装，不自动重启，也不产生点击事件。下次启动才可确认升级，缺少 `desktop_update_applied` 也可能是尚未再次打开应用。
- 差分比例 = `mode = differential` 的下载数 / 下载总数；`downloaded_bytes / file_size` 看实际省了多少。首次从安装包安装、还没经历过应用内更新的用户没有缓存的旧安装包，第一次更新会是 `old_installer_missing` 的完整下载，之后才走差分。

## 远程通知

右下角的通知位由 PostHog 的 Feature Flag `announcement` 下发内容，Web 与桌面端都会显示（手机提示页除外）。实现在 `services/announcement/`，界面在 `components/modules/app/Announcement.tsx`。

**配置步骤**：PostHog → Feature flags → New feature flag → 选 **Targeted release**。

- Key 填 `announcement`；Release conditions 设推送比例，需要排除看过的人时加条件「`announcement_seen_<id>` is not set」。
- Payload 填下面格式的 JSON；平台、版本、时间段、语言都在 payload 里写，由客户端判断（我们上报的平台、版本、语言是事件属性，flag 条件用不了）。
- 停止推送：关掉 flag，或把比例设为 0%。

```json
{
  "v": 1,
  "notices": [
    {
      "id": "qq-group-2026-12",
      "icon": "group",
      "title": { "zh-CN": "加入 Marchen 交流群" },
      "body": { "zh-CN": "和开发者直接交流，抢先了解新版本" },
      "hint": { "zh-CN": "之后也可以在 设置 → 关于 里加入" },
      "hintAction": { "type": "settings", "tab": "about" },
      "action": {
        "label": { "zh-CN": "加入" },
        "target": { "type": "url", "url": "https://qm.qq.com/q/hrUlHbka2c" }
      }
    }
  ]
}
```

| 字段 | 说明 |
| --- | --- |
| `id`（必填） | 唯一标识，只能用字母、数字、`_ . -`；改了 id 所有人会重新看到。这条从下发内容里删掉后本地记录会被清理，删掉的 id 不要再复用 |
| `title`（必填） / `body` / `hint` | 按语言写 `{ "zh-CN": "...", "en": "..." }`；当前界面语言没有标题时整条不显示，其他项缺了只去掉那一项 |
| `icon` | `group` / `gift` / `info` / `sparkles` / `announcement` / `celebrate` / `download`，新增要改代码 `ANNOUNCEMENT_ICONS` |
| `action` / `hintAction` | 按钮与引导文字的去处：`{ "type": "url", "url": "https://..." }`（只允许 https）或 `{ "type": "settings", "tab": "general" \| "downloads" \| "labs" \| "about" }` |
| `platforms` | `["web"]` / `["electron"]`，不填两端都显示 |
| `minVersion` / `maxVersion` | 版本范围（含边界）；本地版本号读不出来（开发构建）时不显示带版本条件的通知 |
| `startAt` / `endAt` | ISO 时间，如 `2026-12-20T00:00:00+08:00` |
| `maxShows` / `intervalHours` | 最多显示几次（默认 1）与两次之间的最短间隔（小时，默认 24） |

- 多条通知按数组顺序取第一条可以显示的；一条关掉后同一次运行里会接着显示下一条。格式错误时整体不显示，单条不合法只跳过这一条（开发者工具控制台有 `[announcement]` 警告）。
- 出现规则：启动 6 秒后、页面可见时出现，不自动消失；播放中也会出现（在播放器里用毛玻璃样式，全屏可见）。匹配提示、示例下载提示、「下载桌面版」卡片显示时让位隐藏，收起后回来。真正出现在屏幕上才算一次；点按钮、引导文字或关闭都把这条记满，之后不再出现。本地记录在 localStorage `marchen:announcements`。
- 本地预览：开发构建的控制台执行 `__announcement.preview()` 立即弹出内置的 QQ 群示例，传入自己的 payload 可以预览别的内容（`__announcement.preview({ v: 1, notices: [...] })`），每次都会清掉显示记录；`__announcement.clear()` 恢复读取 PostHog。调试内容保存在 localStorage `marchen:announcement-debug`，刷新后仍然生效。

事件：

- `announcement_shown`：出现在屏幕上。`show_count` 为第几次，`surface` 为 `player`（播放器内）或 `app`；同时给这个人设 `announcement_seen_<id> = true`。
- `announcement_clicked`：`element` 为 `action`（按钮）或 `hint`（引导文字），`target_type` 为 `url` / `settings`。
- `announcement_dismissed`：点了关闭。
- 点击率 = `announcement_clicked` / `announcement_shown`，按 `announcement_id` 拆分。

## 影视库事件

桌面影视库复用 `feature_used`，按 `feature=library` 过滤。下表列出 `action` 与 `value` 的含义。旧版本的播放和详情事件没有入口值。

| action | value 与统计口径 |
|---|---|
| `play_episode` | 有文件关联并发起播放时记录一次。入口为 `hero`（横幅）、`watching`（继续观看）、`detail`（详情主按钮）、`episode`（选集）、`context_menu`（右键）。不代表成功开播。已有 `context_play` 单独记录右键操作，不能与本事件相加。 |
| `open_details` | `hero`、`watching`、`all`（全部作品）。右键查看详情仍单独记录 `context_details`。 |
| `hero_artwork` | 存在续播候选时，每次挂载影视库最多记一次首页首幅选图结果。`tmdb` 为远程横幅（含缓存），`local` 为播放截图，`none` 为没有可展示的图。该事件衡量最终选图，不代表网络请求或实际曝光。 |
| `hero_switch` | 手动切换方向 `previous`、`next` 或点击其他指示点 `dot`。 |
| `watching_view_all` | 打开继续观看分区。 |
| `sort_change` | 作品排序切换为 `added`、`recent` 或 `name`。 |
| `episode_filter` | 剧集范围切换为 `playable` 或 `all`。 |
| `episode_range` / `episode_locate` | 手动切换分段或点击定位当前集。自动定位不计入，不传集号。 |

## 播放记录事件

- 从播放记录或影视库续播失败（来源已移除、记录无可用路径等）按 `player` 域的 `history.resume.history` / `history.resume.library` 上报；记录缺少路径标记为已恢复，媒体源环境类错误按上条降为 warning。
- `video_import_started.source` 增加 `history`（从播放记录弹窗续播）；从影视库作品续播仍标为 `library`。
- `feature_used(playback_history, action, value)`：`action` 为 `open` / `play` / `reveal` / `delete`，均不带 value。不包含文件名或路径。
- 删除记录失败按 `player` 域的 `history.delete` 上报，在文件管理器中定位失败按 `ipc` 域的 `history.show_item_in_folder` 上报（已提示用户，标记为已恢复）。

## 弹幕屏蔽事件

- `feature_used(danmaku_block, action, value)`：
  - `add_keyword` / `add_regex`：新增规则，`value` 为入口 `dialog`（管理弹窗）/ `hover`（画面悬停工具条）/ `list`（弹幕列表）。
  - `undo`：撤销一次悬停或列表屏蔽，`value` 为对应入口。
  - `remove_rule`、`enable` / `disable`（总开关）：不带 value。
  - `mode_enable` / `mode_disable`：`value` 为 `scroll` / `top` / `bottom`。
  - `open`：打开管理弹窗，`value` 为打开时本集已屏蔽的弹幕条数（总开关关闭时为 0）。
- 规则内容与弹幕原文是高基数值，不进入事件属性。
- **口径断点**：`feature_used(danmaku_copy, success | failed)` 的触发方式由"点击弹幕文字"改为"点击悬停工具条的复制图标"。复制需要先悬停约 150ms 再点图标，该变更上线前后的次数不可直接对比。

## 截图事件

截图在本机完成（画面、字幕、弹幕同一时刻采集后合成 PNG），不产生网络请求。事件不含文件名、番剧名或保存路径。

- `feature_used(screenshot, action, value)`：
  - `capture`：完成一次采集，`value` 为入口 `shortcut`（按 S）/ `button`（右上角截图按钮）。
  - `copy`：写入剪贴板成功，`value` 为 `auto`（截图后自动复制）/ `manual`（卡片或预览弹窗里点复制）/ `toggle`（切换开关后重新复制）。
  - `save`：保存成功，`value` 为 `saved`（写入用户选的位置）/ `downloaded`（Web 不支持保存对话框时交给浏览器下载）。用户取消不记录。
  - `preview`：打开预览弹窗（点卡片右上角的调整按钮或缩略图）。
  - `toggle`：在预览弹窗里切换合成开关，`value` 形如 `danmaku:false`、`subtitle:true`、`cropLetterbox:true`。
  - `close`：点卡片的关闭按钮；自动消失、被新截图替换不记录。
- `feature_used(screenshot_setting, action, value)`：播放器设置「截图」分组，`action` 为 `danmaku` / `subtitle` / `cropLetterbox` / `autoCopy`（`value` 为布尔）或 `card_duration`（`value` 为 `5` / `10` / `30` / `never`）。
- 运营错误（`reportOperationalError`，`player` 域，均为已恢复，不影响播放）：`screenshot_capture`（采集失败，错误码 `screenshot.capture_failed`）、`screenshot_compose`（合成或编码失败）、`screenshot_clipboard`（写剪贴板失败，Web 页面失焦或无权限时常见）、`screenshot_save`（保存失败，`screenshot.save_permission` 为权限被拒，例如 Windows 受控文件夹访问）。保存对话框取消不上报。

## 弹幕翻译事件

弹幕翻译在本机用 WASM 引擎完成，不产生任何翻译接口请求；唯一的网络行为是从翻译资源存储桶下载引擎与模型：首次开启时下载，或者界面语言有对应的翻译模型（目前是 English）时在用户开启之前预下载。

- `feature_used(danmaku_translation, action, value)`：`enable`（在下拉框选择某个目标语言，含首次确认通过）、`enable_cancelled`（首次下载确认时取消），这两个的 `value` 为目标语言（如 `en`）；`disable`（选择「不翻译」）、`retry`（下载失败或引擎出错后手动重试）不带 value。清除翻译模型为 `feature_used(settings, clear_translation_assets)`。
- 翻译询问（界面语言不是中文、用户还没对弹幕翻译做过选择时，弹幕加载后单独询问一次）：`prompt_shown`（询问出现）、`prompt_accept`（点了「翻译」，随后还会有一次 `enable`）、`prompt_decline`（点了「不用」），`value` 均为目标语言。提示自行消失、用户没有选择时只有 `prompt_shown`。接受率用 `prompt_accept / prompt_shown`；同一次应用运行最多问一次，所以 `prompt_shown` 可以近似看作「被问到的会话数」。
- `danmaku_translation_assets_downloaded`（关键事件）：一次资源下载的结果。
  - `result`：`success` / `failed` / `cancelled`（首次确认时取消，或下载途中关闭翻译、清除资源）。
  - `trigger`：`first_enable`（首次开启并确认）、`auto_recover`（开关已开但本机资源缺失，例如被浏览器回收）、`retry`、`preload`（预下载：界面语言有对应模型，在用户开启翻译之前后台下载）。预下载途中用户开启了翻译时沿用同一个下载，仍记为 `preload`。
  - 预下载的条件：环境支持、本机缺资源、用户没有清除过模型也没有在询问里选「不用」、不在省流量模式；Web 端还要等本次运行里打开过视频。预下载失败不提示用户、不进入失败状态，下次启动或切换语言时再试，所以 `preload` 的 `failed` 不代表用户看到了错误。
  - `error_code`：仅失败时有，取值 `assets_network` / `assets_http` / `assets_integrity` / `assets_storage`。
  - `duration_ms`、`bytes`（本次实际下载并落盘的解压后字节数；重试只补缺失文件，所以可能小于总量）。
- `danmaku_translation_completed`（关键事件）：一集弹幕全部翻译完成；之后弹幕变化（重新匹配、增删来源、解除屏蔽）产生新的待翻译文本并再次翻完时会再报一次。
  - `items`：需要翻译的弹幕条数（未屏蔽、含中文）；`unique_texts`：去重后的文本数；`translated_texts`：本次实际送入引擎的文本数（其余复用会话内已有译文）。
  - `duration_ms`：从开始调度到全部完成；`engine_start_ms`：读取资源并加载引擎、模型的耗时；`target`：目标语言。
  - 估算吞吐用 `translated_texts / duration_ms`，不要用 `items`：重复弹幕只翻一次。
- 错误（`player` 域，fingerprint 为 `PLAYER_<错误码>`）：
  - `translation.assets_download`：`assets_network` 属于用户网络环境，只记 warning 日志；`assets_http`、`assets_integrity`、`assets_storage` 按异常上报。`assets_integrity` 集中出现说明存储桶文件与 `assets/manifest.ts` 的哈希不一致，优先核对存储桶。
  - `translation.engine_init`（`engine_init` / `engine_timeout` / `engine_crashed`）、`translation.engine_run`、`translation.assets_read`（读取本机资源失败）。引擎出错后不自动重启，弹幕回退原文，用户重试才再次加载。
  - 用户取消、下载途中关闭翻译（`assets_aborted`、`engine_disposed`）是预期情况，不上报。
- 弹幕原文与译文是高基数值，不进入事件属性。

下载状态由根级观察器订阅，与当前路由无关；首次快照仅建立基线，不重报历史完成任务。整个渲染窗口关闭期间的状态变化不补报，因此这些事件不能用作跨应用会话的完整下载账本。完成／失败等状态事件、停滞及远程导入结果使用现有离线 outbox。

下载事件属性仅使用白名单枚举和数值，以保证聚合维度稳定；下载页、弹窗、目录设置和错误详情与其他页面一样参与 PostHog 自动采集与两端回放，不做屏蔽。开发环境仍遵循既有 `VITE_TELEMETRY_DEBUG` 开关，不为验收自动开启线上上报。

## 界面语言

界面支持简体中文与 English，1.1.8 起对正式构建放开（默认跟随系统语言）。更早的版本固定为简体中文，下面的属性在这些版本里恒为 `zh-CN`、切换事件不会出现。

- 公共属性 `ui_language`：上报当时界面实际使用的语言，取值 `zh-CN` / `en`（开发态可能是 `pseudo`，即伪本地化）。它是「实际语言」而不是用户的偏好：偏好为跟随系统时，这里是解析后的结果。只有 renderer 的事件带这个属性，主进程的事件没有。
- Sentry 的全局标签 `ui_language`（1.1.8 之后的版本）：取值同上，由 renderer 在每个产品事件上同步，所以启动后的错误（含未捕获的）都带这个标签，可以筛选「只在英文界面下出现的错误」。启动事件之前发生的错误、主进程的错误没有这个标签。
- `feature_used(app_language, change, value)`：用户在设置里改了语言偏好，`value` 为所选项 `system` / `zh-CN` / `en`。启动时按偏好应用语言不触发。
- 本机诊断日志的 `renderer_start` 快照里有 `uiLanguage`（实际语言）与 `languagePreference`（偏好），以及原有的 `language`（浏览器报告的语言）。排查「界面语言不对」先对这三个值。
- 按语言拆分留存或功能使用率时用 `ui_language`；评估「有多少用户主动改过语言」用 `feature_used(app_language, change)`，两者口径不同。
- **错误码不随界面语言变化**：错误的 fingerprint、tag 与产品事件的 `error_code` 只用稳定错误码；错误对象的 `message` 始终是简体中文（给日志和排障看的），界面上显示的是按错误码取的对应语言文案。所以同一个问题在中英文用户那里归到同一个 issue，不要按界面文字去搜错误。用户反馈里贴的英文提示可以到 `packages/i18n/src/locales/en/errors.ts` 反查错误码。
- 下载任务保存在本机的失败原因带着错误码（`⟦域.原因⟧中文说明` 的形式），日志里看到这种前缀是正常的，不是乱码。

## 本地诊断日志与用户反馈

### 本地日志（Electron）

- **位置**：正式版 macOS `~/Library/Logs/Marchen/`，Windows `%APPDATA%\Marchen\logs\`，Linux `~/.config/Marchen/logs/`；开发版在 `<userData>/logs/`（appData 为 `Marchen (dev)`），与正式版隔离。设置 › 关于 › 日志位置可直接打开。旧版 `<userData>/log/main.log` 会在首次启动时删除。
- **始终开启**：不受 `VITE_TELEMETRY_DEBUG` 与 Sentry 是否配置影响。main 是唯一写入者（electron-log 同步追加），renderer 经 `app.appendLogs` 批量（1 秒或 50 条）交给 main，页面隐藏时立即发送。
- **格式**：JSON Lines，每行 `{ t, lv, src, cat, msg, op?, data?, repeated?, truncated? }`。`t` 为产生时刻（renderer 自带），`op` 为 operation_id / attempt_id，可与 Sentry、PostHog 的同一次操作对应。electron-updater 等第三方纯文本被包装为 `cat: "updater"`。公共构建属性只出现在 `app_start`（main）与 `renderer_start`（renderer）快照中。
- **记录范围**：未捕获异常与未处理拒绝、渲染进程 / 子进程退出、窗口无响应、页面加载失败、显式上报错误、组合 telemetry client 收到的全部产品事件与面包屑；不记逐秒进度、弹幕与字幕正文。
- **体积**：`marchen.log` 5 MB 轮转，保留 `.1`、`.2` 两份历史，总量约 15 MB；同一 `级别+消息+错误码` 10 秒内超过 5 条只计数（补写 `repeated`）；单行超过 8 KB 截断 `data`；info 每分钟 120 条，超出补写 `info_rate_limited`。退出前同步写出待补汇总。
- **重置应用**：清空日志并写入 `app_reset`。
- **自身失败**：只打印到终端，不经遥测上报，避免递归。

Web 端不持久化日志，只在内存保留最近 2000 条，刷新即清空，用于反馈附带与「复制诊断信息」。

### 用户反馈

- **入口**：设置 › 关于「反馈问题…」、macOS 应用菜单「反馈问题…」、播放失败页「反馈此问题」（预填失败说明并携带最近一次导入的 operation_id）。
- **发送**：Electron 由 main 读取三份日志、gzip 为 `marchen-logs.jsonl.gz`，调用 `@sentry/electron/main` 的 `captureFeedback` 附件发送；Web 附带内存记录 `marchen-logs.jsonl`。tags：`feedback_source`、`attach_logs`、`operation_id`。联系方式为邮箱时写入 `email`，否则写入 `name`。成功后 PostHog 记录 `feature_used(feedback, sent, attachLogs)`。
- **查找**：Sentry → User Feedback，按反馈编号（事件 ID 前 8 位）或 `feedback_source` 筛选，附件在反馈详情中下载后 `gunzip` 查看。
- **不可用时**：Sentry 未初始化（开发态默认、未配置 DSN）时弹窗直接提示，并提供打开日志目录 / 复制诊断信息与复制邮箱。本地调试发送需 `VITE_TELEMETRY_DEBUG=true`。
- **已验证**：Electron 发送的 feedback 附件显示在 User Feedback 详情中并可下载。
- **垃圾识别**：Sentry 默认会把疑似无意义的反馈（如测试文本）自动归入 Spam，排查时注意查看 Spam 分栏，或在项目 User Feedback 设置中关闭。
- **待核实**：Web 端发送、附件额度与服务端 Data Scrubber 对附件内容的影响。

### API 主备线路与请求口径

- 两条线路：Cloudflare（`VITE_API_CLOUDFLARE_URL`，默认示例 `.cc`）直连 Worker；EdgeOne（`VITE_API_EDGEONE_URL`，默认示例 `.com`）在上海接入，经日本中转服务器（`RELAY_URL=https://dandan-jp.suemor.com`）在 CF 东京执行同一个 Worker。设置模式为 `auto/cloudflare/edgeone`，用户选择复用 `feature_used`（`feature=api_route, action=change, value=<mode>`）；读取或恢复设置不计为用户点击。
- **首选线路**：自动模式按"未过期的学习记录（`learned`）→ 系统时区属于中国大陆则 EdgeOne（`timezone`）→ Cloudflare（`default`）"确定；手动模式为 `manual`。大陆时区为 `Asia/Shanghai` 等含历史别名，港澳台不算。学习记录存于 localStorage（`marchen:api-route-preference`），有效期 7 天；只有同一轮里两条线路都参与过、且一条给出 HTTP 200（含业务失败）时才写入胜出线路，首选线路单独成功时续期（1 小时最多一次）。没有定时回切主线路的冷却。重置应用会清除学习记录。
- **对冲**：自动模式下，可重放请求（GET 与匹配 POST）首发首选线路；超过对冲延迟（获取弹幕 2.5 秒，其他 1.5 秒）仍未拿到完整响应，就并行请求另一条线路，先给出结果者胜，另一条被取消。计时覆盖整条链路，含 Worker 回源弹弹play。首选线路在对冲前以网络错误、超时、408 或 5xx 失败时立即降级（`failover`）。每条线路每轮最多一次；其他写请求与手动模式只请求一条线路。
- **单次超时**只按接口区分：获取弹幕 25 秒、匹配 15 秒、其他 10 秒，与首发、对冲、降级无关。
- `api_route_changed` 记录首选线路实际变化，原因为 `manual`（用户切换模式）、`hedge`（首选线路只是慢，被另一条超过）、`failover`（首选线路真实失败后另一条成功）。启动时从学习记录或时区确定线路不发事件。历史取值 `primary_recovered` / `cooldown_expired` 只出现在本口径之前的版本。
- `api_request_completed` 每一轮请求只发送一次，包含 `request_id`、可取得的加载 `operation_id`、接口类别、模式、首选与最终线路、`first_route_source`、最终结果、总耗时、尝试次数、`hedged` 与 `recovered`。`attempts` 按发起顺序保存 `attempt_id`、线路、`trigger`（`initial` / `hedge` / `failover`）、`started_at_ms`（相对本轮开始）、结果、耗时、HTTP 状态和稳定错误码；顶层 `http_status` / `error_code` 取决定本轮结果的尝试。两类事件在关键事件 outbox 中。
- 尝试结果 `superseded` 表示另一条线路先给出结果、本次被取消，不计入线路故障；用户取消整条链路时所有尝试为 `cancelled`，本轮结果为 `cancelled`。超时以 `attempts[].error_code=timeout` 观察，按 `endpoint`、`mode` 与 `first_route` 分组；对冲比例用 `hedged` 观察，用于调整对冲延迟。
- HTTP 200 的业务失败与除 408 外的 4xx（含签名相关的 401）直接结束本轮，不切换线路；业务失败标记 `business_error`，无匹配或零弹幕是有效业务返回。浏览器不暴露状态的网络错误仅记 `network_error`，不猜测 CORS、DNS 或 TLS 原因。
- `recovered=true` 只在首选线路真实失败、另一条随后成功时出现，此时只记录恢复警告与 breadcrumb，不创建 Sentry 异常；仅被对冲超过不算恢复。最终传输失败在请求层显式上报一次（fingerprint 用决定结果的错误码），并保留既有加载流程的可恢复错误 UI。最终失败的同一错误不会再被 TanStack Query 自动重试。用户主动重试属于新一轮请求。
- 口径变化：对冲上线后 `attempts` 可能并行，`attempt_count=2` 不再等同于"降级"，需结合 `hedged` 与 `attempts[].trigger`；新旧客户端并存期间按客户端版本或 `hedged` 字段是否存在区分。
- 产品聚合字段采用固定枚举；完整请求 URL 与错误明细仍可在异常 context 中查看，遵循现有不脱敏策略。遥测或本地存储故障不得影响请求与切换。

### API 请求签名与代理日志

- 影视库图片元数据复用双线路事件，接口类别为 `tmdb`。图片 CDN 资源与元数据请求分开，不记录每张图片的加载事件。
- 客户端签名失败不新增遥测事件。代理处于 `enforce` 时，签名问题表现为 `api_request_completed.attempts[].http_status=401`、`error_code=http_error`，不触发线路切换；`signature_expired` 已在单次尝试内纠偏重试一次，仍失败才会出现 401。
- 签名统计以 dandan-proxy 的 Cloudflare Workers Logs 为准（EdgeOne 只转发，日志仅供抽查）。每个请求一条 `event=proxy_request`，按 `sign`（`valid/missing/invalid/expired/unknown_kid`）、`origin_class`（`web/dev/desktop/none/other`）、`kid`、`client_version`（UA 中的 `MarchenPlayer/x.y.z`）、`line`（`cloudflare/edgeone`）分组。实时查看用 dandan-proxy 目录下 `pnpm exec wrangler tail`。
- 切换 `SIGN_POLICY_WEB=enforce` 前，Web 请求 `sign=valid` 应接近 100%，`expired` 的 `skew_s` 可解释为用户时钟偏差；`invalid` 集中出现时优先核对两端签名规范与测试向量是否一致。桌面端看 `client_version` 分布，旧版本（不签名）流量足够低后再切 `SIGN_POLICY_DESKTOP`。

### 本地文件导入与在线匹配口径

在等待选择时使用本地弹幕开播，`danmaku_match_completed.result` 为 `none`，不记为 `manual` 或 `automatic`；`load_mode` 保留 `complete`，不填写 `skip_from_step` 与 `match_origin`。`comment_count` 和 `playback_ready.has_danmaku` 仍反映实际本地弹幕。播放中追加来源不产生新的在线匹配成功事件。

本地导入的非预期读取/保存失败经 `player.local_danmaku_import` 边界上报，稳定错误码为 `PLAYER_LOCAL_DANMAKU_READ_FAILED` / `PLAYER_LOCAL_DANMAKU_SAVE_FAILED`，原始错误保留在 cause。格式拒绝、零有效条目、重复来源、取消与过期会话不作为异常上报。

## 官网与试玩

官网复用播放器的 PostHog 项目，独立初始化 SDK，不加载 Sentry。筛选 `environment=production`。官网是 `app_target=site`，`entry_source=direct` 表示顶层官网，站外来源看 referrer 和 UTM。播放器的 `app_target` 保持 web / electron，渲染端事件增加以下来源，`platform` 仍表示系统平台。

- `direct` 为默认入口，`site` 为带 `?entry_source=site` 的独立网页版链接，`site_embed` 为内嵌示例。来源参数只用于归因，不用于授权。复制带参数的链接或刷新页面会保留该来源。
- 官网按 `$pageview` 统计 PV，按 `site_view` 分析业务漏斗，不能相加。自动采集点击也不要与业务点击相加。官网按首页推荐策略标记 `site_device`，手机和平板为 `mobile`，其余为 `desktop`，与 SDK 的 `$os` 可交叉核对。旧数据缺少此字段，勿默认归为桌面。自动事件和业务事件都带 `ui_language`、`version` 和来源信息。官网开启自动异常捕获、Web Vitals、Session Replay，回放采样由项目配置决定。仅为性能排除上下两条高频弹幕运动层。
- 官网分包异步加载 SDK，初始化期间暂存最多 100 个动作，不等待统计再导航。加载被拦截、初始化前离开或断网可能漏报。官网不持久化业务队列。播放器关键事件仍使用原有队列，在入队时固定来源，同一实例串行发送。

| 事件 | 统计口径 |
| --- | --- |
| site_view | 每次页面初始化一次，带 referrer_host，系统和 UTM 由 SDK 采集 |
| site_section_viewed | hero、demo、library、formats、web、community 各区块首次可见面积达到 25% |
| site_download_resolved | 仅桌面端安装包探测完成，os、download_version、version_source、channel、reason、duration_ms。耗时包括版本请求和镜像探测，版本源为 build 表示回退 |
| site_download_clicked | 仅桌面端下载主按钮点击当时的版本、系统和渠道 r2 / github / release_page，demo_opened 表示本页打开过试玩。不是下载成功或安装完成 |
| site_web_player_clicked | 独立网页版入口 hero / web / demo / footer。hero 在移动端为主按钮，桌面端为次按钮 |
| site_demo_opened | 点击试玩，每次新建 demo_id，attempt 从 1 开始 |
| site_demo_retried | 复用 demo_id，记录递增后的 attempt |
| site_demo_ready | 当前尝试首次收到 ready，duration_ms 为握手耗时，不表示出画 |
| site_demo_failed | 当前尝试 15 秒超时 timeout 或收到 unavailable，含耗时。用户提前退出不计失败 |
| site_demo_closed | 弹窗主动退出一次，reason 为 button / escape / backdrop / player。duration_ms 含等待、重试和暂停，关页不保证有此事件 |
| site_feature_switched | 实际切换到 library / media_sources / downloads，重复点击当前项不记 |
| site_github_clicked | position 区分位置，target 为 repository / release / issues，hero + release 包含移动端「下载桌面版」与桌面端「其他下载」，都只打开发布页 |
| site_community_clicked | 打开 QQ 群二维码，不代表入群 |
| site_language_changed | 点击切换语言，带 from 和 to |

**关联分析**。官网和播放器分别保留原有身份，不能假设 distinct_id 相同。用 SQL 按非空 `demo_id` 关联一次试玩，按 `demo_id + attempt` 关联单次握手和播放器事件。先按尝试聚合再连接，避免多条进度事件放大点击量。播放器用 `sample_requested`、`playback_started`、`sample_progress`（1m / 5m / 10m / end）和 `sample_load_failed` 等区分请求、首帧、观看和失败。下载和网页版点击只携带本页最近一次打开的 demo_id，刷新和切换语言后重置。比较试玩后点击与未试玩点击只能描述相关性。

## 桌面端渲染进程无响应（ANR）

- Sentry 启用后，可见主窗口每秒通过本机 IPC 发一次心跳。主进程在首次心跳后开始计时，连续 5 秒没有心跳时捕获一次 `ApplicationNotResponding`（`event.process:renderer`）。正常心跳不写日志、不发网络请求。隐藏、最小化、锁屏、休眠、主文档重载和进程退出会停止计时。恢复可见后等下一次心跳重新计时。Web 端不启用。
- `renderer_anr` 上下文保存 `incident_id`、PID、心跳间隔、采样期间 Electron 报告的 CPU 百分比和工作集（KB）。播放中还会带上最近一次心跳的操作 ID、播放会话 ID、播放状态、内核、解码后端、播放位置和最近一次 Seek 目标（秒）。最后一秒内的操作可能来不及送达。
- 主进程只在超时后调用 Electron 原生抓栈，最多 5 次。首份有效栈作为异常栈，原始样本在 `extra.renderer_stacks`。若 `anr_stack:false`，检查主文档的 Document-Policy 和进程状态。原生抓栈可能无结果，单次等待上限 150 ms，超时即停止采样，仍发送事件。
- 恢复时按 `incident_id` 查 Sentry Logs 的 `renderer_anr_recovered`。本机日志也记录 `renderer_anr` 和 `renderer_anr_recovered`。间隔是最后一次心跳到恢复的时长，不能当作精确卡死时长。窗口中途关闭或隐藏可能没有恢复日志。Electron 自带的 `window_unresponsive` 独立记录，时间和次数可能不同。
- 仅检测渲染页面心跳中断。视频缓冲但界面仍响应、主进程自身阻塞、首个心跳前的启动卡死不在检测范围。进程调度延迟可能导致误报，需结合栈和资源使用确认。

## 主进程卡死及最近播放操作

- 桌面 Sentry 初始化时加载 `@sentry/electron/native` 的 `eventLoopBlockIntegration`。主进程阻塞阈值 5 秒，SDK 每 2.5 秒轮询，实际触发时间受采样时刻影响。独立 Worker 从原生模块获取线程调用栈并直接发送 `EventLoopBlocked`（`event.process:browser`、`runtime:main`），每个运行实例每个自然小时最多一次。锁屏和系统休眠期间 SDK 暂停检测。主进程定时器严重迟到时会先等待 250 ms，让排队的渲染心跳有机会到达，减少同一次阻塞引起的重复报告。
- Sentry 上下文 `player_actions.recent` 按时间从早到晚列出最近 10 步，包含 UTC 时间、动作及可选值。记录导入来源、切集、播放、暂停、Seek 目标秒数、倍速、字幕切换及控制栏拖动开始/结束。拖动过程中不逐帧发送。操作通过本机 IPC 即时更新主进程 Sentry 上下文，随异常上报，不单独生成网络事件。主进程报告来自 SDK 最近一次快照，可能缺少阻塞前最后几步。页面重载、渲染进程退出或窗口销毁后清空，切集保留。
- `@sentry/node-native-stacktrace` 由仓库 postinstall 的 `electron-builder install-app-deps` 按 Electron ABI 编译。安装包应包含 `build/Release/stack-trace.node` 和 `@sentry/node-native` 下的 watchdog 脚本，不需要 `lib` 下其他 Node ABI 的预编译文件。如果本地跳过了安装脚本，先运行 `pnpm exec electron-builder install-app-deps`。原生模块加载失败时保留其他 Sentry 能力。未实现强退后的下次启动补报。
