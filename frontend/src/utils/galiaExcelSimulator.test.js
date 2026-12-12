import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { readGaliaExcel } from './galiaExcelSimulator.js'

test('reads lot rows from Excel headers', async () => {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([
    ['PN GALIA', 'Quantité Q', 'Contenant S/M', 'Projet'],
    ['P11261675N502', 'Q40', '260155305', 'SK316_7'],
  ])
  XLSX.utils.book_append_sheet(workbook, sheet, 'Lots')
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' })
  const file = new File([buffer], 'lots.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const rows = await readGaliaExcel(file)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].pn, 'P11261675N502')
  assert.equal(rows[0].quantity, 'Q40')
  assert.equal(rows[0].container, '260155305')
})

test('reads the Douchage STOCK template format', async () => {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([
    ['CHAMPS', 'DOUCHAGE BRUT', 'CHAMP TRAVAIL', 'RESULTAT'],
    ['PN GALIA', 'P11261675N502', '11261675N502', 'NA'],
    ['GALIA', 'Q40', '40', '40'],
    ['N° GALIA', 'S260151146', '', ''],
    [1, '11261675N50201S35393344926', '11261675N502', 'OK'],
  ])
  XLSX.utils.book_append_sheet(workbook, sheet, 'P11261675N502')
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  const file = new File([buffer], 'STOCK 251126.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const rows = await readGaliaExcel(file)
  assert.equal(rows[0].pn, 'P11261675N502')
  assert.equal(rows[0].quantity, 'Q40')
  assert.equal(rows[0].container, 'S260151146')
  assert.equal(rows[1].coiffe, '11261675N50201S35393344926')
})

test('reads coiffe scan columns', async () => {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([
    ['PN GALIA', 'Champ travail', 'Scan brut', 'Resultat'],
    ['P112584523R02', '112584523R02', '112584523R0201S040910210726', 'OK'],
  ])
  XLSX.utils.book_append_sheet(workbook, sheet, 'Coiffes')
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  const file = new File([buffer], 'coiffes.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const rows = await readGaliaExcel(file)
  assert.equal(rows[0].coiffe, '112584523R0201S040910210726')
})
