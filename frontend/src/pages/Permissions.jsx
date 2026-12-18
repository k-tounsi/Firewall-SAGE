import { useEffect, useState, useRef } from 'react'
import { usersApi } from '../api/users.api.js'
import { ModalBtn } from '../components/Modal.jsx'
import { getAllModules } from '../config/modules.registry.js'
import './Permissions.css'

const ICON_PATHS = {
  admin: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M9 11h6v5H9z M10 11V9a2 2 0 0 1 4 0v2',
  users: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8',
  factory: 'M3 21V10l6 4V9l6 4V3h4l2 18H3z',
  chart: 'M3 21h18 M5 16l5-6 4 3 6-9 M16 4h4v4',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',
  file: 'M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h8',
  drop: 'M12 2s-7 8-7 13a7 7 0 0 0 14 0c0-5-7-13-7-13z',
  layers: 'M3 8l9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',
  shield: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M9 12l2 2 4-5',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  folder: 'M3 6h7l2 3h9v11H3z',
  calendar: 'M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5',
  target: 'M12 3a9 9 0 1 0 9 9 M12 7a5 5 0 1 0 5 5 M12 12l9-9 M17 3h4v4',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  filter: 'M3 4h18l-7 8v7l-4 2v-9z',
  lock: 'M6 10h12v11H6z M8 10V7a4 4 0 0 1 8 0v3',
}
function PermissionIcon({ name }) {
  return <svg className="permission-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON_PATHS[name] || ICON_PATHS.file}/></svg>
}
const MODULE_ICONS = { firewall: 'shield', csl: 'layers', douchage: 'drop', delibera: 'file', audit_produit: 'shield', tri: 'filter', overview: 'grid', echeances: 'calendar', rapports: 'file', projects: 'folder', target: 'target', suivi_qualite: 'star', operators: 'users', users: 'users', permissions: 'shield', defauts_couturiere: 'settings' }

const BUILT_IN_ROLES = [
  { key: 'superadmin', label: 'Super administrateur', color: '#14563e', bg: '#dcfce7', builtin: true },
  { key: 'admin',            label: 'Administrateur',  color: '#5b21b6', bg: '#ede9fe', builtin: true },
  { key: 'supervisor',       label: 'Superviseur',     color: '#14532d', bg: '#dcfce7', builtin: true },
  { key: 'operator',         label: 'Opérateur',       color: '#15803d', bg: '#dcfce7', builtin: true },
  { key: 'operator_manager', label: 'Resp. Opérateur', color: '#b45309', bg: '#fef3c7', builtin: true },
]

const COLOR_PALETTE = [
  { color: '#5b21b6', bg: '#ede9fe', border: '#c4b5fd', label: 'Violet' },
  { color: '#14532d', bg: '#dcfce7', border: '#86efac', label: 'Bleu' },
  { color: '#15803d', bg: '#dcfce7', border: '#86efac', label: 'Vert' },
  { color: '#b45309', bg: '#fef3c7', border: '#fcd34d', label: 'Ambre' },
  { color: '#be185d', bg: '#fce7f3', border: '#f9a8d4', label: 'Rose' },
  { color: '#0e7490', bg: '#cffafe', border: '#67e8f9', label: 'Cyan' },
  { color: '#b91c1c', bg: '#fee2e2', border: '#fca5a5', label: 'Rouge' },
  { color: '#374151', bg: '#f1f5f9', border: '#cbd5e1', label: 'Gris' },
]

const PERM_LEVELS = ['none', 'read', 'write', 'admin']
const PERM_LABELS = { none: 'Aucun', read: 'Lecture', write: 'Écriture', admin: 'Admin' }
const PERM_COLORS = {
  none:  { bg: '#f1f5f9', color: '#94a3b8', border: '#e2e8f0' },
  read:  { bg: '#dcfce7', color: '#14532d', border: '#86efac' },
  write: { bg: '#dcfce7', color: '#15803d', border: '#86efac' },
  admin: { bg: '#ede9fe', color: '#5b21b6', border: '#c4b5fd' },
}

const _MODS = getAllModules()

const DEFAULT_PERMS = {
  superadmin: Object.fromEntries(_MODS.map(m => [m.key, 'admin'])),
  admin:            Object.fromEntries(_MODS.map(m => [m.key, 'admin'])),
  supervisor:       Object.fromEntries(_MODS.map(m => [m.key, m.key === 'users' ? 'read' : 'write'])),
  operator:         Object.fromEntries(_MODS.map(m => [m.key,
    (m.key === 'firewall' || m.key === 'csl' || m.key === 'delibera' || m.key === 'douchage') ? 'write'
    : (m.key === 'rapports' || m.key === 'projects' || m.key === 'overview') ? 'read'
    : 'none'])),
  operator_manager: Object.fromEntries(_MODS.map(m => [m.key,
    (m.key === 'users' || m.key === 'operators') ? 'none' : 'read'])),
}

const EMPTY_ROLE_PERMS = Object.fromEntries(_MODS.map(m => [m.key, 'none']))

/* ── New Role Modal ─────────────────────────────────────────── */
function NewRoleModal({ onClose, onConfirm, existingRoles }) {
  const [name,      setName]      = useState('')
  const [colorIdx,  setColorIdx]  = useState(0)
  const [basedOn,   setBasedOn]   = useState('')
  const [error,     setError]     = useState('')

  const handleCreate = () => {
    const trimmed = name.trim()
    if (!trimmed) { setError('Le nom du rôle est requis.'); return }
    if (trimmed.length < 2) { setError('Le nom doit contenir au moins 2 caractères.'); return }
    const key = trimmed.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
    const allKeys = [...BUILT_IN_ROLES.map(r => r.key), ...existingRoles.map(r => r.key)]
    if (allKeys.includes(key)) { setError('Un rôle avec ce nom existe déjà.'); return }

    const palette = COLOR_PALETTE[colorIdx]
    onConfirm({
      key,
      label: trimmed,
      color: palette.color,
      bg: palette.bg,
      border: palette.border,
      builtin: false,
      basedOn: basedOn || null,
    })
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(10,14,30,0.62)',
      zIndex: 9998, backdropFilter: 'blur(2px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
    }}>
      <div style={{
        background: '#fff', borderRadius: 14, maxWidth: 440, width: '100%',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          background: 'linear-gradient(135deg, #15803d 0%, #166534 100%)',
          padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: 'rgba(255,255,255,0.18)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ width: 16, height: 16 }}>
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </div>
          <span style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Nouveau rôle personnalisé</span>
        </div>

        {/* Body */}
        <div style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* Nom */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
              Nom du rôle *
            </label>
            <input
              autoFocus
              type="text"
              placeholder="ex : Auditeur, Responsable qualité…"
              value={name}
              onChange={e => { setName(e.target.value); setError('') }}
              onKeyDown={e => e.key === 'Enter' && handleCreate()}
              style={{
                padding: '9px 12px', borderRadius: 8, fontSize: 13,
                border: `1.5px solid ${error ? '#fca5a5' : '#e2e8f0'}`,
                outline: 'none', color: '#0f172a', background: '#f8fafc',
              }}
            />
            {error && (
              <span style={{ fontSize: 12, color: '#b91c1c', display: 'flex', alignItems: 'center', gap: 5 }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: 13, height: 13 }}>
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                {error}
              </span>
            )}
          </div>

          {/* Couleur */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
              Couleur du badge
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {COLOR_PALETTE.map((p, i) => (
                <button
                  key={i}
                  title={p.label}
                  onClick={() => setColorIdx(i)}
                  style={{
                    width: 26, height: 26, borderRadius: '50%',
                    background: p.color, border: 'none', cursor: 'pointer',
                    outline: colorIdx === i ? `3px solid ${p.color}` : 'none',
                    outlineOffset: 2,
                    transition: 'transform 0.1s',
                    transform: colorIdx === i ? 'scale(1.15)' : 'scale(1)',
                  }}
                />
              ))}
              {/* Preview */}
              <span style={{
                fontSize: 12, fontWeight: 700, padding: '3px 11px', borderRadius: 99,
                background: COLOR_PALETTE[colorIdx].bg,
                color: COLOR_PALETTE[colorIdx].color,
                border: `1px solid ${COLOR_PALETTE[colorIdx].border}`,
                marginLeft: 6,
              }}>
                {name.trim() || 'Aperçu'}
              </span>
            </div>
          </div>

          {/* Basé sur */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
              Copier les permissions depuis
            </label>
            <select
              value={basedOn}
              onChange={e => setBasedOn(e.target.value)}
              style={{
                padding: '9px 12px', borderRadius: 8, fontSize: 13,
                border: '1.5px solid #e2e8f0', outline: 'none',
                color: '#0f172a', background: '#f8fafc', cursor: 'pointer',
              }}
            >
              <option value="">Aucun (tout à Aucun)</option>
              {BUILT_IN_ROLES.map(r => (
                <option key={r.key} value={r.key}>{r.label}</option>
              ))}
              {existingRoles.map(r => (
                <option key={r.key} value={r.key}>{r.label}</option>
              ))}
            </select>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>
              Les permissions peuvent être modifiées dans la matrice après création.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 24px', borderTop: '1px solid #e8ecf4',
          display: 'flex', justifyContent: 'flex-end', gap: 10, background: '#fafbfc',
        }}>
          <ModalBtn variant="secondary" onClick={onClose}>Annuler</ModalBtn>
          <ModalBtn variant="primary" onClick={handleCreate}>Créer le rôle</ModalBtn>
        </div>
      </div>
    </div>
  )
}

/* ── Delete Role Confirm ─────────────────────────────────────── */
function DeleteRoleConfirm({ role, onClose, onConfirm }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(10,14,30,0.62)',
      zIndex: 9999, backdropFilter: 'blur(2px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
    }}>
      <div style={{
        background: '#fff', borderRadius: 14, maxWidth: 400, width: '100%',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden',
      }}>
        <div style={{
          background: 'linear-gradient(135deg, #c92a2a 0%, #a61e1e 100%)',
          padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: 'rgba(255,255,255,0.18)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 18, height: 18 }}>
              <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
            </svg>
          </div>
          <span style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Supprimer le rôle</span>
        </div>
        <div style={{ padding: '20px 24px' }}>
          <p style={{ fontSize: 14, color: '#475569', margin: 0, lineHeight: 1.6 }}>
            Vous allez supprimer le rôle{' '}
            <span style={{
              fontWeight: 700, padding: '2px 9px', borderRadius: 99,
              background: role.bg, color: role.color,
            }}>
              {role.label}
            </span>
            {' '}et toutes ses permissions.{' '}
            <strong style={{ color: '#b91c1c' }}>Les utilisateurs ayant ce rôle devront être réassignés.</strong>
          </p>
        </div>
        <div style={{
          padding: '12px 24px', borderTop: '1px solid #e8ecf4',
          display: 'flex', justifyContent: 'flex-end', gap: 10, background: '#fafbfc',
        }}>
          <ModalBtn variant="secondary" onClick={onClose}>Annuler</ModalBtn>
          <ModalBtn variant="danger" onClick={onConfirm}>Supprimer définitivement</ModalBtn>
        </div>
      </div>
    </div>
  )
}

/* ── Main Component ──────────────────────────────────────────── */
export default function Permissions({ embedded = false }) {
  const [perms,        setPerms]        = useState(null)
  const [modules,      setModules]      = useState(getAllModules)
  const [roles,        setRoles]        = useState([...BUILT_IN_ROLES])  // built-in + custom
  const [loading,      setLoading]      = useState(true)
  const [saving,       setSaving]       = useState(false)
  const [changed,      setChanged]      = useState(false)
  const [toast,        setToast]        = useState(null)
  const [confirm,      setConfirm]      = useState(false)
  const [showNewRole,  setShowNewRole]  = useState(false)
  const [deleteRole,   setDeleteRole]   = useState(null)  // role obj to delete
  const [selectedRole, setSelectedRole] = useState('supervisor')
  const [moduleSearch, setModuleSearch] = useState('')
  const toastTimer = useRef(null)

  const showToast = (msg, type = 'success') => {
    clearTimeout(toastTimer.current)
    setToast({ msg, type })
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }

  // Sync registry → state: patch perms when a new module is added to the registry
  useEffect(() => {
    const currentModules = getAllModules()
    setModules(currentModules)
    setPerms(prev => {
      if (!prev) return prev
      const updated = { ...prev }
      for (const role of roles) {
        for (const mod of currentModules) {
          if (!updated[role.key]?.[mod.key]) {
            updated[role.key] = {
              ...updated[role.key],
              [mod.key]: role.key === 'admin' ? 'admin' : 'none',
            }
          }
        }
      }
      return updated
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const currentModules = getAllModules()
    Promise.all([
      usersApi.getPermissions().catch(() => null),
      usersApi.getCustomRoles?.().catch(() => []),
    ]).then(([permData, customRoles]) => {
      // Merge custom roles
      const allRoles = [
        ...BUILT_IN_ROLES,
        ...(Array.isArray(customRoles) ? customRoles : []),
      ]
      setRoles(allRoles)

      // Merge permissions — include every module from the registry
      const merged = {}
      for (const r of allRoles) {
        merged[r.key] = {}
        for (const m of currentModules) {
          merged[r.key][m.key] = permData?.[r.key]?.[m.key] ?? DEFAULT_PERMS[r.key]?.[m.key] ?? 'none'
        }
      }
      setPerms(merged)
    }).finally(() => setLoading(false))
  }, [])

  const toggle = (roleKey, moduleKey) => {
    if (roleKey === 'admin') return
    setPerms(prev => {
      const cur  = prev[roleKey][moduleKey]
      const idx  = PERM_LEVELS.indexOf(cur)
      const next = PERM_LEVELS[(idx + 1) % PERM_LEVELS.length]
      return { ...prev, [roleKey]: { ...prev[roleKey], [moduleKey]: next } }
    })
    setChanged(true)
  }

  /* ── Add custom role ── */
  const handleCreateRole = (newRole) => {
    const basedOnPerms = newRole.basedOn
      ? (perms?.[newRole.basedOn] ? { ...perms[newRole.basedOn] } : DEFAULT_PERMS[newRole.basedOn] ? { ...DEFAULT_PERMS[newRole.basedOn] } : { ...EMPTY_ROLE_PERMS })
      : { ...EMPTY_ROLE_PERMS }

    setRoles(prev => [...prev, { key: newRole.key, label: newRole.label, color: newRole.color, bg: newRole.bg, border: newRole.border, builtin: false }])
    setSelectedRole(newRole.key)
    setModuleSearch('')
    setPerms(prev => ({ ...prev, [newRole.key]: basedOnPerms }))
    setChanged(true)
    setShowNewRole(false)
    showToast(`Rôle "${newRole.label}" créé — personnalisez ses permissions puis sauvegardez.`)
  }

  /* ── Delete custom role ── */
  const handleDeleteRole = () => {
    const key = deleteRole.key
    setRoles(prev => prev.filter(r => r.key !== key))
    setPerms(prev => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    setChanged(true)
    setDeleteRole(null)
    showToast(`Rôle "${deleteRole.label}" supprimé.`, 'success')
  }

  const handleSave = async () => {
    setSaving(true); setConfirm(false)
    try {
      const customRoles = roles.filter(r => !r.builtin)
      await usersApi.saveConfiguration({ permissions: perms, roles: customRoles })
      setChanged(false)
      showToast('Permissions et rôles sauvegardés avec succès')
    } catch (e) {
      showToast(e.response?.data?.error || e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return (
    <div className="loading"><div className="spinner" /></div>
  )

  const customRoles = roles.filter(r => !r.builtin)

  return (
    <>
      {/* ── Header — hidden in embedded (tab) mode ── */}
      {!embedded && <div className="header">
        <div className="header-left">
          <div className="header-accent-bar"></div>
          <div className="header-title-group">
            <h2>Rôles et permissions</h2>
            <span className="header-subtitle">Matrice d'accès · Modules · Niveaux</span>
          </div>
        </div>
        <div className="header-right" style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={() => setShowNewRole(true)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              background: '#fff', color: '#334155', border: '1.5px solid #e2e8f0',
              borderRadius: 8, padding: '9px 16px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'}
            onMouseLeave={e => e.currentTarget.style.background = '#fff'}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ width: 14, height: 14 }}>
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Nouveau rôle
          </button>
          <button
            onClick={() => setConfirm(true)}
            disabled={saving || !changed}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              background: '#15803d', color: '#fff', border: 'none',
              borderRadius: 8, padding: '9px 18px', fontSize: 13, fontWeight: 600,
              cursor: (saving || !changed) ? 'default' : 'pointer',
              opacity: saving ? 0.6 : changed ? 1 : 0.4,
              transition: 'opacity 0.2s',
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 15, height: 15 }}>
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>
            </svg>
            {saving ? 'Sauvegarde…' : 'Sauvegarder'}
          </button>
        </div>
      </div>}

      {/* ── Embedded toolbar — shown only when inside a parent tab (Users.jsx) ── */}
      {embedded && (
        <div style={{ padding: '10px 28px', display: 'flex', gap: 10, alignItems: 'center', borderBottom: '1px solid #f1f5f9', background: '#fafbfc' }}>
          <button
            onClick={() => setShowNewRole(true)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              background: '#fff', color: '#334155', border: '1.5px solid #e2e8f0',
              borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'}
            onMouseLeave={e => e.currentTarget.style.background = '#fff'}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ width: 13, height: 13 }}>
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Nouveau rôle
          </button>
          <button
            onClick={() => { if (changed) setConfirm(true) }}
            disabled={saving || !changed}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              background: '#15803d', color: '#fff', border: 'none',
              borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600,
              cursor: (saving || !changed) ? 'default' : 'pointer',
              opacity: saving ? 0.6 : changed ? 1 : 0.4,
              transition: 'opacity 0.2s',
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 13, height: 13 }}>
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>
            </svg>
            {saving ? 'Sauvegarde…' : 'Sauvegarder les permissions'}
          </button>
          {changed && (
            <span style={{ fontSize: 11, color: '#b45309', fontWeight: 600, background: '#fef3c7', padding: '3px 10px', borderRadius: 99, border: '1px solid #fcd34d' }}>
              Modifications non sauvegardées
            </span>
          )}
        </div>
      )}

      <div className="permissions-workspace">
        <aside className="permissions-roles"><h3>Rôles</h3>
          {roles.map(role => <button type="button" key={role.key} className={selectedRole === role.key ? 'selected' : ''}
            onClick={() => { setSelectedRole(role.key); setModuleSearch('') }}>
            <span className="role-symbol"><PermissionIcon name={['admin','superadmin'].includes(role.key) ? 'admin' : role.key === 'operator' ? 'factory' : 'users'} /></span><span><strong>{role.label}</strong><small>{{ admin: 'Accès complet à l’ensemble des modules et paramètres.', superadmin: 'Accès complet à l’application.', supervisor: 'Supervision des opérations et pilotage des activités.', operator: 'Accès aux modules de production.', operator_manager: 'Responsable d’équipe et suivi de la production.' }[role.key] || 'Rôle personnalisé'}</small></span>
          </button>)}
        </aside>
        <section className="permissions-editor">
          <header><span className="role-symbol"><PermissionIcon name="users" /></span><div><h2>{roles.find(r => r.key === selectedRole)?.label}</h2><p>Gérez les droits d’accès aux modules.</p></div>
            {customRoles.some(r => r.key === selectedRole) && <button type="button" onClick={() => { setDeleteRole(roles.find(r => r.key === selectedRole)); setSelectedRole('supervisor') }}>Supprimer le rôle</button>}
          </header>
          <div className="permissions-tools">
            <div className="permission-search"><PermissionIcon name="search" /><input type="search" placeholder="Rechercher un module…" aria-label="Rechercher un module" value={moduleSearch} onChange={e => setModuleSearch(e.target.value)} /></div>
            <div className="permissions-legend"><span>Niveaux de permission :</span>{PERM_LEVELS.map(level => <b key={level} className={'level-' + level}>{PERM_LABELS[level]}</b>)}</div>
          </div>
          <div className="permissions-groups">
            {[
              ['Production & contrôle', ['firewall','csl','douchage','delibera','audit_produit','tri']],
              ['Pilotage & rapports', ['overview','echeances','rapports','projects','target','suivi_qualite']],
              ['Gestion & administration', ['operators','defauts_couturiere','users','permissions']],
              ['Formulaires', ['delibera_forms','audit_forms']],
            ].map(([title, keys]) => {
              const list = modules.filter(m => keys.includes(m.key) && m.label.toLowerCase().includes(moduleSearch.trim().toLowerCase()))
              if (!list.length) return null
              return <section key={title} className="permission-group"><h3><PermissionIcon name={{ 'Production & contrôle': 'factory', 'Pilotage & rapports': 'chart', 'Gestion & administration': 'settings', 'Formulaires': 'file' }[title]} />{title}</h3>
                {list.map(m => <div className={m.key === 'douchage' ? 'permission-row permission-row-douchage' : 'permission-row'} key={m.key}><strong><PermissionIcon name={MODULE_ICONS[m.key]} />{m.label}</strong>
                  <div className="permission-levels" role="group" aria-label={m.label}>
                    {PERM_LEVELS.map(level => {
                      const locked = ['admin','superadmin'].includes(selectedRole)
                      const current = locked ? 'admin' : perms?.[selectedRole]?.[m.key] ?? 'none'
                      return <button type="button" key={level} disabled={locked} aria-pressed={current === level}
                        className={current === level ? 'chosen level-' + level : ''}
                        onClick={() => { setPerms(p => ({ ...p, [selectedRole]: { ...p[selectedRole], [m.key]: level } })); setChanged(true) }}>{PERM_LABELS[level]}</button>
                    })}
                  </div>
                </div>)}
              </section>
            })}
          </div>
          <p className="permissions-note"><PermissionIcon name="lock" />{['admin','superadmin'].includes(selectedRole) ? 'Ce rôle dispose de tous les droits et ne peut pas être modifié.' : 'Le rôle Administrateur dispose de tous les droits et ne peut pas être modifié.'}</p>
        </section>
      </div>

      {/* ── New Role Modal ── */}
      {showNewRole && (
        <NewRoleModal
          onClose={() => setShowNewRole(false)}
          onConfirm={handleCreateRole}
          existingRoles={customRoles}
        />
      )}

      {/* ── Delete Confirm Modal ── */}
      {deleteRole && (
        <DeleteRoleConfirm
          role={deleteRole}
          onClose={() => setDeleteRole(null)}
          onConfirm={handleDeleteRole}
        />
      )}

      {/* ── Confirm save dialog ── */}
      {confirm && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(10,14,30,0.62)',
          zIndex: 9998, backdropFilter: 'blur(2px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
        }}>
          <div style={{
            background: '#fff', borderRadius: 14, maxWidth: 420, width: '100%',
            boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden',
          }}>
            <div style={{
              background: 'linear-gradient(135deg, #15803d 0%, #166534 100%)',
              padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 12,
            }}>
              <div style={{
                width: 36, height: 36, borderRadius: 10,
                background: 'rgba(255,255,255,0.18)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: 18, height: 18 }}>
                  <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/>
                </svg>
              </div>
              <span style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Confirmer la sauvegarde</span>
            </div>
            <div style={{ padding: '20px 24px' }}>
              <p style={{ fontSize: 14, color: '#475569', margin: 0 }}>
                Vous allez sauvegarder les permissions de tous les rôles
                {customRoles.length > 0 && ` ainsi que ${customRoles.length} rôle${customRoles.length > 1 ? 's' : ''} personnalisé${customRoles.length > 1 ? 's' : ''}`}.
                Ces changements prendront effet lors des prochaines connexions.
              </p>
            </div>
            <div style={{
              padding: '12px 24px', borderTop: '1px solid #e8ecf4',
              display: 'flex', justifyContent: 'flex-end', gap: 10, background: '#fafbfc',
            }}>
              <ModalBtn variant="secondary" onClick={() => setConfirm(false)}>Annuler</ModalBtn>
              <ModalBtn variant="primary" onClick={handleSave}>Confirmer</ModalBtn>
            </div>
          </div>
        </div>
      )}

      {/* ── Toast ── */}
      {toast && (
        <div style={{
          position: 'fixed', bottom: 28, right: 28, zIndex: 99999,
          background: toast.type === 'error' ? '#c92a2a' : '#059669',
          color: '#fff', padding: '12px 22px', borderRadius: 10,
          fontSize: 14, fontWeight: 600,
          boxShadow: '0 8px 24px rgba(0,0,0,0.22)',
          animation: 'modal-panel-in 0.18s ease-out forwards',
        }}>
          {toast.msg}
        </div>
      )}
    </>
  )
}
