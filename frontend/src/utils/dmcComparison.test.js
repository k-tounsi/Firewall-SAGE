import test from 'node:test'
import assert from 'node:assert/strict'
import { comparisonForDmcRow, deliberaErpGap, lineKey } from './dmcComparison.js'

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

test('préserve les variantes DMC séparées et évite le double comptage dans SP', () => {
  const dmc = [
    { prj: 'P74', lig: 'SP', hourly: 8 },
    { prj: 'P74', lig: 'SP40', hourly: 8 },
  ]
  const source = [
    { projet: 'P74', ligne: 'RSB40/SP', heure: 8, csl: 5 },
    { projet: 'P74', ligne: 'SP50', heure: 8, csl: 3 },
  ]
  assert.equal(comparisonForDmcRow(dmc[0], dmc, source).csl, 3)
  assert.equal(comparisonForDmcRow(dmc[1], dmc, source).csl, 5)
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
