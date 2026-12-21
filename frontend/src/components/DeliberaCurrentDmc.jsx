import { useEffect, useState } from 'react'
import http, { unwrap } from '../utils/api.js'
import { currentDmcRows } from '../utils/deliberaDmc.js'

function tunisSlot() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map(part => [part.type, part.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) }
}

export default function DeliberaCurrentDmc({ scanType }) {
  const [state, setState] = useState({ rows: null, hour: tunisSlot().hour, error: false })

  useEffect(() => {
    if (!scanType?.projet || !scanType?.ligne) return
    let active = true
    let pending = false
    setState({ rows: null, hour: tunisSlot().hour, error: false })
    async function refresh() {
      if (pending) return
      pending = true
      const slot = tunisSlot()
      try {
        const response = unwrap(await http.get('/dmc/production', { params: { date: slot.date }, timeout: 55000 }))
        if (active) setState({ rows: currentDmcRows(response?.production, scanType, slot.hour), hour: slot.hour, error: false })
      } catch {
        if (active) setState(previous => ({ ...previous, hour: slot.hour, error: true }))
      } finally { pending = false }
    }
    refresh()
    const timer = window.setInterval(refresh, 10000)
    return () => { active = false; window.clearInterval(timer) }
  }, [scanType?.projet, scanType?.ligne])

  const hour = state.hour
  return <section className="delibera-current-dmc" aria-label="Production DMC du créneau actuel">
    <div className="delibera-current-dmc__header">
      <div><span className="delibera-current-dmc__eyebrow">Source DMC · créneau actuel</span><h3>Production de la ligne choisie</h3></div>
      <span className="delibera-current-dmc__slot">{hour}h–{(hour + 1) % 24}h</span>
    </div>
    {!scanType?.projet || !scanType?.ligne ? <p className="delibera-current-dmc__message">Choisissez le projet et la ligne pour afficher leur production DMC.</p>
      : <>
        <p className="delibera-current-dmc__selection">{scanType.projet} / {scanType.ligne}</p>
        {state.error && <p className="delibera-current-dmc__message delibera-current-dmc__message--error">DMC indisponible. Nouvelle tentative dans 10 secondes.</p>}
        {state.rows === null ? <p className="delibera-current-dmc__message">Chargement des données DMC…</p>
          : state.rows.length === 0 ? <p className="delibera-current-dmc__message">Aucune ligne DMC pour ce projet, cette ligne et ce créneau.</p>
            : <div className="delibera-current-dmc__table-wrap"><table className="delibera-current-dmc__table">
              <thead><tr><th>Heure</th><th>Projet</th><th>Ligne</th><th>Équipe</th><th>Target</th><th>Production DMC</th><th>Écart</th></tr></thead>
              <tbody>{state.rows.map((row, index) => {
                const gap = Number(row.prod || 0) - Number(row.target || 0)
                return <tr key={`${row.hourly}-${row.prj}-${row.lig}-${row.eq}-${index}`}>
                  <td data-label="Heure">{row.hourly}h</td><td data-label="Projet">{row.prj}</td><td data-label="Ligne">{row.lig}</td><td data-label="Équipe">{row.eq}</td><td data-label="Target">{row.target}</td><td data-label="Production DMC" className="delibera-current-dmc__production">{row.prod}</td><td data-label="Écart"><span className={`delibera-current-dmc__gap delibera-current-dmc__gap--${gap < 0 ? 'negative' : gap > 0 ? 'positive' : 'zero'}`}>{gap > 0 ? '+' : ''}{gap}</span></td>
                </tr>
              })}</tbody>
            </table></div>}
      </>}
  </section>
}
