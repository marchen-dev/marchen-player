import { afterEach, expect, it, vi } from 'vitest'
import { getGlassMaps } from '../src/controls/glass-maps'

afterEach(() => vi.unstubAllGlobals())

it('零尺寸和超预算的浮层不分配画布', () => {
  expect(getGlassMaps(0, 32, 12)).toBeNull()
  expect(getGlassMaps(400, 200, 12)).toBeNull()
})

it('折射与高光只作用于边缘，相同尺寸复用贴图并淘汰最久未使用的项', () => {
  const layers: Uint8ClampedArray[] = []
  const context = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: ({ data }: { data: Uint8ClampedArray }) => layers.push(data),
  }
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => context, toDataURL: () => String(layers.length) }),
  })
  const first = getGlassMaps(80, 32, 12)
  const [map, light] = layers
  const center = (16 * 80 + 40) * 4
  expect(Array.from(map.slice(center, center + 2))).toEqual([128, 128])
  expect(light[center + 3]).toBe(0)
  expect(map[40 * 4 + 1]).toBeGreaterThan(128)
  expect(light[40 * 4 + 3]).toBeGreaterThan(0)
  expect(getGlassMaps(80, 32, 12)).toBe(first)
  expect(layers).toHaveLength(2)
  const oldest = getGlassMaps(80, 32, 10)
  for (let width = 81; width <= 94; width++) getGlassMaps(width, 32, 12)
  expect(getGlassMaps(80, 32, 12)).toBe(first)
  getGlassMaps(95, 32, 12)
  expect(getGlassMaps(80, 32, 10)).not.toBe(oldest)
  expect(getGlassMaps(80, 32, 12)).toBe(first)
})
