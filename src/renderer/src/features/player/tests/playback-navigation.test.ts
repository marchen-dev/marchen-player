import { RouteName } from '@renderer/router/name'
import { createMemoryRouter } from 'react-router'
import { expect, it } from 'vitest'
import { playbackEntry, playbackOrigin } from '../navigation/origin'

it('只记录已知的浏览路由和必要参数', () => {
  const page = {
    search: '?source=source%2F1&url=private&token=private',
    state: { hash: 'private' },
  }
  expect(playbackOrigin({ ...page, pathname: RouteName.MEDIA_SOURCES })).toEqual({
    path: '/media-sources?source=source%2F1',
  })
  expect(playbackOrigin({ ...page, pathname: RouteName.DOWNLOADS })).toEqual({ path: '/downloads' })
  expect(playbackOrigin({ ...page, pathname: RouteName.PLAYER })).toBeUndefined()
  expect(playbackOrigin({ ...page, pathname: 'https://example.com' })).toBeUndefined()
  expect(
    playbackOrigin({
      pathname: RouteName.LIBRARY,
      search: '?anime=-1',
      state: { libraryOrigin: true },
    }),
  ).toEqual({ path: '/library', libraryOrigin: false })
})

it('详情播放、消费历史参数、切集和关闭后，详情的上一级仍然是列表', async () => {
  const router = createMemoryRouter([{ path: '*' }], { initialEntries: ['/library'] })
  try {
    await router.navigate('/library?anime=42', { state: { libraryOrigin: true } })
    const entry = playbackEntry(router.state.location, undefined, false)
    await router.navigate('/player', { replace: entry.replace, state: { hash: 'episode1' } })
    const target = playbackEntry(router.state.location, entry.origin, false).origin!
    await router.navigate('/player', { replace: true })
    await router.navigate(target.path, {
      replace: true,
      state: { libraryOrigin: target.libraryOrigin },
    })
    expect(router.state.location).toMatchObject({
      pathname: '/library',
      search: '?anime=42',
      state: { libraryOrigin: true },
    })
    await router.navigate(-1)
    expect(router.state.location).toMatchObject({ pathname: '/library', search: '' })
  } finally {
    router.dispose()
  }
})

it('系统打开文件不继承之前的来源，播放器内换片则保留来源', () => {
  const page = { pathname: RouteName.DOWNLOADS, search: '', state: null }
  const player = { ...page, pathname: RouteName.PLAYER }
  const origin = playbackOrigin(page)
  expect(playbackEntry(player, origin, false)).toEqual({ origin, replace: true })
  expect(playbackEntry(player, origin, true)).toEqual({ origin: undefined, replace: true })
  expect(playbackEntry(page, undefined, true)).toEqual({ origin: undefined, replace: false })
})
