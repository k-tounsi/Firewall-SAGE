import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyGaliaCodes, validateGalia, verifyGaliaUniqueness } from './galiaSimulator.js'

const type = { projet: 'SK316_7', ligne: 'RSC60%+40%/CP60-40', version: 'SUITE LEATHER' }
const values = { pn: 'P11261675N502', quantity: 'Q40', container: '260155305', typeIndex: '' }
const api = {
  prepare: async () => ({ pnGalia: values.pn, types: [type] }),
  contenant: async () => ({ numeroContenant: 'S260155305', lotAReprendre: null }),
}

test('classifies barcodes without silently choosing ambiguous values', () => {
  assert.deepEqual(classifyGaliaCodes(['P11261675N502', 'Q40', 'S260155305', 'Q50', 'Q40']).quantity, ['Q40', 'Q50'])
})

test('validates a GALIA without creating a lot', async () => {
  const result = await validateGalia(values, api)
  assert.equal(result.status, 'OK')
  assert.equal(result.quantity, 40)
  assert.equal(result.container, 'S260155305')
})

test('reports invalid fields and unavailable services separately', async () => {
  assert.equal((await validateGalia({ ...values, quantity: 'Q0' }, api)).status, 'NOK')
  assert.equal((await validateGalia(values, { ...api, prepare: async () => { throw new Error('network') } })).status, 'INDISPONIBLE')
})

test('shows an access denial instead of a network error for HTTP 403', async () => {
  const forbidden = Object.assign(new Error('Ce contenant appartient à un autre opérateur.'), {
    response: { status: 403, data: { error: 'Ce contenant appartient à un autre opérateur.' } },
  })
  const result = await validateGalia(values, { ...api, contenant: async () => { throw forbidden } })
  assert.equal(result.status, 'INCOMPLET')
  assert.deepEqual(result.issues, ['Ce contenant appartient à un autre opérateur.'])
})

test('requires a choice for multiple types and preserves the resumed quantity', async () => {
  const multiple = { ...api, prepare: async () => ({ pnGalia: values.pn, types: [type, { ...type, ligne: 'OTHER' }] }) }
  assert.equal((await validateGalia(values, multiple)).status, 'CHOIX')
  const resumed = { ...api, contenant: async () => ({ numeroContenant: 'S260155305', lotAReprendre: { ...type, quantite: 25 } }) }
  assert.equal((await validateGalia(values, resumed)).quantity, 25)
})

test('enforces P, Q and container limits before contacting the API', async () => {
  for (const invalid of [
    { pn: 'P' + 'A'.repeat(21) },
    { quantity: 'Q1000' },
    { quantity: 'Q1A' },
    { quantity: '40' },
    { container: 'S1234567890' },
  ]) assert.equal((await validateGalia({ ...values, ...invalid }, api)).status, 'NOK')
  assert.equal((await validateGalia({ ...values, pn: 'P' + 'A'.repeat(20), quantity: 'Q999', container: 'S123456789' }, api)).status, 'OK')
})

test('requires uniqueness verification and allows an identified unfinished lot to resume', async () => {
  const valid = await validateGalia(values, api)
  assert.equal((await verifyGaliaUniqueness(values, valid, { uniqueness: async () => ({ total: 1 }) })).status, 'NOK')
  assert.equal((await verifyGaliaUniqueness(values, { ...valid, resumed: true, resumeId: 42 }, { uniqueness: async () => ({ total: 1 }) })).status, 'OK')
  assert.equal((await verifyGaliaUniqueness(values, valid, { uniqueness: async () => { throw Error('offline') } })).status, 'INDISPONIBLE')
})
