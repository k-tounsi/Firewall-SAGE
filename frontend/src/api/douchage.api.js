import http, { unwrap } from '../utils/api.js'
import { normalizeDouchageContainer } from '../utils/douchageContainer.js'

export const douchageApi = {
  references: (archived = false) => http.get('/douchage/references', { params: { archived } }).then(unwrap),
  prepare: pnGalia => http.get('/douchage/references/resolve', { params: { pnGalia } }).then(unwrap),
  contenant: (pnGalia, numeroContenant) => http.get('/douchage/lots/resolve', {
    params: { pnGalia, numeroContenant: normalizeDouchageContainer(numeroContenant) },
  }).then(unwrap),
  uniqueness: params => http.get('/douchage/lots/uniqueness', { params }).then(unwrap),
  saveReference: (id, body) => (id
    ? http.put(`/douchage/references/${id}`, body)
    : http.post('/douchage/references', body)).then(unwrap),
  deleteReference: id => http.delete(`/douchage/references/${id}`).then(unwrap),
  referenceTemplate: () => http.get('/douchage/references/template.xlsx', {
    responseType: 'blob', timeout: 120000,
  }).then(response => response.data),
  startLot: body => http.post('/douchage/lots', body).then(unwrap),
  resumeLot: lotId => http.post(`/douchage/lots/${lotId}/resume`).then(unwrap),
  restartLot: (lotId, expectedProgress) => http.post(`/douchage/lots/${lotId}/restart`, { expectedProgress }).then(unwrap),
  markLotIncomplete: lotId => http.post(`/douchage/lots/${lotId}/incomplete`).then(unwrap),
  updateEmptyLot: (lotId, body) => http.put(`/douchage/lots/${lotId}/empty`, body).then(unwrap),
  archiveEmptyLot: (lotId, expected) => http.post(`/douchage/lots/${lotId}/archive`, expected).then(unwrap),
  deleteCompleteLot: lotId => http.delete(`/douchage/lots/${lotId}`).then(unwrap),
  validation: lotId => http.get(`/douchage/lots/${lotId}/validation`).then(unwrap),
  scan: (lot, scanBrut, confirmDuplicate = false) => http.post('/douchage/scans', { lotId: lot.id, scanBrut, confirmDuplicate, revision: lot.revision, expected: {
    referenceId: lot.referenceId, pnGalia: lot.pnGalia, quantite: lot.quantite,
    projet: lot.projet, ligne: lot.ligne, version: lot.version, numeroContenant: lot.numeroContenant,
  } }).then(unwrap),
  history: params => http.get('/douchage/historique', { params }).then(unwrap),
  lotHistory: params => http.get('/douchage/historique/lots', { params }).then(unwrap),
  lotProjects: () => http.get('/douchage/historique/lots/projects').then(unwrap),
  reporting: params => http.get('/douchage/reporting', { params }).then(unwrap),
  comparison: params => http.get('/douchage/comparison', { params, timeout: 120000 }).then(unwrap),
  exportPpt: params => http.get('/douchage/reporting/export.pptx', {
    params, responseType: 'blob', timeout: 120000,
  }).then(response => response.data),
  files: () => http.get('/douchage/files').then(unwrap),
  importExcel: (file, filename) => {
    const body = new FormData()
    if (file) body.append('file', file)
    if (filename) body.append('filename', filename)
    return http.post('/douchage/import', body, { timeout: 120000 }).then(unwrap)
  },
  exportExcel: params => http.get('/douchage/historique/export', {
    params, responseType: 'blob', timeout: 120000,
  }).then(response => response.data),
  exportLotExcel: params => http.get('/douchage/historique/lots/export', {
    params, responseType: 'blob', timeout: 120000,
  }).then(response => response.data),
  printers: () => http.get('/douchage/printers').then(unwrap),
  printHistory: params => http.get('/douchage/impressions', { params }).then(unwrap),
  latestPrints: lotIds => http.get('/douchage/impressions/derniers', {
    params: { lotIds: lotIds.join(',') },
  }).then(unwrap),
  sentPrintLots: lotIds => http.get('/douchage/impressions/lots-envoyes', {
    params: { lotIds: lotIds.join(',') },
  }).then(unwrap),
  savePrinter: printer => http.put(`/douchage/printers/${encodeURIComponent(printer.code)}`, printer).then(unwrap),
  testPrinter: printerId => http.post(`/douchage/printers/${printerId}/test`).then(unwrap),
  printLot: (lotId, printerId) => http.post(`/douchage/lots/${lotId}/print`, null, {
    params: printerId ? { printerId } : undefined,
  }).then(unwrap),
  labelPdf: lotId => http.get(`/douchage/lots/${lotId}/label.pdf`, { responseType: 'blob' }).then(response => response.data),
}
