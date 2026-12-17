import test from 'node:test'
import assert from 'node:assert/strict'
import { changeReportProject, referencesForProject } from './douchageReportReferences.js'

const references = [
  { id: 1, projet: ' Projet A ' },
  { id: 2, projet: 'Projet B' },
  { id: 3, projet: null },
]

test('GALIA references follow the selected project', () => {
  assert.deepEqual(referencesForProject(references, 'PROJET A').map(ref => ref.id), [1])
  assert.equal(referencesForProject(references, '').length, 3)
})

test('changing project clears an incompatible reference and preserves a compatible one', () => {
  const filters = { project: 'Projet A', referenceId: '1', date: '2026-12-17' }
  assert.deepEqual(changeReportProject(filters, 'Projet B', references), { ...filters, project: 'Projet B', referenceId: '' })
  assert.equal(changeReportProject(filters, '', references).referenceId, '1')
})
