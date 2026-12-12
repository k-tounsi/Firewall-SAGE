export { validScanRules } from '../utils/scanRules'

export const emptyScanRule = () => ({ length: null, prefix: '', suffix: '', uniqueFrom: null, uniqueTo: null,
  fixedPosition: null, fixedValue: '', fixedPart: '', allowDuplicates: false })

export default function ScanRulesEditor({ rules, onChange, disabled }) {
  const update = (index, patch) => onChange(rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule))
  return <div className="scan-rules-editor">
    <label>Nombre de champs à scanner (Délibéra OK / NOK)
      <select className="form-input" aria-label="Nombre de champs à scanner" value={rules.length} disabled={disabled}
        onChange={e => onChange(Array.from({ length: Number(e.target.value) }, (_, i) => rules[i] || emptyScanRule()))}>
        {[1, 2, 3].map(n => <option key={n} value={n}>{n} champ{n > 1 ? 's' : ''}</option>)}
      </select>
    </label>
    <p className="project-help">Tous les champs configurés sont obligatoires. Le code 1 identifie la pièce ; les autres sont conservés avec elle.</p>
    {rules.map((rule, i) => <fieldset key={i} style={{ padding: 14, marginTop: 14, border: '1px solid #cbd5e1', borderRadius: 10 }}>
      <legend>Code {i + 1}{i === 0 ? ' — pièce principale' : ' — complémentaire'}</legend>
      <label>Nombre de caractères
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-icon" aria-label={`Diminuer longueur code ${i + 1}`} disabled={disabled || rule.length === 1}
            onClick={() => update(i, { length: Math.max(1, (rule.length ?? 26) - 1) })}>−</button>
          <input className="form-input" type="number" min="1" max="100" aria-label={`Longueur code ${i + 1}`}
            value={rule.length ?? ''} disabled={disabled}
            onChange={e => update(i, { length: e.target.value === '' ? null : Number(e.target.value) })} />
          <button type="button" className="btn-icon" aria-label={`Augmenter longueur code ${i + 1}`} disabled={disabled || rule.length === 100}
            onClick={() => update(i, { length: Math.min(100, (rule.length ?? 26) + 1) })}>+</button>
        </div>
      </label>
      <label>Commence par
        <input className="form-input" aria-label={`Début code ${i + 1}`} value={rule.prefix} maxLength={100} disabled={disabled}
          onChange={e => update(i, { prefix: e.target.value })} placeholder="Exemple : 098 ou AB" />
      </label>
      <label>Finit par
        <input className="form-input" aria-label={`Fin code ${i + 1}`} value={rule.suffix} maxLength={100} disabled={disabled}
          onChange={e => update(i, { suffix: e.target.value })} placeholder="Exemple : 26 ou XY" />
      </label>
      <label>Segment fixe (importe ou dans le code)
        <input className="form-input" aria-label={`Segment fixe code ${i + 1}`} value={rule.fixedValue ?? rule.fixedPart ?? ''} maxLength={100} disabled={disabled}
          onChange={e => update(i, { fixedValue: e.target.value, fixedPart: '',
            fixedPosition: rule.fixedPosition ?? (rule.fixedPart ? 1 : null) })} placeholder="Exemple : 687 WR8DH01LT32" />
      </label>
      <label>Position du segment fixe (caractère de début, à partir de 1)
        <input className="form-input" type="number" min="1" max="100"
          aria-label={`Position segment fixe code ${i + 1}`} value={rule.fixedPosition ?? (rule.fixedPart ? 1 : '')} disabled={disabled}
          onChange={e => update(i, { fixedPosition: e.target.value === '' ? null : Number(e.target.value),
            fixedValue: rule.fixedValue ?? rule.fixedPart ?? '', fixedPart: '' })} placeholder="Vide = contrôle désactivé" />
      </label>
      <div>Partie à rendre unique (positions inclusives)
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="form-input" type="number" min="1" max="100" aria-label={`Début partie unique code ${i + 1}`}
            value={rule.uniqueFrom ?? ''} disabled={disabled} placeholder="Début"
            onChange={e => update(i, { uniqueFrom: e.target.value === '' ? null : Number(e.target.value) })} />
          <input className="form-input" type="number" min="1" max="100" aria-label={`Fin partie unique code ${i + 1}`}
            value={rule.uniqueTo ?? ''} disabled={disabled} placeholder="Fin"
            onChange={e => update(i, { uniqueTo: e.target.value === '' ? null : Number(e.target.value) })} />
        </div>
      </div>
      {i > 0 && <label>
        <input type="checkbox" aria-label={`Autoriser les doublons code ${i + 1}`}
          checked={rule.allowDuplicates === true} disabled={disabled}
          onChange={e => update(i, { allowDuplicates: e.target.checked })} />
        {' '}Autoriser les doublons pour le code {i + 1}
      </label>}
    </fieldset>)}
    <p className="project-help">Positions à partir de 1. Pour les anciennes règles, une fin vide signifie jusqu’à la fin du code.</p>
  </div>
}
