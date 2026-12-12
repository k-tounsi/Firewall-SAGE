import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import './PdaMenu.css'

export default function PdaMenu() {
  const { user, can, logout } = useAuth()
  const canDouchage = can('douchage', 'read')

  return (
    <main className="pda-menu-shell">
      <header className="pda-menu-header">
        <div>
          <strong>Zebra MC330L</strong>
          <span>Menu principal</span>
        </div>
        <button type="button" onClick={logout}>{user?.matricule || 'Déconnexion'}</button>
      </header>
      <section className="pda-menu-content" aria-label="Choisir une application Zebra">
        <h1>Choisir une application</h1>
        <p>Chaque parcours conserve ses propres lots et son historique.</p>
        {canDouchage ? (
          <div className="pda-menu-actions">
            <Link className="pda-menu-card douchage" to="/controle-douchage/pda">
              <strong>Contrôle de douchage</strong>
              <span>Préparer P → Q → S/M, scanner les pièces et gérer les lots.</span>
            </Link>
            <Link className="pda-menu-card inventory" to="/pda/inventaire-ecopacks">
              <strong>Inventaire</strong>
              <span>Quantité connue ou scan en rafale, doublons et mélanges acceptés.</span>
            </Link>
          </div>
        ) : (
          <p className="pda-menu-denied" role="alert">Accès au module douchage/inventaire non autorisé.</p>
        )}
      </section>
    </main>
  )
}
