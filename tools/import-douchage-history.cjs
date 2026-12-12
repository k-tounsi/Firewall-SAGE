const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const XLSX = require('../frontend/node_modules/xlsx')

const FILES = [
  'BACKLOGE 7112026.xlsx',
  'EXPORT AUDI 41126.xlsx',
  'BACKLOGE 51126.xlsx',
  'BAKLOGE 24102026.xlsx',
  'EXPORT1141102026.xlsx',
  'Copy of EXPORT1111102026.xlsx',
]
const ACTOR = 'IMPORT_EXCEL_DATE_PIECE'
const text = value => String(value ?? '').trim()
const literal = value => value == null ? 'NULL' : "'" + String(value).replaceAll("'", "''") + "'"

function barcodeDate(raw) {
  if (raw.length < 18 || !/\d{6}$/.test(raw)) return null
  const suffix = raw.slice(-6)
  const day = Number(suffix.slice(0, 2))
  const month = Number(suffix.slice(2, 4))
  const year = 2000 + Number(suffix.slice(4))
  const value = new Date(Date.UTC(year, month - 1, day))
  if (value.getUTCFullYear() !== year || value.getUTCMonth() !== month - 1 || value.getUTCDate() !== day) return null
  return value.toISOString().slice(0, 10)
}

function parseSheet(rows, source) {
  const result = { ...source, pn: null, quantity: null, contenant: null, rows: [], rejected: [], warnings: [] }
  const pnRow = rows.find(row => text(row[0]).toUpperCase() === 'PN GALIA')
  const quantityRow = rows.find(row => text(row[0]).toUpperCase() === 'GALIA')
  const numbered = rows.flatMap((row, index) =>
    /^\d+$/.test(text(row[0])) && text(row[1]) ? [{ row: index + 1, raw: text(row[1]), excelResult: text(row[3]) }] : [])
  if (!numbered.length) return { ...result, state: 'EMPTY' }
  const fail = reason => ({ ...result, state: 'REJECTED_SHEET', reason, sourceRows: numbered.length })
  result.pn = text(pnRow?.[1]).toUpperCase()
  if (!/^P[A-Z0-9]{12,127}$/.test(result.pn)) return fail('PN invalide : aucune correction automatique.')
  const quantityText = text(quantityRow?.[1])
  if (!/^[QA]?[1-9]\d*$/i.test(quantityText)) return fail('Quantite GALIA absente ou invalide.')
  result.quantity = Number(quantityText.replace(/^[QA]/i, ''))
  if (!Number.isSafeInteger(result.quantity) || result.quantity > 2147483647) return fail('Quantite hors limites.')
  const computed = text(quantityRow?.[2])
  if (computed && Number(computed) !== result.quantity) return fail('Quantite brute et quantite calculee differentes.')
  const containingRow = rows.find(row => /^N[°ºO]?\s*GALIA$/i.test(text(row[0])))
  if (containingRow && text(containingRow[1])) {
    result.contenant = text(containingRow[1]).toUpperCase()
    if (!/^S[A-Z0-9]{1,127}$/.test(result.contenant)) return fail('Numero GALIA invalide : aucune correction automatique.')
  }
  const unique = new Set()
  for (const scan of numbered) {
    const date = barcodeDate(scan.raw)
    if (scan.raw.length > 512 || !date) {
      result.rejected.push({ ...scan, reason: 'Date code-barres absente/invalide ou scan trop long.' })
      continue
    }
    const champ = scan.raw.slice(0, 12).toUpperCase()
    const matching = champ === result.pn.slice(1, 13)
    const expected = matching ? 'OK' : 'NOK'
    if (scan.excelResult && scan.excelResult.toUpperCase() !== expected) {
      result.rejected.push({ ...scan, reason: 'Resultat Excel incompatible avec la comparaison PN : verification manuelle.' })
      continue
    }
    const duplicate = unique.has(scan.raw.toUpperCase())
    unique.add(scan.raw.toUpperCase())
    result.rows.push({ ...scan, champ, date, matching, duplicate })
  }
  result.sourceRows = numbered.length
  if (!numbered.length) return { ...result, state: 'EMPTY' }
  if (!result.rows.length) return fail('Aucun scan avec date exploitable.')
  if (result.rows.filter(row => row.matching && !row.duplicate).length > result.quantity) {
    return fail('Nombre de pieces OK uniques superieur a Q : lot a verifier, non importe.')
  }
  if (result.rejected.length) result.warnings.push('Lignes sans date fiable ou resultat coherent exclues et conservees dans le rapport.')
  result.state = 'READY'
  return result
}

function prepare(directory) {
  return FILES.map(filename => {
    const bytes = fs.readFileSync(path.join(directory, filename))
    if (bytes.length > 20 * 1024 * 1024) throw new Error(filename + ' : fichier de plus de 20 Mo.')
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    const workbook = XLSX.read(bytes, { type: 'buffer' })
    return {
      filename, hash,
      sheets: workbook.SheetNames.map((name, index) => parseSheet(
        XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '', blankrows: true }),
        { filename, hash, sheet: name, index },
      )),
    }
  })
}

function sheetSql(sheet) {
  const note = [sheet.reason, ...sheet.warnings].filter(Boolean).join(' ')
  const ready = sheet.state === 'READY'
  const dates = sheet.rows.map(row => row.date).sort()
  const candidates = sheet.rows.map(row =>
    `SELECT ${literal(row.raw)} SCAN_VALUE, ${literal(row.champ)} CHAMP, DATE ${literal(row.date)} PIECE_DATE, ${row.matching ? 1 : 0} IS_MATCH FROM DUAL`).join('\nUNION ALL\n')
  const marker = `IMPORT|${sheet.hash}|${sheet.index}|`
  return `
DECLARE
  v_seen NUMBER; v_ref NUMBER; v_pn VARCHAR2(128); v_lot NUMBER;
  v_count NUMBER := 0; v_dup NUMBER := 0; v_ok NUMBER := 0;
  v_existing NUMBER; v_container NUMBER; v_total NUMBER := 0;
  v_rejected NUMBER := ${ready ? sheet.rejected.length : sheet.sourceRows || 0};
  v_state VARCHAR2(40) := ${literal(sheet.state)};
  v_note VARCHAR2(2000) := ${literal(note || null)};
BEGIN
  SELECT COUNT(*) INTO v_seen FROM SYSTEM.DOUCHAGE_EXCEL_IMPORTS
    WHERE FILE_SHA256=${literal(sheet.hash)} AND SHEET_INDEX=${sheet.index};
  IF v_seen > 0 THEN
    DBMS_OUTPUT.PUT_LINE(${literal(marker + 'ALREADY_IMPORTED')});
    RETURN;
  END IF;
  ${ready ? `
  BEGIN
    SELECT ID, PN_GALIA INTO v_ref, v_pn FROM SYSTEM.DOUCHAGE_REFERENCES
      WHERE UPPER(CHAMP_TRAVAIL)=${literal(sheet.pn.slice(1, 13))} FOR UPDATE;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    INSERT INTO SYSTEM.DOUCHAGE_REFERENCES(PN_GALIA,CHAMP_TRAVAIL,QUANTITE,ACTIVE)
      VALUES(${literal(sheet.pn)},${literal(sheet.pn.slice(1, 13))},${sheet.quantity},1)
      RETURNING ID, PN_GALIA INTO v_ref, v_pn;
  END;
  IF UPPER(v_pn) <> ${literal(sheet.pn)} THEN
    v_state := 'REFERENCE_CONFLICT';
    v_rejected := ${sheet.sourceRows};
    v_note := 'Champ de travail partage avec un autre PN : aucune modification.';
  ELSE
    SELECT COUNT(*) INTO v_container FROM SYSTEM.DOUCHAGE_LOTS
      WHERE NUMERO_CONTENANT=${literal(sheet.contenant)};
    FOR r IN (${candidates}) LOOP
      SELECT COUNT(*) INTO v_existing FROM SYSTEM.DOUCHAGE_SCANS
        WHERE REFERENCE_ID=v_ref AND UPPER(SCAN_BRUT)=UPPER(r.SCAN_VALUE);
      IF v_existing > 0 THEN
        v_dup := v_dup + 1;
      ELSIF v_container = 0 THEN
        IF v_lot IS NULL THEN
          INSERT INTO SYSTEM.DOUCHAGE_LOTS(REFERENCE_ID,QUANTITE,OPERATEUR,CREATED_AT,NUMERO_CONTENANT,STATUT)
            VALUES(v_ref,${sheet.quantity},${literal(ACTOR)},TIMESTAMP ${literal(dates[0] + ' 00:00:00')},${literal(sheet.contenant)},'INCOMPLET')
            RETURNING ID INTO v_lot;
        END IF;
        INSERT INTO SYSTEM.DOUCHAGE_SCANS
          (REFERENCE_ID,LOT_ID,PN_GALIA,SCAN_BRUT,CHAMP_TRAVAIL,RESULTAT,DATE_SCAN,DATE_PIECE,OPERATEUR)
          VALUES(v_ref,v_lot,v_pn,r.SCAN_VALUE,r.CHAMP,
            CASE WHEN r.IS_MATCH=1 THEN 'OK'
              WHEN EXISTS (SELECT 1 FROM SYSTEM.DOUCHAGE_REFERENCES ref2 WHERE UPPER(ref2.CHAMP_TRAVAIL)=r.CHAMP AND ref2.ID<>v_ref)
              THEN 'MELANGE' ELSE 'NOK' END,
            CAST(r.PIECE_DATE AS TIMESTAMP),r.PIECE_DATE,${literal(ACTOR)});
        v_count := v_count + 1;
        v_ok := v_ok + r.IS_MATCH;
      END IF;
      v_total := v_total + 1;
    END LOOP;
    IF v_container > 0 AND v_dup < v_total THEN
      v_state := 'CONTENANT_CONFLICT';
      v_rejected := ${sheet.sourceRows} - v_dup;
      v_note := 'Contenant deja utilise avec des scans differents : aucune fusion.';
    ELSIF v_count = 0 THEN
      v_state := 'DUPLICATE_SHEET';
    ELSIF v_ok = ${sheet.quantity} AND ${sheet.rejected.length} = 0 THEN
      UPDATE SYSTEM.DOUCHAGE_LOTS SET STATUT='TERMINE' WHERE ID=v_lot;
      v_state := 'COMPLETE';
    ELSE
      v_state := 'INCOMPLETE';
    END IF;
  END IF;` : ''}
  INSERT INTO SYSTEM.DOUCHAGE_EXCEL_IMPORTS
    (FILE_SHA256,FILENAME,SHEET_INDEX,SHEET_NAME,LOT_ID,SOURCE_ROWS,IMPORTED_ROWS,DUPLICATE_ROWS,
     REJECTED_ROWS,QUANTITE,STATUS,NOTE,DATE_POLICY)
    VALUES(${literal(sheet.hash)},${literal(sheet.filename)},${sheet.index},${literal(sheet.sheet)},v_lot,
      ${sheet.sourceRows || 0},v_count,v_dup,v_rejected,${sheet.quantity ?? 'NULL'},v_state,v_note,'BARCODE_DATE_NO_CONTROL_TIME');
  DBMS_OUTPUT.PUT_LINE(${literal(marker)} || v_state || '|' || NVL(TO_CHAR(v_lot),'') || '|' || v_count || '|' || v_dup);
END;
/
`
}

function generateSql(workbooks, commit = false) {
  return `WHENEVER OSERROR EXIT FAILURE ROLLBACK
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK
SET DEFINE OFF
SET SERVEROUTPUT ON SIZE UNLIMITED
SET FEEDBACK OFF
SET HEADING OFF
SET PAGESIZE 0
SET LINESIZE 32767
ALTER SESSION SET NLS_DATE_FORMAT='YYYY-MM-DD';
DECLARE v_count NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_count FROM ALL_TABLES WHERE OWNER='SYSTEM' AND TABLE_NAME='DOUCHAGE_EXCEL_IMPORTS';
  IF v_count=0 THEN
    EXECUTE IMMEDIATE 'CREATE TABLE SYSTEM.DOUCHAGE_EXCEL_IMPORTS (
      FILE_SHA256 VARCHAR2(64 CHAR) NOT NULL, FILENAME VARCHAR2(256 CHAR) NOT NULL,
      SHEET_INDEX NUMBER NOT NULL, SHEET_NAME VARCHAR2(128 CHAR) NOT NULL,
      LOT_ID NUMBER REFERENCES SYSTEM.DOUCHAGE_LOTS(ID),
      SOURCE_ROWS NUMBER NOT NULL, IMPORTED_ROWS NUMBER NOT NULL, DUPLICATE_ROWS NUMBER NOT NULL,
      REJECTED_ROWS NUMBER NOT NULL, QUANTITE NUMBER, STATUS VARCHAR2(40 CHAR) NOT NULL,
      NOTE VARCHAR2(2000 CHAR), DATE_POLICY VARCHAR2(40 CHAR) NOT NULL,
      IMPORTED_AT TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      PRIMARY KEY(FILE_SHA256,SHEET_INDEX))';
  END IF;
END;
/
${workbooks.flatMap(workbook => workbook.sheets.map(sheetSql)).join('\n')}
SELECT 'TOTAL|' || COUNT(DISTINCT LOT_ID) || '|' || SUM(IMPORTED_ROWS) || '|' || SUM(DUPLICATE_ROWS)
  FROM SYSTEM.DOUCHAGE_EXCEL_IMPORTS;
${commit ? 'COMMIT;' : 'ROLLBACK;'}
PROMPT ${commit ? 'IMPORT_COMMITTED' : 'DRY_RUN_ROLLED_BACK'}
EXIT SUCCESS
`
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const directory = args[0]
  const output = args[1]
  if (!directory || !output || args.slice(2).some(arg => arg !== '--commit')) {
    throw new Error('Usage: node tools\\import-douchage-history.cjs <dossier Excel> <prefixe sortie> [--commit]')
  }
  const workbooks = prepare(directory)
  fs.writeFileSync(output + '.json', JSON.stringify({
    datePolicy: 'Date piece = suffixe ddMMyy. Date historique = ce jour a 00:00, heure du controle inconnue. Date lot = premiere date piece. Aucun operateur reel attribue.',
    workbooks,
  }, null, 2) + '\n')
  fs.writeFileSync(output + '.sql', generateSql(workbooks, args.includes('--commit')))
  console.log(JSON.stringify(workbooks.map(workbook => ({
    filename: workbook.filename,
    sheets: workbook.sheets.length,
    ready: workbook.sheets.filter(sheet => sheet.state === 'READY').length,
    rejected: workbook.sheets.filter(sheet => sheet.state === 'REJECTED_SHEET').map(sheet => ({ sheet: sheet.sheet, reason: sheet.reason })),
    invalidRows: workbook.sheets.reduce((sum, sheet) => sum + sheet.rejected.length, 0),
    scans: workbook.sheets.filter(sheet => sheet.state === 'READY').reduce((sum, sheet) => sum + sheet.rows.length, 0),
  })), null, 2))
}

module.exports = { barcodeDate, parseSheet, prepare, generateSql }
