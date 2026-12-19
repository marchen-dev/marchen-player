import { LANGUAGE_PATHS, useI18n } from '../i18n'
import { GITHUB_REPO, LATEST_RELEASE_URL } from '../lib/release'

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
        <a className="wide" target="_blank" rel="noopener noreferrer" href={LATEST_RELEASE_URL}>
          {nav.changelog}
        </a>
        <a className="language" href={LANGUAGE_PATHS[other]} hrefLang={other}>
          {nav.language}
        </a>
        <a target="_blank" rel="noopener noreferrer" href={GITHUB_REPO} aria-label="GitHub">
          <i className="icon-[mingcute--github-fill]" />
          <span className="wide">GitHub</span>
        </a>
      </nav>
    </header>
  )
}
