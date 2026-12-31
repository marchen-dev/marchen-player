import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@renderer/lib/ns', () => ({ getStorageNS: (key: string) => `marchen:${  key}` }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

function storage(saved?: object) {
  const values = new Map<string, string>()
  if (saved) values.set('marchen:player', JSON.stringify(saved))
  const setItem = vi.fn((key: string, value: string) => {
    values.set(key, value)
  })
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem },
  })
  return { setItem, read: () => JSON.parse(values.get('marchen:player') ?? 'null') }
}

async function start() {
  vi.resetModules()
  const { playerSettingAtom } = await import('@renderer/atoms/settings/player')
  const { jotaiStore } = await import('@renderer/atoms/store')
  const { readPlayFirst } = await import('../play-first-policy')
  return {
    readPlayFirst,
    update: (patch: { enablePlayFirst?: boolean; danmakuOpacity?: number }) =>
      jotaiStore.set(playerSettingAtom, (prev) => ({ ...prev, ...patch })),
  }
}

it.each([{}, { enablePlayFirst: false }, { enablePlayFirst: true }])(
  '旧存档 %o 首次开启，其他偏好不变且重启不重复写入',
  async (old) => {
    const initial = { ...old, danmakuOpacity: 65, controllerPosition: { xRatio: 0.2, yRatio: 0.4 } }
    const db = storage(initial)
    expect((await start()).readPlayFirst()).toBe(true)
    expect(db.read()).toEqual({ ...initial, enablePlayFirst: true, playFirstMigrated: true })
    expect((await start()).readPlayFirst()).toBe(true)
    expect(db.setItem).toHaveBeenCalledTimes(1)
  },
)

it.each([undefined, { enablePlayFirst: false }])(
  '新旧用户 %o 关闭后重启、修改其他偏好都不再开启',
  async (old) => {
    const db = storage(old)
    const user = await start()
    expect(user.readPlayFirst()).toBe(true)
    if (!old) expect(db.setItem).not.toHaveBeenCalled()
    user.update({ enablePlayFirst: false })
    const next = await start()
    expect(next.readPlayFirst()).toBe(false)
    next.update({ danmakuOpacity: 60 })
    expect((await start()).readPlayFirst()).toBe(false)
    expect(db.read()).toMatchObject({
      enablePlayFirst: false,
      playFirstMigrated: true,
      danmakuOpacity: 60,
    })
  },
)

it('官网试玩不改写独立 Web 的存档', async () => {
  const db = storage({ enablePlayFirst: false })
  Object.assign(window, {
    parent: {},
    self: {},
    location: { href: 'https://marchen-play.suemor.com/?embed=sample' },
  })
  expect((await start()).readPlayFirst()).toBe(true)
  expect(db.setItem).not.toHaveBeenCalled()
})
