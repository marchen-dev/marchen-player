import { describe, expect, it } from 'vitest'
import { playerForSite, siteForPlayer } from './sample-embed'
describe('示例播放器嵌入来源', () => {
  it.each([
    ['https://marchen.suemor.com', 'https://marchen-play.suemor.com'],
    ['http://localhost:1107', 'http://localhost:1106'],
  ])('配对 %s', (site, player) => {
    expect(playerForSite(site)).toBe(player)
    expect(siteForPlayer(player)).toBe(site)
  })
  it.each([
    'https://marchen.suemor.com.example.org',
    'http://marchen.suemor.com',
    'http://localhost:3000',
    'null',
  ])('拒绝未知来源 %s', (origin) => {
    expect(playerForSite(origin)).toBeUndefined()
    expect(siteForPlayer(origin)).toBeUndefined()
  })
})
