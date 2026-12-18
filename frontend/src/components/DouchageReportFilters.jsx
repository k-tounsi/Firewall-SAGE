import { useEffect, useId, useRef, useState } from 'react'
import { changeReportProject, referencesForProject } from '../utils/douchageReportReferences.js'

function currentReportDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).reduce((parts, part) => {
    if (part.type !== 'literal') parts[part.type] = part.value
    return parts
  }, {})
}

function Icon({ name }) {
  const paths = {
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    chevron: <path d="m6 9 6 6 6-6" />,
    filter: <path d="M3 5h18l-7 8v6l-4 2v-8z" />,
    reset: <><path d="M3 10a9 9 0 1 1 2 8M3 4v6h6" /></>,
  }
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function SearchSelect({ label, placeholder, value, options, onChange }) {
  const id = useId()
  const root = useRef(null)
  const input = useRef(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const selected = options.find(option => option.value === value)
  const normalize = text => text.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const filtered = options.filter(option => normalize(option.label).includes(normalize(query.trim())))
  const choices = [{ value: '', label: placeholder }, ...filtered]
  useEffect(() => {
    if (open) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, id])
  useEffect(() => {
    const close = event => { if (!root.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  const choose = option => { onChange(option.value); setOpen(false); setQuery(''); input.current?.focus() }
  const show = () => { setQuery(''); setActive(0); setOpen(true) }
  return <div className="report-field report-select" ref={root} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <label htmlFor={id}>{label}</label>
    <div className="report-select-control">
      <Icon name="search" />
      <input id={id} ref={input} role="combobox" aria-expanded={open} aria-controls={`${id}-list`}
        aria-autocomplete="list" aria-activedescendant={open ? `${id}-option-${active}` : undefined}
        autoComplete="off" value={open ? query : selected?.label || ''} placeholder={open && selected ? selected.label : placeholder}
        onFocus={show} onClick={() => { if (!open) show() }}
        onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true) }}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); setOpen(false) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (!open) { show(); return }
            setActive(i => Math.max(0, Math.min(choices.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1))))
          }
          if (event.key === 'Enter' && open) { event.preventDefault(); choose(choices[active] || choices[0]) }
        }} />
      <button type="button" aria-label={`Ouvrir la liste ${label}`} tabIndex={-1} onMouseDown={event => event.preventDefault()}
        onClick={() => { if (open) setOpen(false); else { input.current?.focus(); show() } }}><Icon name="chevron" /></button>
    </div>
    {open && <div className="report-options" id={`${id}-list`} role="listbox" aria-label={label}>
      {choices.map((option, i) => <div key={option.value} id={`${id}-option-${i}`} role="option"
        aria-selected={value === option.value} className={active === i ? 'highlighted' : ''}
        onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => choose(option)}>
        {option.label}{value === option.value && <span aria-hidden="true">✓</span>}
      </div>)}
      {!filtered.length && <p>Aucun résultat pour cette recherche.</p>}
    </div>}
  </div>
}

export default function DouchageReportFilters({ filters, setFilters, onReset, projects, references, loading }) {
  const [period, setPeriod] = useState(filters.month ? 'month' : filters.date ? 'date' : 'all')
  const update = (key, value) => setFilters(previous => ({ ...previous, [key]: value }))
  const availableReferences = referencesForProject(references, filters.project)
  const changePeriod = value => {
    setPeriod(value)
    const today = currentReportDate()
    const month = `${today.year}-${today.month}`
    setFilters(previous => ({
      ...previous,
      date: value === 'date' ? previous.date || `${month}-${today.day}` : '',
      month: value === 'month' ? previous.month || month : '',
    }))
  }
  const allProjects = [...new Map([...projects, ...references.map(ref => ref.projet)]
    .filter(value => typeof value === 'string' && value.trim())
    .map(value => [value.trim().toLocaleUpperCase('fr'), value.trim()])).values()]
    .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
  return <>
    <div className="report-filter-box">
      <div className="report-filter-heading"><span className="report-filter-icon"><Icon name="filter" /></span>
        <div><h4>Filtres du reporting</h4><p>Les résultats s’actualisent automatiquement à chaque sélection.</p></div></div>
      <div className="report-filter-fields">
        <SearchSelect label="Projet" placeholder="Tous les projets" value={filters.project}
          options={allProjects.map(project => ({ value: project, label: project }))}
          onChange={value => setFilters(previous => changeReportProject(previous, value, references))} />
        <SearchSelect label="Référence GALIA" placeholder={filters.project ? 'Toutes les références du projet' : 'Toutes les références'} value={filters.referenceId}
          options={availableReferences.map(ref => ({ value: String(ref.id), label: `${ref.pnGalia}${ref.active ? '' : ' (archivée)'}` }))}
          onChange={value => update('referenceId', value)} />
        <div className="report-field report-period"><span id="report-period-label">Période</span>
          <div className="report-period-switch" role="group" aria-labelledby="report-period-label">
            {[['all', 'Toutes'], ['date', 'Jour'], ['month', 'Mois']].map(([key, label]) =>
              <button type="button" key={key} aria-pressed={period === key} onClick={() => changePeriod(key)}>{label}</button>)}
          </div>
          {period !== 'all' && <input type={period} aria-label={period === 'date' ? 'Jour du scan' : 'Mois du scan'}
            value={filters[period]} onChange={event => update(period, event.target.value)} />}
        </div>
      </div>
      <div className="report-filter-footer">
        <span role="status">{loading ? 'Actualisation des résultats…' : 'Actualisation automatique'}</span>
        <button type="button" className="report-reset" onClick={() => { setPeriod('all'); onReset() }}><Icon name="reset" /> Réinitialiser</button>
      </div>
    </div>
    <div className="report-applied" aria-label="Filtres appliqués">
      <strong>Vue actuelle</strong>
      <span>{filters.project || 'Tous les projets'}</span>
      <span>{references.find(ref => String(ref.id) === filters.referenceId)?.pnGalia || 'Toutes les références'}</span>
      <span>{filters.date || filters.month || 'Toutes les dates'}</span>
    </div>
  </>
}
