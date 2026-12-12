import test from 'node:test'
import assert from 'node:assert/strict'
import { deliberaLineOptions, deliberaProjectOptions } from './deliberaFilters.js'

test('project options combine catalog and rows without duplicate or empty names', () => {
  assert.deepEqual(deliberaProjectOptions(
    ['Audi', { name: 'BMW' }, { nom: 'Ford' }, null],
    [{ PROJET: 'AUDI' }, { PROJET: 'Volvo' }, { PROJET: '' }],
  ), ['Audi', 'BMW', 'Ford', 'Volvo'])
})

test('line options include catalog lines and only rows for the selected project', () => {
  const rows = [
    { PROJET: 'AUDI', LIGNE: 'S35' },
    { PROJET: 'audi', LIGNE: 's35' },
    { PROJET: 'BMW', LIGNE: 'S41' },
  ]
  assert.deepEqual(deliberaLineOptions(rows, 'Audi', ['S20', '']), ['S20', 'S35'])
  assert.deepEqual(deliberaLineOptions(rows, '', []), ['S35', 'S41'])
})