import type { SiteLanguage } from './i18n'
import { domAnimation, LazyMotion } from 'framer-motion'
import { DanmakuDemo } from './components/DanmakuDemo'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { Hero } from './components/Hero'
import { Showcases } from './components/Showcases'
import { I18nContext, MESSAGES } from './i18n'

export function App({ language }: { language: SiteLanguage }) {
  return (
    <I18nContext value={{ language, messages: MESSAGES[language] }}>
      <LazyMotion features={domAnimation} strict>
        <Header />
        <main>
          <Hero />
          <DanmakuDemo />
          <Showcases />
        </main>
        <Footer />
      </LazyMotion>
    </I18nContext>
  )
}
