import { expect, it } from 'vitest'
import { normalizeEnginePreference } from '../engine-policy'
it.each([
  ['canvas', 'compat'],
  ['compat', 'compat'],
  ['native', 'native'],
  ['auto', 'auto'],
  [null, 'auto'],
  ['invalid', 'auto'],
])('归一化旧偏好 %s → %s', (input, expected) => {
  expect(normalizeEnginePreference(input)).toBe(expected)
})
