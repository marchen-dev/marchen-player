import { m, useInView, useReducedMotion, useScroll, useTransform } from 'framer-motion'
import { useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { PLAYER_URL } from '../lib/release'

function Library() {
  const {
    messages: { site },
  } = useI18n()
  const [active, setActive] = useState(0)
  const sections = [
    [site.library, site.libraryText, 'library-light.webp', 'icon-[mingcute--film-line]'],
    [site.sources, site.sourcesText, 'media-sources.png', 'icon-[mingcute--server-line]'],
    [site.downloads, site.downloadsText, 'downloads.png', 'icon-[mingcute--download-2-line]'],
  ]
  return (
    <section className="panel library">
      <div>
        <h2>{site.libraryTitle}</h2>
        {sections.map(([title, description, , icon], i) => (
          <div key={title}>
            <button onClick={() => setActive(i)} aria-expanded={active === i}>
              <i className={icon} />
              {title}
            </button>
            <p hidden={active !== i}>{description}</p>
          </div>
        ))}
      </div>
      <div className="slides">
        {sections.map(([title, , src], i) => (
          <img
            key={src}
            src={`/screens/${src}`}
            alt={title}
            loading="lazy"
            aria-hidden={active !== i}
          />
        ))}
      </div>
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
    <section ref={ref} className="panel formats">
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
  return (
    <section className="panel web">
      <div ref={ref} className="browser">
        <div className="address">
          <span />
          marchen-play.suemor.com
        </div>
        <div className={visible ? 'sequence playing' : 'sequence'} key={round}>
          <img src={language === 'en' ? '/screens/web-en.png' : '/screens/web.png'} alt="" />
          <div className="file">
            <i className="icon-[mingcute--video-line]" />
            MKV
          </div>
          <span>{site.matching}</span>
          <img src="/screens/web-playback.jpg" loading="lazy" alt="" />
        </div>
      </div>
      <div>
        <h2>{site.webTitle}</h2>
        <p>{site.webText}</p>
        <a target="_blank" rel="noopener noreferrer" href={PLAYER_URL} className="out">
          {site.webLink}
        </a>
        <button onClick={() => setRound((n) => n + 1)} aria-label={site.replay} title={site.replay}>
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
