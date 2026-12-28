import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { buildEcoPackHistoryWorkbook } from './ecoPackHistoryExcel.js'

function reopenSheet(view, entries, projects) {
  const workbook = buildEcoPackHistoryWorkbook(view, entries, projects)
  const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' })
  const reopened = XLSX.read(bytes, { type: 'buffer', cellNF: true })
  return reopened.Sheets[reopened.SheetNames[0]]
}

test('exports projects, identifiers and numeric data in the lot workbook', () => {
  const sheet = reopenSheet('lot', [
    { id: 7, pn: '00123', progress: 2, quantity: 5, operator: '0042', createdAt: '2026-12-28T14:25:30' },
    { id: 8, pn: '00456', progress: 4, quantity: 1, quantityKnown: false },
  ], [
    { pn: '00123', project: 'AUDI' },
    { pn: '00123', project: 'SKODA' },
  ])

  assert.equal(sheet['!autofilter'].ref, 'A1:I3')
  assert.equal(sheet.B1.v, 'Projet')
  assert.equal(sheet.B2.v, 'AUDI / SKODA')
  assert.equal(sheet.C2.t, 's')
  assert.equal(sheet.C2.v, '00123')
  assert.equal(sheet.E2.v, 5)
  assert.equal(sheet.F2.v, 2)
  assert.equal(sheet.H2.v, '0042')
  assert.equal(sheet.I2.t, 'n')
  assert.equal(sheet.I2.w, '28/12/2026 14:25:30')
  assert.equal(sheet.E3, undefined)
})

test('exports piece and scan dates as Excel dates and keeps headers in empty exports', () => {
  const sheet = reopenSheet('scan', [
    {
      lotId: 5, pn: 'P7', sinterne: 'S0001', label: '0007123', indicatorCount: 1,
      pieceDate: '2026-12-27', scannedAt: '2026-12-28T00:15:00',
    },
  ], [{ pn: 'P7', project: 'AUDI' }])

  assert.equal(sheet['!autofilter'].ref, 'A1:K2')
  assert.equal(sheet.B2.v, 'AUDI')
  assert.equal(sheet.E2.v, '0007123')
  assert.equal(sheet.I2.w, '27/12/2026')
  assert.equal(sheet.J2.w, '28/12/2026 00:15:00')
  assert.equal(reopenSheet('scan', [], []).B1.v, 'Projet')
})
