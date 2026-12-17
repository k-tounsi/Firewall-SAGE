import test from 'node:test'
import assert from 'node:assert/strict'
import { galiaInputError } from './galiaInputRules.js'

test('validates dialog codes with optional scanner prefixes', () => {
  assert.equal(galiaInputError('pn', 'P112584523R02'), '')
  assert.equal(galiaInputError('pn', '112584523R02'), '')
  assert.equal(galiaInputError('quantity', 'Q999'), '')
  assert.equal(galiaInputError('quantity', '60'), '')
  assert.equal(galiaInputError('container', 'S260144248'), '')
  assert.equal(galiaInputError('container', '260144248'), '')
  assert.equal(galiaInputError('container', 'M260144248'), '')
  assert.equal(galiaInputError('container', 'm260144248'), '')
})

test('rejects overlong and invalid codes', () => {
  assert.ok(galiaInputError('pn', 'P' + 'A'.repeat(21)))
  assert.ok(galiaInputError('quantity', 'Q1000'))
  assert.ok(galiaInputError('quantity', 'Q1A'))
  assert.ok(galiaInputError('quantity', 'Q0'))
  assert.ok(galiaInputError('container', 'S1234567890'))
})
