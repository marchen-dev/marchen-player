import { LANGUAGE_PATHS, useI18n } from '../i18n'
import { GITHUB_REPO, LATEST_RELEASE_URL } from '../lib/release'
import { track } from '../telemetry'

export function Header() {
  const {
    messages: { site, nav },
    language,
  } = useI18n()
  const other = language === 'zh-CN' ? 'en' : 'zh-CN'
  return (
    <header id="top">
      <nav>
        <a href="#top">
          <img src="/favicon.svg" alt="" width="25" />
          {site.home}
        </a>
        <a href="#download">{nav.download}</a>
        <a href="#demo">{nav.features}</a>
        <a
          className="wide"
          target="_blank"
          rel="noopener noreferrer"
          href={LATEST_RELEASE_URL}
          onClick={() => track('site_github_clicked', { position: 'header', target: 'release' })}
        >
          {nav.changelog}
        </a>
        <a
          className="language"
          href={LANGUAGE_PATHS[other]}
          hrefLang={other}
          onClick={() => track('site_language_changed', { from: language, to: other })}
        >
          {nav.language}
        </a>
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={GITHUB_REPO}
          onClick={() => track('site_github_clicked', { position: 'header', target: 'repository' })}
          aria-label="GitHub"
        >
          <i className="icon-[mingcute--github-fill]" />
          <span className="wide">GitHub</span>
        </a>
      </nav>
    </header>
  )
}
