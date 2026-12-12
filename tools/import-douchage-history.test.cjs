const test = require('node:test')
const assert = require('node:assert/strict')
const { barcodeDate, parseSheet } = require('./import-douchage-history.cjs')

test('barcode date uses strict ddMMyy, including leap days and invalid suffixes', () => {
  assert.equal(barcodeDate('112582673k0204s254948101126'), '2026-11-10')
  assert.equal(barcodeDate('112582673k0204s254948290224'), '2024-02-29')
  for (const raw of ['112582673k0204s254948290226', '112582673k0204s254948311126',
    '112582673k0204s254948001126', '112582673k0204s254948101326', '112584613K0283H885806S.', '101126']) {
    assert.equal(barcodeDate(raw), null)
  }
})

const source = { filename: 'example.xlsx', hash: '0'.repeat(64), sheet: 'Sheet 1', index: 0 }
const header = quantity => [['CHAMPS', 'DOUCHAGE BRUT', 'CHAMP TRAVAIL', 'RESULTAT'],
  ['PN GALIA', 'p112582673k02'], ['GALIA', quantity, '40']]

test('imports numbered scans after a GALIA identifier, ignoring blank numbered template rows', () => {
  const sheet = parseSheet([...header('a40'), ['N° GALIA', 's260141162'],
    [1, '112582673k0204s254948101126', '', 'OK'], [2, ''], [3, '112582673K0204S254948101126', '', 'OK']], source)
  assert.equal(sheet.state, 'READY')
  assert.equal(sheet.quantity, 40)
  assert.equal(sheet.contenant, 'S260141162')
  assert.equal(sheet.sourceRows, 2)
  assert.equal(sheet.rows[1].duplicate, true)
  assert.equal(sheet.rows[0].date, '2026-11-10')
})

test('quarantines missing dates without inventing timestamps or trusting Excel OK blindly', () => {
  const sheet = parseSheet([...header('Q40'), [1, '112582673k0204s254948101126', '', 'OK'],
    [2, '112582673K0283H885806S.', '', 'OK'], [3, '112584333j0103s204559251026', '', 'OK']], source)
  assert.equal(sheet.state, 'READY')
  assert.equal(sheet.rows.length, 1)
  assert.equal(sheet.rejected.length, 2)
  assert.match(sheet.rejected[1].reason, /Resultat Excel incompatible/)
})

test('rejects invalid PN and excess unique OK scans instead of changing source quantities', () => {
  const invalid = parseSheet([['PN GALIA', 'P112584873,01'], ['GALIA', 'Q40'],
    [1, '112584873,0104s254948101126', '', 'OK']], source)
  assert.equal(invalid.state, 'REJECTED_SHEET')
  const overscan = parseSheet([['PN GALIA', 'P112582673K02'], ['GALIA', 'Q1', '1'],
    [1, '112582673k0204s254948101126', '', 'OK'], [2, '112582673k0204s254949101126', '', 'OK']], source)
  assert.equal(overscan.state, 'REJECTED_SHEET')
  assert.match(overscan.reason, /superieur a Q/)
  assert.equal(overscan.quantity, 1)
})
