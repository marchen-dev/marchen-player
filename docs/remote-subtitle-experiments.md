# 远程 MKV 文本字幕实验

桌面端对 WebDAV 和直链的 MKV、MK3D、WebM 探测内封文本轨。首次按界面语言自动选轨，同为中文时优先简体。之后优先恢复手动选择或关闭状态。Jellyfin 和 Emby 仍由服务端提取。远程不扫描无索引文件、不加载附件字体和 PGS。

## 按时间窗口读取

在仓库根目录使用 Node 24，默认样片由本机 FFmpeg 生成。第二条命令允许改用自己的本地 MKV，文件通过本机回环 HTTP 服务读取，不上传。

```sh
node scripts/player-engine/tests/subtitle-range-window.mjs
RANGE_LATENCY_MS=100 SUBTITLE_TIME=300 node scripts/player-engine/tests/subtitle-range-window.mjs /path/to/sample.mkv
```

结果在 `.tmp/subtitle-range-window/report.json`。默认样片为 120 秒无音频视频，60 条 ASS 事件，每个 Range GET 等待 50 ms 后开始发送。下表为一次实测，累计时间包含打开文件的 HEAD，计数只含 Range GET，字节为响应体大小。没有模拟真实网络吞吐、鉴权、限流或同时播放视频。

| 阶段                   | 已读字幕数 | GET |    字节 | 毫秒 |
| ---------------------- | ---------: | --: | ------: | ---: |
| 目录与索引             |          0 |   2 |   67792 |  157 |
| 60～65 秒              |          3 |   8 |   70900 |  390 |
| 补至 90 秒             |         15 |  32 |   83332 | 1075 |
| 回跳补读 50～60 秒     |         20 |  42 |   88512 | 1406 |
| 再读 60～65 秒         |         20 |  42 |   88512 | 1406 |
| 独立对照，原有整轨读取 |         60 | 122 | 1173712 | 1095 |

窗口读取用 64 KiB 元数据预读、1 KiB 文本预读和两路并发。整轨对照沿用本地默认配置。收益主要在首批等待和减少无用预读，看完全片仍可能发起大量请求。实验每组限制 512 次逻辑读取和 32 MiB，超过即中止。窗口路径无索引时停止，不回退到全片扫描。缺少 CueDuration 时只能回溯 10 秒，可能遗漏更早开始的长事件。

## libass 更新方式

需要本机 Chrome。三种模式分别输出到 `.tmp/subtitle-rebuild`，不覆盖原来的增删事件实验。出现画面差异或可见字幕整帧消失时返回非零。

```sh
node scripts/player-engine/tests/subtitle-incremental-gate.mjs --append
node scripts/player-engine/tests/subtitle-incremental-gate.mjs --replace
node scripts/player-engine/tests/subtitle-incremental-gate.mjs --rebuild
```

- 只追加事件通过本次采样，连续更新期间 178 帧未观察到整帧空白。
- 直接替换轨道在跳转、空白段出现旧画面残留。
- 释放再重建在一次实验的 199 帧中出现 19 帧空白。

追加组从完整轨道读取已解析的事件对象。下方集成实验另行验证真实封装与字号变化。复杂特效、长时间内存占用和真实网盘播放仍待验证。

## 桌面字幕目录到 libass 的集成验证

先运行上面的默认样片生成命令。另开终端运行 `pnpm dev:web`，默认使用 1106 端口，可用 TEST_PORT 指定其他本地 Vite 端口。

```sh
node scripts/player-engine/tests/remote-text-playback.mjs
TEST_RANGE_FAILURE=1 node scripts/player-engine/tests/remote-text-playback.mjs
ffmpeg -v error -y -i .tmp/subtitle-range-window/fixture.mkv -map 0 -c copy -c:s srt .tmp/subtitle-range-window/utf8.mkv
node scripts/player-engine/tests/remote-text-playback.mjs .tmp/subtitle-range-window/utf8.mkv
```

Chrome 使用模拟 IPC 和 Range 响应，调用桌面字幕目录、实际 Matroska 解析器及 libass Worker。用同一文件的本地整轨渲染作对照，逐次比较 60.5 秒、61.5 秒空白段、回跳 2.5 秒、再跳 60.5 秒和 150% 字号时的画布。ASS 与 UTF-8 样片在 WebDAV 和直链两种来源下通过，关闭后画布为空且模拟租约全部释放。此检查不覆盖真实服务鉴权、Electron 协议、视频解码和弱网竞争。

目录与索引读取有独立的 8 MiB、160 次读取上限。选轨后整个会话限制 32 MiB、12000 次逻辑读取和 10000 条事件。仅缓存本次选轨已追加的事件，关闭或切换字幕时释放。没有可用索引时可改用外挂字幕。

## 读取失败时

单个 Range 读取失败后依次等待 1、3、8 秒再试，仍受目录和索引总超时、读取量和次数限制。取消、换轨、关闭会中断等待。预读失败不会清空已经送入 libass 的字幕，跳转或推进到下一窗口后继续读取。已过期的地址或持续拒绝访问的服务无法靠重试恢复。使用 TEST_RANGE_FAILURE=1 可模拟一次字幕块 403，验证相同范围重新请求成功且画面与整轨一致。
