import { describe, expect, it } from 'vitest'
import { resolvePlayerEntry } from '../entry'

describe('播放器来源', () => {
  const id = 'a_bcdefghij-123456789'
  const base = 'https://marchen-play.suemor.com/'
  const embed = new URL(`${base}?embed=sample&demo_id=${id}&attempt=2#/player`)
  it('只关联嵌入式示例，顶层打开和桌面端忽略试玩编号', () => {
    expect(resolvePlayerEntry(embed, true)).toEqual({
      entry_source: 'site_embed',
      demo_id: id,
      attempt: 2,
    })
    expect(resolvePlayerEntry(embed, false)).toEqual({ entry_source: 'direct' })
    expect(resolvePlayerEntry(null, false)).toEqual({ entry_source: 'direct' })
    expect(resolvePlayerEntry(new URL(`${base}?entry_source=site`), false)).toEqual({
      entry_source: 'site',
    })
  })
  it('旧官网没有编号也能区分嵌入流量，未知地址或非法参数不参与关联', () => {
    expect(resolvePlayerEntry(new URL(`${base}?embed=sample`), true)).toEqual({
      entry_source: 'site_embed',
    })
    expect(resolvePlayerEntry(new URL(`${base}?embed=sample&demo_id=bad&attempt=1`), true)).toEqual(
      { entry_source: 'site_embed' },
    )
    expect(
      resolvePlayerEntry(
        new URL(embed.href.replace('marchen-play.suemor.com', 'example.org')),
        true,
      ),
    ).toEqual({ entry_source: 'direct' })
  })
})
