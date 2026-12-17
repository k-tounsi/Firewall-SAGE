import * as XLSX from 'xlsx'

function tunisDateTime(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Africa/Tunis',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  })
  return formatter.format(date)
}

export function buildGaliaExcelDecision(fileName, decision, rows, date = new Date()) {
  const now = tunisDateTime(date)
  const validated = decision === 'VALIDER'
  const okCount = rows.filter(row => row.status === 'OK').length
  const nokCount = rows.filter(row => row.status === 'NOK').length
  const detailRows = rows.map(row => [
    row.sheet,
    row.line,
    row.kind,
    row.pn || row.coiffe || '',
    row.quantity || '',
    row.container || '',
    row.status,
    row.details,
  ])
  const sheet = XLSX.utils.aoa_to_sheet([
    ['VALIDATION DU PARAMÉTRAGE GALIA'],
    ['Fichier', fileName],
    ['Decision', validated ? 'VALIDÉ' : 'NON VALIDÉ'],
    ['Date et heure (Afrique/Tunis)', now],
    ['Lignes analysees', rows.length],
    ['Résultats OK', okCount],
    ['Résultats NOK', nokCount],
    [],
    ['Feuille', 'Ligne', 'Type', 'PN / Scan brut', 'Quantité', 'Contenant', 'Résultat', 'Détail / Correctif'],
    ...detailRows,
  ])
  sheet['!cols'] = [22, 10, 12, 30, 12, 20, 12, 70]
  return { sheet, now, validated, okCount, nokCount, stampedNameBase: fileName }
}

export async function saveGaliaExcelDecision(file, decision, rows) {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false })
  delete workbook.Sheets['VALIDATION']
  workbook.SheetNames = workbook.SheetNames.filter(name => name !== 'VALIDATION')

  const built = buildGaliaExcelDecision(file.name, decision, rows)
  XLSX.utils.book_append_sheet(workbook, built.sheet, 'VALIDATION')

  const output = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  const nameBase = file.name.toLowerCase().endsWith('.xlsx') ? file.name.slice(0, -5) : file.name
  const stampedName = `${nameBase}_${built.validated ? 'VALIDÉ' : 'NON_VALIDÉ'}_${new Date().toISOString().slice(0, 10)}.xlsx`
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([output], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  link.download = stampedName
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  return { stampedName, now: built.now, validated: built.validated }
}
