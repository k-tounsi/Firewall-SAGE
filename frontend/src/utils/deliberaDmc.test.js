import test from 'node:test'
import assert from 'node:assert/strict'
import { currentDmcRows } from './deliberaDmc.js'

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
