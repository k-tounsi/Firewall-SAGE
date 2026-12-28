import test from 'node:test'
import assert from 'node:assert/strict'
import { currentDmcRows, shiftDmcRows } from './deliberaDmc.js'
import { dmcPeriod } from './dmcProgress.js'

test('affiche les lignes DMC du projet et du créneau sélectionnés', () => {
  const rows = [
    { prj: 'VW', lig: 'SA', hourly: 14, prod: 4 },
    { prj: 'VW', lig: 'SA20', hourly: 14, prod: 7 },
    { prj: 'VW', lig: 'SP', hourly: 14, prod: 9 },
    { prj: 'SKD', lig: 'SA', hourly: 14, prod: 11 },
    { prj: 'VW', lig: 'SA', hourly: 13, prod: 12 },
  ]
  assert.deepEqual(currentDmcRows(rows, { projet: 'SK316_7', ligne: 'FSB' }, 14), rows.slice(0, 2))
  assert.deepEqual(currentDmcRows(rows, { projet: 'SK336', ligne: 'FSB' }, 14), [rows[3]])
})

test('ne regroupe pas les variantes de lignes P74 dans le panneau Délibéra', () => {
  const rows = [
    { prj: 'P74', lig: 'SP', hourly: 14, prod: 2 },
    { prj: 'P74', lig: 'SP40', hourly: 14, prod: 3 },
  ]
  assert.deepEqual(currentDmcRows(rows, { projet: 'P7', ligne: 'RSB40' }, 14), [rows[1]])
})

test('le shift de nuit affiche huit heures, même sans ligne GAMMA', () => {
  const { windows } = dmcPeriod('shift', new Date('2026-12-31T22:00:00Z'), { includeFuture: true })
  const selected = { projet: 'SK316_7', ligne: 'FSB', version: 'V1' }
  const production = { production: [{ prj: 'VW', lig: 'SA', hourly: 23, prod: 0, target: 10 }] }
  const globalCounts = [{ projet: 'VW', ligne: 'SA', heure: 22, delibera: 3 }]
  const rows = windows.flatMap(window => shiftDmcRows(window, selected, production, [], globalCounts))

  assert.deepEqual(rows.map(row => row.hourly), [22, 23, 0, 1, 2, 3, 4, 5])
  assert.ok(rows.every(row => row.lig === 'SA'))
  assert.equal(rows[2].date, '2027-01-01')
  assert.deepEqual(rows.slice(0, 2).map(row => [row.prod, row.deliberaGlobal, row.target]), [
    [0, 3, null],
    [0, 0, 10],
  ])
})

test('affiche seulement SP pour RSB40/SP et cumule les scans Délibéra de la grande ligne', () => {
  const selected = { projet: 'SK316_7', ligne: 'RSB40/SP', version: 'SUITE LEATHER' }
  const production = {
    production: [
      { prj: 'VW', lig: 'SP50', hourly: 6, prod: 7, target: 10 },
      { prj: 'VW', lig: 'SA', hourly: 6, prod: 9, target: 12 },
    ],
  }
  const globalCounts = [
    { projet: 'SK316_7', ligne: 'RSB50', heure: 6, delibera: 2 },
    { projet: 'SK316_7', ligne: 'RSB20', heure: 6, delibera: 3 },
    { projet: 'SK316_7', ligne: 'SA', heure: 6, delibera: 4 },
    { projet: 'SK316_7', ligne: 'N/', heure: 6, delibera: 1 },
  ]
  const rows = shiftDmcRows({ date: '2026-12-31', from: 6, to: 14 }, selected, production, [], globalCounts)
  assert.deepEqual(rows.map(row => row.lig), Array(8).fill('SP'))
  const [row] = rows
  assert.deepEqual([row.prod, row.target, row.deliberaGlobal], [7, 10, 5])
})
