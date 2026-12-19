import { useRef } from 'react'
import { useI18n } from '../i18n'
import { GITHUB_REPO, LATEST_RELEASE_URL, PLAYER_URL } from '../lib/release'
import { track, trackWeb } from '../telemetry'
export function Footer() {
  const {
    language,
    messages: { site, nav, footer },
  } = useI18n()
  const dialogRef = useRef<HTMLDialogElement>(null)
  return (
    <>
      <section className="panel community" data-section="community">
        <div className="doodles" aria-hidden>
          <i className="icon-[mingcute--code-line]" />
          <i className="icon-[mingcute--git-branch-line]" />
          <i className="icon-[mingcute--heart-line]" />
          <i className="icon-[mingcute--danmaku-line]" />
        </div>
        <h2>{site.free}</h2>
        <p>{site.community}</p>
        <div className="actions">
          <a
            className="out"
            target="_blank"
            rel="noopener noreferrer"
            href={GITHUB_REPO}
            onClick={() =>
              track('site_github_clicked', { position: 'community', target: 'repository' })
            }
          >
            GitHub
          </a>
          {language === 'zh-CN' && (
            <>
              <button
                onClick={() => {
                  dialogRef.current?.showModal()
                  track('site_community_clicked', { position: 'community' })
                }}
              >
                {site.join}
              </button>
              <dialog ref={dialogRef} aria-label={site.join}>
                <img loading="lazy" src="/screens/qq-group.jpg" alt={site.join} />
                <form method="dialog">
                  <button>{site.close}</button>
                </form>
              </dialog>
            </>
          )}
        </div>
      </section>
      <footer>
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={LATEST_RELEASE_URL}
          onClick={() => track('site_github_clicked', { position: 'footer', target: 'release' })}
        >
          {nav.download}
        </a>
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={PLAYER_URL}
          onClick={() => trackWeb('footer')}
        >
          {site.webLink}
        </a>
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={`${GITHUB_REPO}/issues`}
          onClick={() => track('site_github_clicked', { position: 'footer', target: 'issues' })}
        >
          {site.issues}
        </a>
        <a href="#top">{site.home} ↑</a>
        <p>© Marchen · {footer.license}</p>
      </footer>
    </>
  )
}
