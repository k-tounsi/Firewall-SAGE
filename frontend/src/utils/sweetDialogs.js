import Swal from 'sweetalert2'

export function notify(message) {
  const text = String(message ?? '')
  const icon = /erreur|impossible|invalide|échou|failed|déjà terminé|déjà exist|lot complet/i.test(text) ? 'error' : /terminé|succès|réussi/i.test(text) ? 'success' : 'warning'
  return Swal.fire({ title: /déjà terminé|lot complet/i.test(text) ? 'Lot déjà terminé' : icon === 'error' ? 'Erreur' : icon === 'success' ? 'Opération terminée' : 'Information', text, icon, confirmButtonText: 'Compris', confirmButtonColor: icon === 'error' ? '#b91c1c' : '#16734f' })
}

export function notifyTimedSuccess(message) {
  return Swal.fire({
    toast: true,
    position: 'center',
    icon: 'success',
    title: String(message ?? ''),
    width: 'min(90vw, 460px)',
    padding: '1.5rem',
    customClass: { popup: 'delibera-success-toast' },
    showConfirmButton: false,
    timer: 2000,
    timerProgressBar: true,
    returnFocus: false,
  })
}

export async function confirmAction(message) {
  const result = await Swal.fire({ title: 'Confirmer l’opération ?', text: String(message ?? ''), icon: 'question', showCancelButton: true, confirmButtonText: 'Confirmer', cancelButtonText: 'Annuler', confirmButtonColor: '#16734f', cancelButtonColor: '#64748b' })
  return result.isConfirmed
}

export async function promptAction(message) {
  const result = await Swal.fire({ title: String(message ?? ''), input: 'text', showCancelButton: true, confirmButtonText: 'Valider', cancelButtonText: 'Annuler', confirmButtonColor: '#16734f' })
  return result.isConfirmed ? result.value : null
}
