import type { SiteLanguage } from './i18n'
import { domAnimation, LazyMotion } from 'framer-motion'
import { useEffect } from 'react'
import { DanmakuDemo } from './components/DanmakuDemo'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { Hero } from './components/Hero'
import { Showcases } from './components/Showcases'
import { I18nContext, MESSAGES } from './i18n'
import { observeSections } from './telemetry'

export function App({ language }: { language: SiteLanguage }) {
  // 等挂载后再查找各区块，兼容开发态没有预渲染内容的空根节点。
  useEffect(observeSections, [])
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
