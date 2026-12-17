import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGaliaExcelDecision, saveGaliaExcelDecision } from './galiaExcelDecision.js'

test('decision utility is available for Excel validation', () => {
  assert.equal(typeof saveGaliaExcelDecision, 'function')
  assert.equal(typeof buildGaliaExcelDecision, 'function')
})

test('builds a validation sheet with date and counters', () => {
  const built = buildGaliaExcelDecision('stock.xlsx', 'VALIDER', [
    { sheet: 'P11261675N502', line: 2, kind: 'Lot', pn: 'P11261675N502', status: 'OK', details: 'Correspondance valide.' },
    { sheet: 'P11261675N502', line: 5, kind: 'Coiffe', coiffe: '11261675N50201S35393344926', status: 'NOK', details: 'A vérifier.' },
  ], new Date('2026-12-12T12:30:00Z'))
  assert.equal(built.validated, true)
  assert.equal(built.okCount, 1)
  assert.equal(built.nokCount, 1)
  assert.equal(built.sheet.A1.v, 'VALIDATION DU PARAMÉTRAGE GALIA')
  assert.equal(built.sheet.B3.v, 'VALIDÉ')
})
