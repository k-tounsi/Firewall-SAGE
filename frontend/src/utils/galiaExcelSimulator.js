import * as XLSX from 'xlsx'

function text(value) {
  return value == null ? '' : String(value).trim()
}

function normalizeHeader(value) {
  return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function headerMap(headers) {
  const aliases = {
    pn: ['pn galia', 'pn galia', 'pn galia', 'pn galia', 'pn', 'p'],
    quantity: ['quantite q', 'quantite', 'q', 'quantity'],
    container: ['contenant s m', 'contenant sm', 'contenant', 's m', 'sm', 'numero contenant'],
    coiffe: ['scan brut', 'coiffe', 'piece', 'scan'],
    project: ['projet', 'project'],
    line: ['ligne', 'line'],
    version: ['version'],
  }
  const map = {}
  headers.forEach((header, index) => {
    const normalized = normalizeHeader(header)
    for (const [field, names] of Object.entries(aliases)) {
      if (!map[field] && names.some(name => normalized === normalizeHeader(name))) map[field] = index
    }
  })
  return map
}

export async function readGaliaExcel(file) {
  if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 20 * 1024 * 1024) {
    throw new Error('Sélectionnez un fichier .xlsx de 20 Mo maximum.')
  }
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false })
  const sheets = []
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
    if (!rows.length) continue

    const templateHeader = rows[0]?.map(text).map(normalizeHeader) || []
    const templateFormat = templateHeader[0] === 'champs' && templateHeader[1] === 'douchage brut'
    if (templateFormat) {
      const pn = text(rows[1]?.[1])
      const quantity = text(rows[2]?.[1])
      const container = text(rows[3]?.[1])
      const project = text(rows[1]?.[2])
      if (pn || quantity || container) {
        sheets.push({ sheet: sheetName, line: 2, pn, quantity, container, coiffe: '', project, lineName: '', version: '' })
      }
      for (let index = 4; index < rows.length; index++) {
        const row = rows[index]
        const coiffe = text(row[1])
        if (!coiffe) continue
        sheets.push({ sheet: sheetName, line: index + 1, pn: '', quantity: '', container: '', coiffe, project: project || '', lineName: '', version: '' })
      }
      continue
    }

    let headerIndex = rows.findIndex(row => row.some(cell => text(cell)))
    if (headerIndex < 0) continue
    const map = headerMap(rows[headerIndex].map(text))
    if (!Object.keys(map).length) continue
    for (let index = headerIndex + 1; index < rows.length; index++) {
      const row = rows[index]
      const pn = text(map.pn == null ? '' : row[map.pn])
      const quantity = text(map.quantity == null ? '' : row[map.quantity])
      const container = text(map.container == null ? '' : row[map.container])
      const coiffe = text(map.coiffe == null ? '' : row[map.coiffe])
      const project = text(map.project == null ? '' : row[map.project])
      const line = text(map.line == null ? '' : row[map.line])
      const version = text(map.version == null ? '' : row[map.version])
      if (!pn && !quantity && !container && !coiffe) continue
      sheets.push({ sheet: sheetName, line: index + 1, pn, quantity, container, coiffe, project, lineName: line, version })
    }
  }
  if (!sheets.length) throw new Error('Aucune ligne exploitable. Utilisez des en-têtes PN GALIA, Quantité Q, Contenant S/M ou Scan brut.')
  return sheets
}
