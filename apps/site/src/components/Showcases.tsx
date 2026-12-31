import { m, useInView, useReducedMotion, useScroll, useTransform } from 'framer-motion'
import { useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { PLAYER_URL } from '../lib/release'
import { track, trackWeb } from '../telemetry'
import { ImagePreview } from './ImagePreview'

function Library() {
  const {
    messages: { site },
  } = useI18n()
  const [active, setActive] = useState(0)
  const sections = [
    ['library', site.library, site.libraryText, 'episodes-1.2.webp', 'icon-[mingcute--film-line]'],
    [
      'media_sources',
      site.sources,
      site.sourcesText,
      'media-sources-1.2.webp',
      'icon-[mingcute--server-line]',
    ],
    [
      'downloads',
      site.downloads,
      site.downloadsText,
      'downloads-1.2.webp',
      'icon-[mingcute--download-2-line]',
    ],
  ] as const
  return (
    <section className="panel library" data-section="library">
      <div>
        <h2>{site.libraryTitle}</h2>
        {sections.map(([feature, title, description, , icon], i) => (
          <div key={title}>
            <button
              onClick={() => {
                if (active === i) return
                setActive(i)
                track('site_feature_switched', {
                  feature,
                })
              }}
              aria-expanded={active === i}
            >
              <i className={icon} />
              {title}
            </button>
            <p hidden={active !== i}>{description}</p>
          </div>
        ))}
      </div>
      <ImagePreview className="slides" title={sections[active][1]}>
        {sections.map(([, title, , src], i) => (
          <img
            key={src}
            src={`/screens/${src}`}
            alt={title}
            loading="lazy"
            aria-hidden={active !== i}
          />
        ))}
      </ImagePreview>
    </section>
  )
}

function Formats() {
  const {
    messages: { site },
  } = useI18n()
  const ref = useRef<HTMLElement>(null)
  const reduced = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const near = useTransform(scrollYProgress, [0, 1], [32, -30])
  const far = useTransform(scrollYProgress, [0, 1], [14, -14])
  return (
    <section ref={ref} className="panel formats" data-section="formats">
      <h2>{site.formats}</h2>
      <p>{site.formatsText}</p>
      <div className="tracks">
        {[
          [site.video, 'icon-[mingcute--movie-line]', 'MKV · MP4 · WebM', 'HEVC · H.264'],
          [site.audio, 'icon-[mingcute--music-2-line]', 'AC-3 · E-AC-3', 'DTS · Dolby TrueHD'],
          [site.subtitles, 'icon-[mingcute--subtitle-line]', 'ASS · SSA · SRT', 'VTT · PGS'],
        ].map(([title, icon, a, b], i) => (
          <m.div key={title} style={{ y: reduced ? 0 : i === 1 ? near : far }}>
            <strong>
              <i className={icon} />
              {title}
            </strong>
            <span>{a}</span>
            <span>{b}</span>
          </m.div>
        ))}
      </div>
    </section>
  )
}

function Web() {
  const {
    language,
    messages: { site },
  } = useI18n()
  const ref = useRef<HTMLDivElement>(null)
  const visible = useInView(ref, { once: true, amount: 0.45 })
  const [round, setRound] = useState(0)
  const [finished, setFinished] = useState(false)
  const reduced = useReducedMotion()
  return (
    <section className="panel web" data-section="web">
      <div ref={ref} className="web-preview">
        <div
          className={visible ? 'sequence playing' : 'sequence'}
          key={round}
          onAnimationEnd={(event) => {
            if (event.target instanceof HTMLButtonElement) setFinished(true)
          }}
        >
          <img src={language === 'en' ? '/screens/web-en.png' : '/screens/web.png'} alt="" />
          <div className="file">
            <i className="icon-[mingcute--video-line]" />
            MKV
          </div>
          <span>{site.matching}</span>
          <ImagePreview
            className="web-result"
            title={site.playback}
            disabled={!finished && !(visible && reduced)}
          >
            <img src="/screens/web-playback-1.3.webp" loading="lazy" alt="" />
          </ImagePreview>
        </div>
      </div>
      <div>
        <h2>{site.webTitle}</h2>
        <p>{site.webText}</p>
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={PLAYER_URL}
          onClick={() => trackWeb('web')}
          className="out"
        >
          {site.webLink}
        </a>
        <button
          className="web-replay"
          onClick={() => {
            setFinished(false)
            setRound((n) => n + 1)
          }}
          aria-label={site.replay}
          title={site.replay}
        >
          <i className="icon-[mingcute--refresh-1-line]" />
        </button>
      </div>
    </section>
  )
}
export function Showcases() {
  return (
    <>
      <Library />
      <Formats />
      <Web />
    </>
  )
}
