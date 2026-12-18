import { notify, confirmAction, promptAction } from '../utils/sweetDialogs.js'
import { useEffect, useRef, useState } from 'react'
import { douchageApi } from '../api/douchage.api.js'
import { readGaliaImage } from '../utils/galiaImage.js'
import { classifyGaliaCodes, validateGalia, verifyGaliaUniqueness } from '../utils/galiaSimulator.js'
import { isGaliaControlEnabled, setGaliaControlEnabled } from '../utils/galiaInputRules.js'
import { readGaliaExcel } from '../utils/galiaExcelSimulator.js'
import { saveGaliaExcelDecision } from '../utils/galiaExcelDecision.js'

const emptyValues = { pn: '', quantity: '', container: '', typeIndex: '' }
const labels = { pn: 'PN GALIA (P)', quantity: 'Quantité (Q)', container: 'Contenant (S/M)' }

export default function DouchageSimulator({ onReady }) {
  const [values, setValues] = useState(emptyValues)
  const [candidates, setCandidates] = useState({})
  const [imageUrl, setImageUrl] = useState('')
  const [reading, setReading] = useState(false)
  const [controlEnabled, setControlEnabled] = useState(isGaliaControlEnabled)
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState('')
  const [result, setResult] = useState(null)
  const [types, setTypes] = useState([])
  const [section, setSection] = useState('galia')
  const [excelRows, setExcelRows] = useState([])
  const [excelBusy, setExcelBusy] = useState(false)
  const [excelMessage, setExcelMessage] = useState('')
  const [excelFile, setExcelFile] = useState(null)
  const [decisionResult, setDecisionResult] = useState(null)
  const [existingLotAction, setExistingLotAction] = useState('skip')
  const [importProgress, setImportProgress] = useState(null)
  const [importReport, setImportReport] = useState(null)
  const currentRead = useRef(0)
  const imageInput = useRef(null)
  const dialog = useRef(null)

  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl) }, [imageUrl])
  useEffect(() => () => { currentRead.current++ }, [])
  useEffect(() => {
    if (result && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [result])

  async function confirmScan(result) {
    if (!result || result.status !== 'OK' || !onReady) return
    const payload = {
      pnGalia: result.pn, quantite: result.quantity, ...result.type,
      numeroContenant: result.container, repriseLotId: result.resumeId,
    }
    dialog.current?.close()
    setChecking(true)
    try {
      const opened = await onReady(payload)
      if (!opened) setMessage('Impossible d’ouvrir le scan. Vérifiez le message d’erreur puis réessayez.')
    } finally { setChecking(false) }
  }

  async function completeVerification(detected) {
    const validation = await validateGalia(detected, douchageApi)
    setTypes(validation.types || [])
    const outcome = await verifyGaliaUniqueness(detected, validation, douchageApi)
    if (outcome.status === 'OK' && onReady) {
      setResult(null)
      await confirmScan(outcome)
    } else if (outcome.status === 'OK') {
      setMessage('GALIA conforme. Le démarrage du douchage est réservé aux utilisateurs autorisés.')
    } else {
      setResult(outcome)
    }
  }

  async function loadImage(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const readId = ++currentRead.current
    setImageUrl(URL.createObjectURL(file))
    setValues(emptyValues)
    setTypes([])
    setCandidates({})
    setResult(null)
    setMessage('')
    setReading(true)
    try {
      const found = classifyGaliaCodes(await readGaliaImage(file))
      if (readId !== currentRead.current) return
      setCandidates(found)
      const detected = { pn: found.pn.length === 1 ? found.pn[0] : '', quantity: found.quantity.length === 1 ? found.quantity[0] : '',
        container: found.container.length === 1 ? found.container[0] : '', typeIndex: '' }
      setValues(detected)
      if (!found.pn.length || !found.quantity.length || !found.container.length) {
        setMessage('Certains codes n’ont pas pu être lus. Vérifiez la photo ou saisissez les valeurs manquantes.')
        if (controlEnabled) setResult({ status: 'INCOMPLET', issues: ['Vérifiez que les codes P, Q et S/M sont visibles et nets sur la photo.', 'Saisissez les valeurs non lues, puis relancez la vérification.'] })
      } else if (Object.values(found).some(items => items.length > 1)) {
        setMessage('Plusieurs codes correspondent : choisissez les valeurs de cette étiquette.')
        if (controlEnabled) setResult({ status: 'INCOMPLET', issues: ['Plusieurs codes ont été détectés.', 'Choisissez les valeurs de cette étiquette, puis relancez la vérification.'] })
      } else if (controlEnabled) {
        await completeVerification(detected)
      } else {
        setMessage('Codes lus depuis l’image. Contrôle de saisie désactivé : aucune vérification GALIA effectuée.')
      }
    } catch (error) {
      if (readId === currentRead.current) setMessage(error.message || 'Image illisible. Essayez une photo plus nette.')
    } finally {
      if (readId === currentRead.current) setReading(false)
      event.target.value = ''
    }
  }

  async function verify(event) {
    event.preventDefault()
    if (!controlEnabled) {
      setResult(null)
      setMessage('Contrôle désactivé : les codes P, Q et S/M ne sont pas vérifiés.')
      return
    }
    setMessage('')
    setChecking(true)
    try {
      await completeVerification(values)
    } finally {
      setChecking(false)
    }
  }

  function update(key, value) {
    setValues(previous => ({ ...previous, [key]: value, ...(key === 'pn' ? { typeIndex: '' } : {}) }))
    if (key === 'pn') setTypes([])
    setResult(null)
    setMessage('')
  }

  async function recordExcelDecision(decision) {
    if (!excelFile || !excelRows.length) return
    setExcelBusy(true)
    try {
      const saved = await saveGaliaExcelDecision(excelFile, decision, excelRows)
      setDecisionResult(saved)
    } catch (error) {
      setExcelMessage(error.message || 'Impossible d’enregistrer la décision dans le fichier Excel.')
    } finally {
      setExcelBusy(false)
    }
  }

  async function importLotsIntoApplication() {
    if (!excelRows.length) return
    const sheets = new Set(excelRows.map(row => row.sheet))
    const mode = existingLotAction === 'reuse' ? 'reprendre les contenants existants' : 'ignorer les contenants existants'
    if (!(await confirmAction(`Importer ${sheets.size} feuille(s) en un lot par feuille ? Action : ${mode}. Les coiffes déjà présentes seront conservées sans doublon.`))) return
    const groups = new Map()
    for (const row of excelRows) {
      if (!groups.has(row.sheet)) groups.set(row.sheet, { lot: null, coiffes: [] })
      const group = groups.get(row.sheet)
      if (row.kind === 'Lot') group.lot = row
      if (row.kind === 'Coiffe') group.coiffes.push(row)
    }

    setExcelBusy(true)
    setImportProgress({ created: 0, resumed: 0, skipped: 0, scanned: 0, current: 0, total: groups.size })
    setImportReport(null)
    const report = { created: 0, resumed: 0, skipped: 0, scanned: 0, duplicates: 0, errors: [] }
    let index = 0
    try {
      for (const [sheet, group] of groups) {
        index++
        setImportProgress({ ...report, current: index, total: groups.size })
        const lotRow = group.lot
        if (!lotRow?.pn || !lotRow.quantity || !lotRow.container) {
          report.skipped++
          report.errors.push(`${sheet}: lot P/Q/S/M incomplet.`)
          continue
        }
        const quantity = Number(String(lotRow.quantity).replace(/^Q/i, '').trim())
        if (!Number.isInteger(quantity) || quantity < 1) {
          report.skipped++
          report.errors.push(`${sheet}: quantité invalide.`)
          continue
        }
        let preparation
        try {
          preparation = await douchageApi.prepare(lotRow.pn)
        } catch (error) {
          report.skipped++
          report.errors.push(`${sheet}: ${error.response?.data?.error || error.message}`)
          continue
        }
        if (preparation.types.length !== 1) {
          report.skipped++
          report.errors.push(`${sheet}: choisissez manuellement sa correspondance dans le catalogue.`)
          continue
        }
        const type = preparation.types[0]
        let lot
        try {
          const resolved = await douchageApi.contenant(preparation.pnGalia, lotRow.container)
          if (resolved.lotAReprendre) {
            if (existingLotAction === 'reuse') {
              lot = await douchageApi.resumeLot(resolved.lotAReprendre.id)
              report.resumed++
            } else {
              report.skipped++
              continue
            }
          } else {
            lot = await douchageApi.startLot({
              pnGalia: preparation.pnGalia,
              quantite: quantity,
              projet: type.projet,
              ligne: type.ligne || 'Sans ligne',
              version: type.version || 'Sans version',
              repriseLotId: null,
              numeroContenant: resolved.numeroContenant,
            })
            report.created++
          }
        } catch (error) {
          report.skipped++
          report.errors.push(`${sheet}: ${error.response?.data?.error || error.message}`)
          continue
        }

        for (const coiffe of group.coiffes) {
          if (!coiffe.coiffe) continue
          try {
            const scanResult = await douchageApi.scan(lot, coiffe.coiffe, false)
            if (scanResult.doublon) report.duplicates++
            else report.scanned++
          } catch (error) {
            if (!String(error.response?.data?.error || error.message).includes('doublon')) {
              report.errors.push(`${sheet}: scan ${coiffe.coiffe} refusé.`)
            }
          }
        }
      }
      setImportReport(report)
      setDecisionResult({ stampedName: 'Lots et coiffes importés dans la base', now: new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' }), validated: true, importReport: report })
    } finally {
      setExcelBusy(false)
    }
  }

  async function importExcel(event) {
    const file = event.target.files?.[0]
    if (!file) return
    setExcelBusy(true)
    setExcelMessage('')
    setExcelRows([])
    setExcelFile(file)
    try {
      const sourceRows = await readGaliaExcel(file)
      const diagnosed = []
      for (const row of sourceRows) {
        if (row.pn || row.quantity || row.container) {
          const outcome = await validateGalia({ pn: row.pn, quantity: row.quantity, container: row.container, typeIndex: '' }, douchageApi)
          diagnosed.push({ ...row, kind: 'Lot', status: outcome.status, details: outcome.status === 'OK'
            ? `${outcome.type.projet} / ${outcome.type.ligne || 'Sans ligne'} / ${outcome.type.version || 'Sans version'} ; Q${outcome.quantity} ; ${outcome.container}`
            : outcome.issues?.join(' ') || 'Contrôle NOK.' })
        } else {
          const status = row.coiffe.length >= 18 ? 'OK' : 'NOK'
          diagnosed.push({ ...row, kind: 'Coiffe', status, details: status === 'OK'
            ? 'Scan brut suffisamment complet pour être analysé.'
            : 'Scan brut incomplet ou illisible : vérifiez le code pièce.' })
        }
      }
      setExcelRows(diagnosed)
      setExcelMessage(`${diagnosed.length} ligne(s) analysée(s). Aucun lot ni coiffe n’a été importé.`)
    } catch (error) {
      setExcelMessage(error.response?.data?.error || error.message || 'Import impossible.')
    } finally {
      setExcelBusy(false)
      event.target.value = ''
    }
  }

  return <section className="douchage-simulator">
    <div className="douchage-simulator-heading">
      <div>
        <span className="douchage-simulator-eyebrow">Contrôle préparatoire</span>
        <h3>Paramétrage</h3>
      </div>
      <div className="douchage-simulator-sections" role="tablist" aria-label="Sections du paramétrage">
        <button type="button" role="tab" aria-selected={section === 'galia'} className={section === 'galia' ? 'active' : ''} onClick={() => setSection('galia')}>
          <span>1</span> Paramétrage GALIA
        </button>
        <button type="button" role="tab" aria-selected={section === 'excel'} className={section === 'excel' ? 'active' : ''} onClick={() => setSection('excel')}>
          <span>2</span> Lots / coiffes Excel
        </button>
      </div>
    </div>
    {section === 'galia' && <div className="douchage-simulator-layout">
      <div className="douchage-simulator-panel douchage-simulator-image-panel">
        <div className="douchage-simulator-panel-heading">
          <span className="douchage-simulator-step">Étape 1</span>
          <h4>Photo de l’étiquette</h4>
        </div>
        <div className="douchage-simulator-image">
          <button type="button" className="galia-upload-button" disabled={reading || checking} onClick={() => imageInput.current?.click()}>
            <span className="galia-upload-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" />
              </svg>
            </span>
            <span>{imageUrl ? 'Changer l’image' : 'Importer une image'}<small>Photo de l’étiquette GALIA</small></span>
          </button>
          <input ref={imageInput} id="galia-simulator-image" className="douchage-simulator-file" type="file" accept="image/*" disabled={reading || checking} onChange={loadImage} />
          {imageUrl ? <img src={imageUrl} alt="Étiquette GALIA importée" /> : <div className="douchage-simulator-dropzone">Importer une photo nette des codes P, Q et S/M</div>}
        </div>
      </div>
      <form className="douchage-simulator-panel douchage-simulator-form" onSubmit={verify}>
        <div className="douchage-simulator-panel-heading">
          <span className="douchage-simulator-step">Étape 2</span>
          <h4>Vérification des codes</h4>
        </div>
        <div className={`douchage-control-switch-card ${controlEnabled ? 'enabled' : 'disabled'}`}>
          <div><strong>Contrôle de saisie</strong><span>{controlEnabled ? 'Activé : les trois codes sont vérifiés.' : 'Désactivé : aucune vérification des trois codes.'}</span></div>
          <button type="button" className="douchage-control-switch" role="switch" aria-checked={controlEnabled}
            aria-label="Contrôle de saisie des codes P, Q et S/M" disabled={reading || checking}
            onClick={() => { setGaliaControlEnabled(!controlEnabled); setControlEnabled(!controlEnabled); setResult(null); setTypes([]); setMessage('') }}>
            <span className="douchage-control-switch-thumb" aria-hidden="true" />
            <span className="douchage-control-switch-text">{controlEnabled ? 'ON' : 'OFF'}</span>
          </button>
        </div>
        {Object.keys(labels).map(key => <label key={key}>{labels[key]}
          <input className="form-input" value={values[key]} maxLength={128} disabled={reading || checking}
            onChange={event => update(key, event.target.value)} list={`galia-candidates-${key}`} autoComplete="off" />
          {controlEnabled && <small>{key === 'pn' ? 'P + 12 à 20 lettres ou chiffres' : key === 'quantity' ? 'Q + 1 à 3 chiffres' : '10 caractères maximum'}</small>}
          <datalist id={`galia-candidates-${key}`}>{(candidates[key] || []).map(code => <option key={code} value={code} />)}</datalist>
        </label>)}
        {controlEnabled && types.length > 1 && <label>Correspondance
          <select className="form-select" value={values.typeIndex} onChange={event => update('typeIndex', event.target.value)}>
            <option value="">Choisir le type</option>
            {types.map((type, index) => <option key={`${type.projet}-${type.ligne}-${type.version}`} value={String(index)}>{type.projet} / {type.ligne || 'Sans ligne'} / {type.version || 'Sans version'}</option>)}
          </select>
        </label>}
        {reading && <p role="status">Lecture de l’image…</p>}
        {message && <p className="douchage-notice" role="status">{message}</p>}
        {controlEnabled && <button type="submit" className="btn btn-primary douchage-simulator-submit" disabled={reading || checking}>{checking ? 'Vérification…' : 'Vérifier la GALIA'}</button>}
      </form>
    </div>}
    {section === 'excel' && <div className="douchage-simulator-excel">
      <div className="douchage-simulator-excel-heading">
        <div>
          <span className="douchage-simulator-step">Import diagnostique</span>
          <h4>Lots ou coiffes depuis Excel</h4>
        </div>
        <p>Analysez vos lots ou coiffes avant de choisir les données à importer.</p>
      </div>
      <div className="excel-column-guide"><strong>Colonnes reconnues</strong>
        <div>{['PN GALIA', 'Quantité Q', 'Contenant S/M', 'Scan brut / Coiffe', 'Projet', 'Ligne', 'Version'].map(name => <span key={name}>{name}</span>)}</div>
      </div>
      <label className="galia-upload-button excel-upload-button" htmlFor="galia-simulator-excel">
        <span className="galia-upload-icon" aria-hidden="true">↑</span>
        <span>Choisir un fichier Excel<small>Importer un fichier .xlsx pour analyse</small></span>
      </label>
      <input id="galia-simulator-excel" className="douchage-simulator-file" type="file" accept=".xlsx" disabled={excelBusy} onChange={importExcel} />
      {excelBusy && <p role="status">Analyse du fichier…</p>}
      {excelMessage && <p className="douchage-notice" role="status">{excelMessage}</p>}
      {excelRows.length > 0 && <>
      <div className="douchage-simulator-import-options">
        <fieldset>
          <legend>Contenants déjà enregistrés</legend>
          <label><input type="radio" name="existing-lot-action" value="skip" checked={existingLotAction === 'skip'} onChange={() => setExistingLotAction('skip')} /> Ignorer ces lots</label>
          <label><input type="radio" name="existing-lot-action" value="reuse" checked={existingLotAction === 'reuse'} onChange={() => setExistingLotAction('reuse')} /> Reprendre le lot existant</label>
        </fieldset>
      </div>
      {importProgress && <p role="status">Import : {importProgress.current} / {importProgress.total} feuilles — {importProgress.created} créés — {importProgress.resumed} repris — {importProgress.scanned} coiffes analysées.</p>}
      {importReport && <p className="douchage-notice">Résumé : {importReport.created} lots créés, {importReport.resumed} lots repris, {importReport.skipped} ignorés, {importReport.scanned} coiffes ajoutées, {importReport.duplicates} déjà présentes, {importReport.errors.length} erreur(s).</p>}
      <div className="douchage-simulator-validation-actions">
        <button type="button" className="btn btn-primary" disabled={excelBusy} onClick={importLotsIntoApplication}>Importer dans les lots</button>
        <button type="button" className="btn btn-danger" disabled={excelBusy} onClick={() => recordExcelDecision('NON_VALIDER')}>Ne pas importer</button>
      </div>
      <div className="table-wrapper"><table className="data-table douchage-simulator-excel-table">
        <thead><tr><th>Feuille</th><th>Ligne</th><th>Type</th><th>Valeurs</th><th>Résultat</th><th>Détail / Correctif</th></tr></thead>
        <tbody>{excelRows.map((row, index) => <tr key={`${row.sheet}-${row.line}-${index}`}>
          <td>{row.sheet}</td><td>{row.line}</td><td>{row.kind}</td>
          <td>{row.pn || row.coiffe || '—'}{row.quantity ? ` / ${row.quantity}` : ''}{row.container ? ` / ${row.container}` : ''}</td>
          <td><span className={`douchage-badge ${row.status === 'OK' ? 'ok' : 'nok'}`}>{row.status}</span></td>
          <td>{row.details}</td>
        </tr>)}</tbody>
      </table></div>
      </>}
    </div>}
    {decisionResult && <dialog open className="douchage-simulator-dialog douchage-simulator-success" aria-labelledby="excel-success-title">
      <header className="ok"><h3 id="excel-success-title">Import terminé</h3></header>
      <div className="douchage-simulator-result">
        <p><strong>{decisionResult.importReport ? 'IMPORT RÉALISÉ' : decisionResult.validated ? 'VALIDÉ' : 'NON VALIDÉ'}</strong></p>
        <p>Date et heure : <strong>{decisionResult.now}</strong></p>
        {decisionResult.importReport && <>
          <p>Lots créés : <strong>{decisionResult.importReport.created}</strong></p>
          <p>Lots repris : <strong>{decisionResult.importReport.resumed}</strong></p>
          <p>Lots ignorés : <strong>{decisionResult.importReport.skipped}</strong></p>
          <p>Coiffes ajoutées : <strong>{decisionResult.importReport.scanned}</strong></p>
          <p>Coiffes déjà présentes : <strong>{decisionResult.importReport.duplicates}</strong></p>
        </>}
        {!decisionResult.importReport && <p>Fichier téléchargé : <strong>{decisionResult.stampedName}</strong></p>}
      </div>
      <footer><button type="button" className="btn btn-primary" onClick={() => setDecisionResult(null)}>Fermer</button></footer>
    </dialog>}
    {result && <dialog ref={dialog} className="douchage-simulator-dialog" onClose={() => setResult(null)} aria-labelledby="galia-result-title">
      <header className={result.status === 'OK' ? 'ok' : 'nok'}>
        <h3 id="galia-result-title">{result.status === 'OK' ? 'GALIA conforme' : result.status === 'NOK' ? 'GALIA non conforme' : 'Vérification à compléter'}</h3>
      </header>
      <div className="douchage-simulator-result">
        {result.status === 'OK' ? <>
          <dl>
            <dt>PN GALIA</dt><dd>{result.pn}</dd><dt>Projet</dt><dd>{result.type.projet}</dd>
            <dt>Ligne</dt><dd>{result.type.ligne || 'Sans ligne'}</dd><dt>Version</dt><dd>{result.type.version || 'Sans version'}</dd>
            <dt>Quantité</dt><dd>{result.quantity}</dd><dt>Contenant S/M</dt><dd>{result.container}</dd>
          </dl>
          {result.resumed && <p>Lot existant : la progression sera conservée.</p>}
        </> : <ol>{(result.issues || []).map((issue, index) => <li key={index}>{issue}</li>)}</ol>}
      </div>
      <footer>
        <button type="button" className="btn btn-outline" onClick={() => dialog.current?.close()}>Fermer</button>
      </footer>
    </dialog>}
  </section>
}
