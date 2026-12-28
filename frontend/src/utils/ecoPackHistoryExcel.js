import * as XLSX from 'xlsx'

function excelDate(value) {
  if (!value) return null
  // The API returns local dates and times. Keep the recorded clock time in Excel.
  const timestamp = Date.parse(value.length === 10 ? value : `${value}Z`)
  if (!Number.isFinite(timestamp)) return value
  return {
    t: 'n',
    v: timestamp / 86400000 + 25569,
    z: value.length === 10 ? 'dd/mm/yyyy' : 'dd/mm/yyyy hh:mm:ss',
  }
}

export function buildEcoPackHistoryWorkbook(view, entries, partProjects) {
  const projectsByPn = new Map()
  for (const { pn, project } of partProjects) {
    if (!projectsByPn.has(pn)) projectsByPn.set(pn, new Set())
    projectsByPn.get(pn).add(project)
  }
  const projectFor = pn => [...(projectsByPn.get(pn) || [])].join(' / ')
  const byLot = view === 'lot'
  const headers = byLot
    ? ['Lot', 'Projet', 'Part number', 'S/M', 'Quantité attendue', 'Pièces OK', 'État', 'Opérateur', 'Date de préparation']
    : ['Lot', 'Projet', 'Part number', 'S/M', 'Étiquette', 'Résultat', 'Indice', 'Nombre d’indices', 'Date pièce', 'Date du scan', 'Opérateur']
  const rows = byLot
    ? entries.map(lot => [
        lot.id, projectFor(lot.pn), lot.pn || '', lot.serialCode || `SINV${lot.id}`,
        lot.quantityKnown === false ? null : lot.quantity, lot.progress, lot.status,
        String(lot.operator ?? ''), excelDate(lot.createdAt),
      ])
    : entries.map(piece => [
        piece.lotId, projectFor(piece.pn), piece.pn || '', piece.sinterne, piece.label,
        piece.result, piece.indicator || '', piece.indicatorCount || 0,
        excelDate(piece.pieceDate), excelDate(piece.scannedAt), String(piece.operator ?? ''),
      ])
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows])
  sheet['!autofilter'] = { ref: sheet['!ref'] }
  const widths = byLot ? [12, 24, 24, 23, 22, 14, 17, 17, 24] : [12, 24, 24, 23, 48, 15, 17, 22, 16, 24, 17]
  sheet['!cols'] = widths.map(wch => ({ wch }))
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, byLot ? 'Lots inventaire' : 'Scans inventaire')
  return workbook
}

export function writeEcoPackHistoryExcel(view, entries, partProjects) {
  const workbook = buildEcoPackHistoryWorkbook(view, entries, partProjects)
  XLSX.writeFile(workbook, `historique-inventaire-${view}-${new Date().toISOString().slice(0, 10)}.xlsx`)
}
