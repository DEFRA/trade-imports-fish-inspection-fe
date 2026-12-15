import { describe, test, expect } from 'vitest'
import { isSafeRedirect } from './is-safe-redirect.js'

describe('isSafeRedirect', () => {
  test('returns true for a relative path', () => {
    expect(isSafeRedirect('/')).toBe(true)
  })

  test('returns true for a deeper relative path', () => {
    expect(isSafeRedirect('/search?q=test')).toBe(true)
  })

  test('returns false for an absolute URL', () => {
    expect(isSafeRedirect('https://evil.example.com')).toBe(false)
  })

  test('returns false for a protocol-relative URL', () => {
    expect(isSafeRedirect('//evil.example.com')).toBe(false)
  })

  test('returns false for null', () => {
    expect(isSafeRedirect(null)).toBe(false)
  })

  test('returns false for undefined', () => {
    expect(isSafeRedirect(undefined)).toBe(false)
  })

  test('returns false for empty string', () => {
    expect(isSafeRedirect('')).toBe(false)
  })

  test('returns false for non-string', () => {
    expect(isSafeRedirect(123)).toBe(false)
  })

  test.each([
    ['backslash host', '/\\evil.example.com'],
    ['embedded backslash', '/path\\evil'],
    ['tab after slash', '/\t/evil.example.com'],
    ['newline', '/path\nSet-Cookie: x=1'],
    ['carriage return', '/path\r'],
    ['null byte', '/path\u0000'],
    ['no leading slash', 'inspections'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['non-string', ['/path']]
  ])('returns false for %s', (_name, value) => {
    expect(isSafeRedirect(value)).toBe(false)
  })
})
