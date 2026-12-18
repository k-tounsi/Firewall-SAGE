import { useEffect, useRef, useState } from 'react'

export default function PasswordReset({ onClose, onComplete }) {
  const [step, setStep] = useState(0)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [visible, setVisible] = useState(false)
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [emailAlert, setEmailAlert] = useState(false)
  const alertDialog = useRef(null)
  useEffect(() => {
    if (emailAlert) alertDialog.current?.showModal()
  }, [emailAlert])
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (step === 2 && password !== confirmation) { setError('Les mots de passe ne correspondent pas.'); return }
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/auth/password-reset/${['request', 'verify', 'complete'][step]}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(step === 0 ? { email } : step === 1 ? { email, code } : { resetToken: token, password }),
      })
      const body = await response.json()
      if (!response.ok || !body.success) throw new Error(body.error || 'Une erreur est survenue.')
      if (step === 1) setToken(body.data.resetToken)
      if (step === 2) { onComplete(body.data); return }
      setStep(step + 1)
    } catch (err) {
      if (step === 0 && err.message === 'Aucun compte actif ne correspond à cette adresse e-mail.') setEmailAlert(true)
      else setError(err.message || 'Service indisponible.')
    }
    finally { setBusy(false) }
  }
  return <section className="password-reset-page">
    {emailAlert && <dialog ref={alertDialog} className="reset-email-alert" onClose={() => setEmailAlert(false)}>
      <div className="reset-email-alert-icon" aria-hidden="true">!</div>
      <h2>Adresse introuvable</h2>
      <p>Aucun compte actif ne correspond à cette adresse e-mail. Vérifiez votre saisie et réessayez.</p>
      <button type="button" onClick={() => alertDialog.current?.close()}>Compris</button>
    </dialog>}
    <form onSubmit={submit}>
      <small> SAGE QUALITY · ÉTAPE {step + 1} / 3</small>
      <h2>{['Mot de passe oublié', 'Vérifier le code', 'Nouveau mot de passe'][step]}</h2>
      <p>{['Saisissez l’adresse e-mail associée à votre compte.', 'Saisissez le code à quatre chiffres reçu par e-mail.', 'Choisissez votre nouveau mot de passe.'][step]}</p>
      {step === 0 && <label>Adresse e-mail<input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>}
      {step === 1 && <label>Code reçu<input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} autoComplete="one-time-code" /></label>}
      {step === 2 && <>
        <label>Nouveau mot de passe<div className="reset-password-field"><input required type={visible ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" /><button type="button" aria-label={visible ? 'Masquer les mots de passe' : 'Afficher les mots de passe'} onClick={() => setVisible(!visible)}><EyeIcon /></button></div></label>
        <label>Confirmer le mot de passe<div className="reset-password-field"><input required type={visible ? 'text' : 'password'} value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" /><button type="button" aria-label={visible ? 'Masquer les mots de passe' : 'Afficher les mots de passe'} onClick={() => setVisible(!visible)}><EyeIcon /></button></div></label>
      </>}
      {error && <p role="alert" className="reset-error">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>Annuler</button>
        {step === 1 && <button type="button" disabled={busy} onClick={() => { setStep(0); setError(''); setCode('') }}>Renvoyer</button>}
        <button type="submit" disabled={busy}>{busy ? 'Veuillez patienter…' : ['Envoyer le code', 'Vérifier', 'Changer et entrer'][step]}</button></footer>
    </form>
  </section>
}

function EyeIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
}
