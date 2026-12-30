import type { DesktopOS, DownloadLink } from '../lib/release'
import { useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { useEffect, useState } from 'react'
import { format, useI18n } from '../i18n'
import {
  BUILD_VERSION,
  detectOS,
  fetchLatestVersion,
  githubDownload,
  LATEST_RELEASE_URL,
  OS_NAMES,
  PLAYER_URL,
  resolveDownload,
} from '../lib/release'
import { track, trackDownload, trackWeb } from '../telemetry'
import { ImagePreview } from './ImagePreview'

const OS_ICONS: Record<DesktopOS, string> = {
  mac: 'icon-[mingcute--apple-fill]',
  windows: 'icon-[mingcute--windows-fill]',
  linux: 'icon-[mingcute--linux-fill]',
}

export function Hero() {
  const { messages } = useI18n()
  // 预渲染时提供通用入口，识别到桌面系统后再给出对应安装包。
  const [version, setVersion] = useState(BUILD_VERSION)
  const [download, setDownload] = useState<(DownloadLink & { os: DesktopOS }) | null>(null)
  useEffect(() => {
    // 预渲染输出与首次水合必须一致，系统只能在挂载后再读；下一帧更新避免水合期间同步改状态
    const platform = detectOS()
    const controller = new AbortController()
    const { signal } = controller
    const frame = requestAnimationFrame(() => {
      if (platform !== 'mobile') {
        setDownload({ os: platform, ...githubDownload(platform, BUILD_VERSION) })
      }
      const started = performance.now()
      void fetchLatestVersion(signal).then(async (latest) => {
        if (signal.aborted) return
        const version = latest ?? BUILD_VERSION
        if (platform === 'mobile') {
          setVersion(version)
          return
        }
        const { href, channel, reason } = await resolveDownload(platform, version, signal)
        if (signal.aborted) return
        setVersion(version)
        setDownload({ os: platform, href, channel })
        track('site_download_resolved', {
          os: platform,
          download_version: version,
          channel,
          reason,
          version_source: latest ? 'mirror' : 'build',
          duration_ms: Math.round(performance.now() - started),
        })
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      controller.abort()
    }
  }, [])

  const x = useSpring(0, { stiffness: 120, damping: 22 })
  const y = useSpring(0, { stiffness: 120, damping: 22 })
  const nearX = useTransform(x, (v) => v * 2.4)
  const nearY = useTransform(y, (v) => v * 2.4)
  const reduced = useReducedMotion()
  const text = messages.site
  const releaseLink = (
    <a
      className={download ? undefined : 'out'}
      target="_blank"
      rel="noopener noreferrer"
      href={LATEST_RELEASE_URL}
      onClick={() => track('site_github_clicked', { position: 'hero', target: 'release' })}
    >
      {download ? text.more : messages.hero.desktopDownload}
    </a>
  )
  return (
    <section className="hero" data-section="hero" id="download">
      <div className="intro">
        <img src="/screens/app.png" width="74" height="74" alt="" />
        <h1>Marchen</h1>
        <p>{text.slogan}</p>
        <p>{text.intro}</p>
        <div className="actions">
          {download && (
            <a
              className="download"
              href={download.href}
              onClick={() =>
                trackDownload({
                  os: download.os,
                  download_version: version,
                  channel: download.channel,
                })
              }
            >
              <i className={OS_ICONS[download.os]} />
              {format(messages.hero.downloadFor, { os: OS_NAMES[download.os] })}
            </a>
          )}
          <a
            className={download ? 'out' : 'download'}
            target="_blank"
            rel="noopener noreferrer"
            href={PLAYER_URL}
            onClick={() => trackWeb('hero')}
          >
            {text.webLink}
            {!download && <span aria-hidden="true">↗</span>}
          </a>
          {!download && releaseLink}
        </div>
        <small>
          v{version} · macOS / Windows / Linux
          {download && <> · {releaseLink}</>}
        </small>
      </div>
      <div
        className="windows"
        onPointerMove={(e) => {
          if (reduced || e.pointerType !== 'mouse') return
          const box = e.currentTarget.getBoundingClientRect()
          x.set(((e.clientX - box.left) / box.width) * 8 - 4)
          y.set(((e.clientY - box.top) / box.height) * 8 - 4)
        }}
        onPointerLeave={() => {
          x.set(0)
          y.set(0)
        }}
      >
        <ImagePreview title={text.library} style={{ x, y }}>
          <img src="/screens/library-1.2.webp" alt="" />
        </ImagePreview>
        <ImagePreview title={text.playback} style={{ x: nearX, y: nearY }}>
          <img src="/screens/playback-1.2.webp" alt="" fetchPriority="high" />
        </ImagePreview>
      </div>
    </section>
  )
}
