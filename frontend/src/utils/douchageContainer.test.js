import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeDouchageContainer } from './douchageContainer.js'

test('container numbers with or without S use the same canonical code', () => {
  assert.equal(normalizeDouchageContainer('260157951'), 'S260157951')
  assert.equal(normalizeDouchageContainer(' s260157951 '), 'S260157951')
  assert.equal(normalizeDouchageContainer('S00123'), 'S00123')
  assert.equal(normalizeDouchageContainer('00123'), 'S00123')
})

test('other codes are not turned into valid container numbers', () => {
  assert.equal(normalizeDouchageContainer(''), '')
  assert.equal(normalizeDouchageContainer('M260157951'), 'M260157951')
  assert.equal(normalizeDouchageContainer('26 0157951'), '26 0157951')
})