<p align="center">
  <img src="resources/icon.png" alt="Marchen app icon" width="128" height="128" />
</p>

<h1 align="center">Marchen</h1>

<p align="center">
  <a href="README.md">简体中文</a> | English
</p>

<p align="center">
  An anime danmaku (bullet comment) player that matches danmaku automatically.<br />
  Plays local files, direct links and Jellyfin / Emby / WebDAV, on desktop or in your browser.
</p>

<p align="center">
  <a href="https://marchen.suemor.com/en/">Website</a> | <a href="https://marchen-play.suemor.com">Try it online</a> | <a href="https://github.com/marchen-dev/marchen-player/releases/latest">Download</a>
</p>

<p align="center">
  <img src="https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/docs/images/hero-1.2.jpg" alt="Marchen library and danmaku playback" width="900" />
</p>

## ✨ Features

### Danmaku

- Identifies the anime and episode automatically and loads matching danmaku
- Import local danmaku files or third-party links; convert Traditional Chinese to Simplified
- Translates Chinese danmaku into English on your device, and works offline
- In-house danmaku engine that stays smooth under dense danmaku

### Playback

- Plays local videos and HTTP/HTTPS direct links in common formats such as MP4 and MKV
- Dual playback engines with automatic fallback from native playback to WebCodecs + WebAssembly
- Supports multithreaded HEVC software decoding and AC-3, E-AC-3, DTS, and Dolby TrueHD audio tracks
- Embedded subtitles and external ASS / SSA / SRT / VTT

### Media Sources

- Play original files directly from Jellyfin, Emby, or WebDAV without server-side transcoding
- Autoplay next episode, load subtitles and remember watch progress

### Library & Downloads

- The library remembers your progress so you can pick up where you left off
- Download via magnet, BT or HTTP and play as soon as it finishes

### Others

- Interface in English and Simplified Chinese, following your system language by default
- Dark mode, in-app updates and feedback

## 👀 Screenshots

![Danmaku playback](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/apps/site/public/screens/playback-1.2.webp)

![Playback settings](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/docs/images/playback-settings-preview-20261011.png)

![Library in dark mode](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/docs/images/library-dark-1.2.webp)

![Episode selection with thumbnails](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/docs/images/episodes-light-1.2.webp)

![Adding a media source](https://fastly.jsdelivr.net/gh/marchen-dev/marchen-player@main/apps/site/public/screens/media-sources-1.2.webp)

## 📦 Download

Pick the installer for your system from [Releases](https://github.com/marchen-dev/marchen-player/releases/latest):

| System | Installer |
| --- | --- |
| macOS 13+ (Apple Silicon) | `.dmg` |
| Windows x64 | `setup.exe` |
| Linux x64 | `amd64.deb` (Ubuntu / Debian) or `x86_64.AppImage` |
| Linux arm64 | `arm64.deb` or `arm64.AppImage` |

### macOS: "Marchen is damaged and can't be opened"

After moving the app to Applications, run in Terminal:

```bash
xattr -dr com.apple.quarantine /Applications/Marchen.app
```

## 💬 Community

Questions, bug reports and feature requests are welcome in our QQ group: **1138332909**

<img src="docs/images/qq-group.jpg" alt="Marchen QQ group QR code" width="280" />

## 🔧 Development

```bash
corepack enable

git clone https://github.com/marchen-dev/marchen-player.git

cd marchen-player

pnpm install

cp .env.example .env

pnpm dev          # Desktop app development

pnpm dev:web      # Web development, port 1106
```

## 📎 Tech Stack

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

## ❤️ Acknowledgements & License

- [dandanplay](https://www.dandanplay.com)
- [MediaBunny](https://mediabunny.dev/)

![AGPLv3 License](https://img.shields.io/badge/License-AGPLv3-blue.svg)

## ⭐ Star History

<a href="https://www.star-history.com/#marchen-dev/marchen-player&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=marchen-dev/marchen-player&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=marchen-dev/marchen-player&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=marchen-dev/marchen-player&type=Date" />
  </picture>
</a>
