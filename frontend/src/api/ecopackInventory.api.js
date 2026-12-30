import http, { unwrap } from '../utils/api.js'

const base = '/douchage/inventaire-ecopacks'
export const ecoPackInventoryApi = {
  list: (page, project) => http.get(base, { params: { page, project } }).then(unwrap),
  historyProjects: () => http.get(`${base}/history/projects`).then(unwrap),
  restoreHistoryLot: id => http.post(`${base}/history/archives/${id}/restore`).then(unwrap),
  archives: page => http.get(`${base}/history/archives`, { params: { page } }).then(unwrap),
  archivedDetail: (id, page) => http.get(`${base}/history/archives/${id}`, { params: { page } }).then(unwrap),
  historyPartProjects: scans => http.get(`${base}/history/part-projects`, { params: { scans } }).then(unwrap),
  resolvePn: pn => http.get(`${base}/resolve-pn`, { params: { pn } }).then(unwrap),
  detail: (id, page = 1) => http.get(`${base}/${id}`, { params: { page } }).then(unwrap),
  scanHistory: params => http.get(`${base}/history/scans`, { params }).then(unwrap),
  create: payload => http.post(base, payload).then(unwrap),
  changeMode: (id, payload) => http.put(`${base}/${id}/mode`, payload).then(unwrap),
  close: id => http.post(`${base}/${id}/close`).then(unwrap),
  finish: (id, description) => http.post(`${base}/${id}/finish`, { description }).then(unwrap),
  describeCompletedLot: (id, description) => http.put(`${base}/${id}/description`, { description }).then(unwrap),
  cancelLast: id => http.post(`${base}/${id}/scans/last/cancel`).then(unwrap),
  print: (id, printerId) => http.post(`${base}/${id}/print`, null, {
    params: printerId ? { printerId } : undefined,
  }).then(unwrap),
  labelPdf: id => http.get(`${base}/${id}/label.pdf`, { responseType: 'blob' }).then(response => response.data),
  clearScans: id => http.delete(`${base}/${id}/scans`).then(unwrap),
  archiveHistoryLot: id => http.delete(`${base}/${id}`).then(unwrap),
  clearAll: () => http.delete(`${base}/all`).then(unwrap),
  scan: (id, label, confirmDuplicate = false) =>
    http.post(`${base}/${id}/scans`, { label, confirmDuplicate }).then(unwrap),
  incomplete: id => http.post(`${base}/${id}/incomplete`).then(unwrap),
  resume: id => http.post(`${base}/${id}/resume`).then(unwrap),
}
