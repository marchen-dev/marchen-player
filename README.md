<p align="center">
  <img src="resources/icon.png" alt="Marchen 应用图标" width="128" height="128" />
</p>

<h1 align="center">Marchen</h1>

<p align="center">
  简体中文 | <a href="README.en.md">English</a>
</p>

<p align="center">
  动漫弹幕播放器，打开视频即自动匹配弹幕。<br />
  支持本地视频、视频直链与 Jellyfin / Emby / WebDAV，提供桌面客户端和网页版。
</p>

<p align="center">
  <a href="https://marchen.suemor.com">官网</a> | <a href="https://marchen-play.suemor.com">在线体验</a> | <a href="https://github.com/marchen-dev/marchen-player/releases/latest">下载客户端</a>
</p>

<p align="center">
  <img src="https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/docs/images/hero-1.2.jpg" alt="Marchen 影视库与弹幕播放" width="900" />
</p>

## ✨ 特征

### 弹幕

- 自动识别番剧和集数，匹配并加载弹幕
- 可导入本地弹幕或第三方链接，繁体弹幕可转简体
- 支持把中文弹幕翻译成英文，本地翻译，离线可用
- 自研弹幕引擎，高密度弹幕下依然流畅

### 播放

- 支持本地视频和 HTTP/HTTPS 直链，MP4、MKV 等常见格式
- 双播放内核，原生播放失败时自动切换到 WebCodecs + WebAssembly 兼容内核
- 支持 HEVC 多线程软解和 AC-3、E-AC-3、DTS、Dolby TrueHD 音轨
- 支持内嵌字幕和外挂 ASS / SSA / SRT / VTT

### 媒体源

- 直接播放 Jellyfin、Emby 和 WebDAV 上的视频，无需转码
- 自动连播、加载字幕、记住观看进度

### 影视库与下载

- 影视库记录播放进度，随时继续观看
- 支持磁力、BT 和 HTTP 下载，下完直接播放

### 其他

- 界面支持简体中文与 English，默认跟随系统语言
- 深色模式、应用内更新与反馈

## 👀 截图

![弹幕播放](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/apps/site/public/screens/playback-1.2.webp)

![播放设置](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/docs/images/playback-settings-preview-20261011.png)

![深色影视库](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/docs/images/library-dark-1.2.webp)

![按剧照选集](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/docs/images/episodes-light-1.2.webp)

![添加媒体源](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/apps/site/public/screens/media-sources-1.2.webp)

## 📦 下载

在 [Releases](https://github.com/marchen-dev/marchen-player/releases/latest) 中按系统选择安装包：

| 系统 | 安装包 |
| --- | --- |
| macOS 13+（Apple Silicon） | `.dmg` |
| Windows x64 | `setup.exe` |
| Linux x64 | `amd64.deb`（Ubuntu / Debian）或 `x86_64.AppImage` |
| Linux arm64 | `arm64.deb` 或 `arm64.AppImage` |

### macOS 提示「已损坏，无法打开」

把应用拖进「应用程序」后，在终端执行：

```bash
xattr -dr com.apple.quarantine /Applications/Marchen.app
```

## 💬 交流群

使用问题、Bug 反馈和功能建议，欢迎加入 QQ 群：**1138332909**

<img src="docs/images/qq-group.jpg" alt="Marchen 交流反馈群二维码" width="280" />

## 🔧 开发

```bash
corepack enable

git clone https://github.com/marchen-dev/marchen-player.git

cd marchen-player

pnpm install

cp .env.example .env

pnpm dev          # 客户端开发

pnpm dev:web      # Web 开发，端口 1106
```

## 📎 技术栈

- Electron
- React
- TypeScript
- Tailwind CSS
- Jotai
- shadcn/ui
- TanStack Query
- Framer motion
- HTML5 Video / WebCodecs
- RxJS

## ❤️ 致谢 & 许可

- [弹弹play](https://www.dandanplay.com)
- [MediaBunny](https://mediabunny.dev/)

![AGPLv3 License](https://img.shields.io/badge/License-AGPLv3-blue.svg)

## ⭐ Star 趋势

<a href="https://www.star-history.com/#marchen-dev/marchen-player&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=marchen-dev/marchen-player&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=marchen-dev/marchen-player&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=marchen-dev/marchen-player&type=Date" />
  </picture>
</a>
