import type { DanmakuItem } from '@marchen-dev/player/danmaku'
import { describe, expect, it } from 'vitest'

import { toSimplified } from '../danmaku/traditional-to-simplified'

describe('弹幕繁体转简体', () => {
  it('转换常见繁体字形，包括多个繁体合并为同一简体的情况', () => {
    expect(toSimplified('頭髮')).toBe('头发')
    expect(toSimplified('乾淨')).toBe('干净')
    expect(toSimplified('後來')).toBe('后来')
    expect(toSimplified('這集作畫好讚')).toBe('这集作画好赞')
  })

  it('简体、非中文与表情文本保持不变', () => {
    for (const text of ['头发干净', '233333', 'www', '草', 'OP 好听 (≧▽≦)']) {
      expect(toSimplified(text)).toBe(text)
    }
  })

  it('不做地区用语转换', () => {
    expect(toSimplified('軟體')).toBe('软体')
  })

  it('单独切换繁简只改变显示文本，保留原文', async () => {
    const { createDisplayTextResolver } =
      await import('@renderer/services/translation/display-text')
    const item = { text: '這裡' }
    expect(createDisplayTextResolver(null, true)(item)).toBe('这里')
    expect(createDisplayTextResolver(null, false)(item)).toBe('這裡')
    expect(item.text).toBe('這裡')
  })

  it('没有译文的弹幕沿用开关值，有译文的显示译文', async () => {
    const { createDisplayTextResolver } =
      await import('@renderer/services/translation/display-text')
    const { TranslationStore } = await import('@renderer/services/translation/translation-store')
    const store = new TranslationStore()
    store.setMany([['这集作画好赞', 'The animation is great this episode']])
    const resolve = createDisplayTextResolver(store)
    const items: DanmakuItem[] = [
      { id: '1', time: 1, text: '這集作畫好讚', mode: 'scroll', color: '#fff' },
      { id: '2', time: 2, text: '還沒翻譯的彈幕', mode: 'scroll', color: '#fff' },
    ]

    // 开关开启：没有译文的那条以简体显示
    expect(items.map(createDisplayTextResolver(store, true))).toEqual([
      'The animation is great this episode',
      '还没翻译的弹幕',
    ])
    // 开关关闭：没有译文的那条保持繁体原文；译文按简体查找，不受开关影响
    expect(items.map(resolve)).toEqual(['The animation is great this episode', '還沒翻譯的彈幕'])
  })
})
