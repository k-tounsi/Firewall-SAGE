import test from 'node:test'
import assert from 'node:assert/strict'
import { comparisonForDmcRow, deliberaErpGap, excludedSk316UnassignedLine, groupDmcRows, lineFamilyKey, lineKey, totalDeliberaForDmcRows, withUnmatchedDeliberaRows } from './dmcComparison.js'

test('exclut seulement la ligne N/ de SK316_7 des lignes et des totaux', () => {
  assert.equal(excludedSk316UnassignedLine('VW', 'N/'), true)
  assert.equal(excludedSk316UnassignedLine('SK316_7', '/n'), true)
  assert.equal(excludedSk316UnassignedLine('SK316_7', 'SP'), false)
  assert.equal(excludedSk316UnassignedLine('SK336', 'N/'), false)
  const dmc = [
    { prj: 'VW', lig: 'N/', hourly: 8, prod: 20, target: 0 },
    { prj: 'VW', lig: 'SP', hourly: 8, prod: 5, target: 10 },
  ].filter(row => !excludedSk316UnassignedLine(row.prj, row.lig))
  const scans = [
    { projet: 'SK316_7', ligne: 'N/', heure: 8, delibera: 20 },
    { projet: 'SK316_7', ligne: 'RSB', heure: 8, delibera: 5 },
  ].filter(row => !excludedSk316UnassignedLine(row.projet, row.ligne))
  const rows = withUnmatchedDeliberaRows(dmc, scans)
  assert.equal(rows.length, 1)
  assert.equal(rows.reduce((total, row) => total + row.prod, 0), 5)
  assert.equal(totalDeliberaForDmcRows(rows, rows, scans), 5)
})

test('affiche les scans OK sans ligne GAMMA correspondante', () => {
  const dmc = [{ prj: 'VW', lig: 'SP', hourly: 8, eq: 'A', prod: 4, target: 5 }]
  const scans = [
    { projet: 'SK316_7', ligne: 'RSB20', heure: 8, delibera: 2 },
    { projet: 'SK316_7', ligne: 'RSC20', heure: 8, delibera: 3 },
    { projet: 'P7', ligne: 'SP40', heure: 8, delibera: 1 },
  ]
  const rows = withUnmatchedDeliberaRows(dmc, scans)
  assert.equal(rows.length, 3)
  assert.deepEqual(rows.slice(1).map(row => [row.prj, row.lig, row.sourceOnly]), [
    ['SK316_7', 'CP', true], ['P7', 'SP40', true],
  ])
  assert.equal(totalDeliberaForDmcRows(rows, rows, scans), 6)
})

test('total Délibéra suit les lignes visibles sans doubler les équipes', () => {
  const rows = [
    { prj: 'VW', lig: 'SP', hourly: 8, eq: 'A' },
    { prj: 'VW', lig: 'SP', hourly: 8, eq: 'B' },
    { prj: 'VW', lig: 'CP', hourly: 8, eq: 'A' },
  ]
  const scans = [
    { projet: 'SK316_7', ligne: 'RSB20', heure: 8, delibera: 4 },
    { projet: 'SK316_7', ligne: 'RSC20', heure: 8, delibera: 3 },
  ]
  assert.equal(totalDeliberaForDmcRows(rows, rows, scans), 7)
  assert.equal(totalDeliberaForDmcRows(rows.slice(0, 2), rows, scans), 4)
  assert.equal(totalDeliberaForDmcRows(rows, rows, null), null)
})

test('reconnaît les familles et variantes de lignes qualité', () => {
  assert.equal(lineKey('RSB50%+20% /SP50+20'), 'SP50')
  assert.equal(lineKey('RSB40/SP'), 'SP40')
  assert.equal(lineKey('FSC/CA'), 'CA')
  assert.equal(lineKey('RSC100%/CP100'), 'CP100')
  for (const [source, expected] of Object.entries({
    FSB: 'SA', DAV: 'SA', FSC: 'CA', CAV: 'CA', RSB: 'SP', DAR: 'SP', RSC: 'CP', CAR: 'CP',
    'DAR 50': 'SP50', 'RSC60%+40%': 'CP60',
  })) assert.equal(lineKey(source), expected, source)
})

test('regroupe les scans SP sur la ligne DMC SP sans prendre un autre projet ou créneau', () => {
  const dmc = [{ prj: 'CR3', lig: 'SP', hourly: 8 }]
  const source = [
    { projet: 'cr3', ligne: 'RSB40/SP', heure: 8, firewall: 4 },
    { projet: 'CR3', ligne: 'RSB50%+20% /SP50+20', heure: 8, firewall: 6 },
    { projet: 'CR3', ligne: 'FSB/SA', heure: 8, firewall: 9 },
    { projet: 'J4U', ligne: 'SP', heure: 8, firewall: 8 },
    { projet: 'CR3', ligne: 'SP', heure: 9, firewall: 7 },
  ]
  assert.equal(comparisonForDmcRow(dmc[0], dmc, source).firewall, 10)
})

test('regroupe les variantes DMC de la même famille et compte les scans une fois', () => {
  const dmc = [
    { prj: 'CR3', lig: 'SP', hourly: 8, prod: 2, target: 4 },
    { prj: 'CR3', lig: 'SP40', hourly: 8, prod: 3, target: 5 },
  ]
  const source = [
    { projet: 'CR3', ligne: 'RSB40/SP', heure: 8, csl: 5 },
    { projet: 'CR3', ligne: 'SP50', heure: 8, csl: 3 },
  ]
  const grouped = groupDmcRows(dmc)
  assert.deepEqual(grouped.map(({ lig, prod, target }) => ({ lig, prod, target })), [{ lig: 'SP', prod: 5, target: 9 }])
  assert.equal(comparisonForDmcRow(grouped[0], grouped, source).csl, 8)
})

test('laisse les lignes et les valeurs P74 telles que dans DMC', () => {
  const dmc = [
    { prj: 'P74', lig: 'SP', hourly: 8, prod: 2, target: 4 },
    { prj: 'P74', lig: 'SP40', hourly: 8, prod: 3, target: 5 },
  ]
  const source = [
    { projet: 'P7', ligne: 'RSB40/SP', heure: 8, csl: 5 },
    { projet: 'P7', ligne: 'SP50', heure: 8, csl: 3 },
  ]
  assert.deepEqual(groupDmcRows(dmc), dmc)
  assert.equal(comparisonForDmcRow(dmc[0], dmc, source).csl, 3)
  assert.equal(comparisonForDmcRow(dmc[1], dmc, source).csl, 5)
})

test('ramène tous les préfixes de ligne à leur famille DMC', () => {
  for (const [family, aliases] of Object.entries({
    SA: ['SA20', 'FSB20', 'DAV20'], CA: ['CA20', 'FSC20', 'CAV20'],
    SP: ['SP20', 'RSB20', 'DAR20'], CP: ['CP20', 'RSC20', 'CAR20'],
  })) for (const alias of aliases) assert.equal(lineFamilyKey(alias), family, alias)
})

test('associe les projets DMC aux noms de cette application pour toutes les sources', () => {
  const row = { prj: 'VW', lig: 'SP', hourly: 8 }
  const source = [
    { projet: 'SK316_7', ligne: 'RSB40/SP', heure: 8, produitConforme: 7, delibera: 9, firewall: 12, csl: 5 },
    { projet: 'SK336', ligne: 'SP', heure: 8, produitConforme: 99, delibera: 99, firewall: 99, csl: 99 },
  ]
  for (const [field, expected] of Object.entries({ produitConforme: 7, delibera: 9, firewall: 12, csl: 5 })) {
    assert.equal(comparisonForDmcRow(row, [row], source)[field], expected)
  }
  assert.equal(comparisonForDmcRow({ ...row, prj: 'SKD' }, [row], source).firewall, 99)
  for (const [dmcProject, appProject] of Object.entries({ ALFA965: '965', AUDI: 'A33', P64: 'P6', P74: 'P7', '139': 'PANDA139' })) {
    const dmcRow = { prj: dmcProject, lig: 'SP', hourly: 8 }
    assert.equal(comparisonForDmcRow(dmcRow, [dmcRow], [{ projet: appProject, ligne: 'RSB', heure: 8, delibera: 1 }]).delibera, 1)
  }
})

test('additionne les alias SA, CA, SP et CP dans les lignes DMC correspondantes', () => {
  const dmc = ['SA', 'CA', 'SP', 'CP'].map(lig => ({ prj: 'CR3', lig, hourly: 8 }))
  const source = [
    { projet: 'CR3', ligne: 'FSB', heure: 8, firewall: 2 },
    { projet: 'CR3', ligne: 'DAV', heure: 8, firewall: 3 },
    { projet: 'CR3', ligne: 'FSC', heure: 8, firewall: 4 },
    { projet: 'CR3', ligne: 'CAV', heure: 8, firewall: 5 },
    { projet: 'CR3', ligne: 'RSB', heure: 8, firewall: 6 },
    { projet: 'CR3', ligne: 'DAR', heure: 8, firewall: 7 },
    { projet: 'CR3', ligne: 'RSC', heure: 8, firewall: 8 },
    { projet: 'CR3', ligne: 'CAR', heure: 8, firewall: 9 },
  ]
  assert.deepEqual(dmc.map(row => comparisonForDmcRow(row, dmc, source).firewall), [5, 9, 13, 17])
})

test('calcule Délibéra moins ERP seulement avec les deux valeurs disponibles', () => {
  assert.equal(deliberaErpGap({ delibera: 12 }, { produitConforme: 8 }), 4)
  assert.equal(deliberaErpGap({ delibera: 5 }, { produitConforme: 8 }), -3)
  assert.equal(deliberaErpGap({ delibera: 0 }, { produitConforme: 0 }), 0)
  assert.equal(deliberaErpGap(null, { produitConforme: 8 }), null)
})
