import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@renderer/lib/ns', () => ({ getStorageNS: (key: string) => `marchen:${key}` }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

function storage(initial: unknown) {
  const values = new Map([
    ['marchen:player', JSON.stringify({ playFirstMigrated: true, volume: initial })],
  ])
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  })
  return values
}

async function start() {
  vi.resetModules()
  const { playerSettingAtom } = await import('@renderer/atoms/settings/player')
  const { jotaiStore } = await import('@renderer/atoms/store')
  return {
    read: () => jotaiStore.get(playerSettingAtom).volume,
    set: (volume: number) =>
      jotaiStore.set(playerSettingAtom, (current) => ({ ...current, volume })),
  }
}

it.each([
  [undefined, 1],
  [null, 1],
  ['loud', 1],
  [-1, 0],
  [2, 1],
  [0, 0],
  [0.45, 0.45],
])('读取音量 %j 时恢复为 %s', async (saved, expected) => {
  storage(saved)
  expect((await start()).read()).toBe(expected)
})

it('音量跨启动保留，调至零不丢失，清空设置后恢复默认音量', async () => {
  const values = storage(undefined)
  const first = await start()
  first.set(0.35)
  const second = await start()
  expect(second.read()).toBe(0.35)
  second.set(0)
  expect((await start()).read()).toBe(0)
  values.clear()
  expect((await start()).read()).toBe(1)
})
