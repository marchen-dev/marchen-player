import type { ReadyState, VideoInfo } from '@marchen-dev/player-loading'
import { expect, it } from 'vitest'
import { getBackgroundMatchSummary, unmatchedNoticeHash } from '../match-info'

const video: VideoInfo = {
  hash: 'video',
  name: 'sample.mp4',
  size: 1,
  playList: [],
  source: {
    kind: 'electron-file',
    path: '/sample.mp4',
    hash: 'video',
    name: 'sample.mp4',
    size: 1,
  },
}
const content = { count: 1, comments: [{ cid: 1, p: '1,1,1,x', m: 'test' }] }
const online = { type: 'auto' as const, source: 'dandanplay', selected: true, content }
const loaded: ReadyState = {
  step: 'ready',
  video,
  match: { animeTitle: '番剧', episodeTitle: '第 1 话', animeId: 1, episodeId: 2 },
  matchOrigin: 'auto',
  danmakuStatus: 'loaded',
  danmaku: [online, { ...online, type: 'local' }],
  mergedComments: [],
}
const pending: ReadyState = { ...loaded, danmaku: [], background: { phase: 'loading_danmaku' } }

it('首次后台接入仅显示在线弹幕数，历史无缓存也提示', () => {
  for (const matchOrigin of ['history', 'auto'] as const)
    expect(getBackgroundMatchSummary(pending, { ...loaded, matchOrigin }, true)).toEqual({
      title: '番剧 · 第 1 话',
      count: 1,
    })
})
it('匹配成功但零条仍展示剧集和空状态', () => {
  const empty = { ...online, content: { count: 0, comments: [] } }
  expect(getBackgroundMatchSummary(pending, { ...loaded, danmaku: [empty] }, true)?.count).toBe(0)
})
it('缓存刷新、重复通知、切集、关闭显示不提示', () => {
  for (const before of [
    undefined,
    loaded,
    { ...pending, danmaku: [online] },
    { ...pending, video: { ...video } },
  ])
    expect(getBackgroundMatchSummary(before, loaded, true)).toBeUndefined()
  expect(getBackgroundMatchSummary(pending, loaded, false)).toBeUndefined()
})
it('示例、手动匹配、加载中、失败和禁用来源不提示成功', () => {
  const cases: Partial<ReadyState>[] = [
    { matchOrigin: 'sample' },
    { matchOrigin: 'manual' },
    { background: { phase: 'matching' } },
    { danmakuStatus: 'failed', danmakuLoadFailed: true },
    { danmaku: [{ ...online, selected: false }] },
  ]
  for (const patch of cases)
    expect(getBackgroundMatchSummary(pending, { ...loaded, ...patch }, true)).toBeUndefined()
})

it('仅对后台没有精确匹配结果的视频保留手动匹配入口', () => {
  const unmatched: ReadyState = {
    ...loaded,
    match: { animeId: 0, episodeId: 0, animeTitle: '', episodeTitle: '' },
    matchOrigin: undefined,
    danmakuStatus: 'unmatched',
    danmaku: [],
  }
  expect(unmatchedNoticeHash(unmatched)).toBe(video.hash)
  expect(unmatchedNoticeHash({ ...unmatched, playNowFrom: 'matching' })).toBe(video.hash)
  expect(unmatchedNoticeHash({ ...unmatched, playNowFrom: 'waiting_user' })).toBeUndefined()
  expect(unmatchedNoticeHash({ ...unmatched, background: { phase: 'matching' } })).toBeUndefined()
  expect(unmatchedNoticeHash({ ...unmatched, danmakuStatus: 'failed' })).toBeUndefined()
  expect(
    unmatchedNoticeHash({ ...unmatched, recovery: { target: loaded.match, message: '失败' } }),
  ).toBeUndefined()
  expect(unmatchedNoticeHash(loaded)).toBeUndefined()
  expect(unmatchedNoticeHash({ step: 'idle' })).toBeUndefined()
})
