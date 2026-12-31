import { expect, it } from 'vitest'
import { slidePosition, switchProgress } from '../src/settings/slide-geometry'

const slots = [
  { x: 30, y: 20, width: 60, height: 40 },
  { x: 110, y: 20, width: 100, height: 40 },
]

it('不等宽标签平滑伸缩，拖出两端时停在首末项', () => {
  expect(slidePosition(slots, 0, 40, 15)).toMatchObject({ x: 70, y: 20, width: 80 })
  expect(slidePosition(slots, 1, -300, 0)).toEqual({ ...slots[0], index: 0 })
  expect(slidePosition(slots, 0, 300, 0)).toEqual({ ...slots[1], index: 1 })
  expect(slidePosition(slots, 0, 10, 0).x).toBeLessThan(40)
})

it('两行时按行和列定位，允许斜向拖动', () => {
  const grid = [...slots, ...slots.map((slot) => ({ ...slot, y: 64 }))]
  expect(slidePosition(grid, 0, 75, 43).index).toBe(3)
  expect(slidePosition(grid, 3, -80, -44).index).toBe(0)
  expect(slidePosition(grid, 1, 0, 18)).toMatchObject({ y: 38, index: 1 })
})

it('开关位移以按下时的值为起点，并限制在行程内', () => {
  expect(switchProgress(true, -7, 20)).toBe(0.65)
  expect(switchProgress(false, 10, 20)).toBe(0.5)
  expect(switchProgress(false, -5, 20)).toBe(0)
  expect(switchProgress(true, 5, 20)).toBe(1)
})
