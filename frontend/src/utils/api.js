import axios from 'axios'

const http = axios.create({
  baseURL: '/api',
  timeout: 30000,
})

/** Decode JWT payload without verification (browser-safe). */
export function jwtExpiry(token) {
  try {
    const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(encoded))
    return Number.isFinite(payload.exp) && payload.exp > 0 ? payload.exp * 1000 : null
  } catch { return null }
}

export function expireSession() {
  localStorage.removeItem('fw_token')
  localStorage.removeItem('fw_user')
  localStorage.removeItem('fw_permissions')
  if (window.location.pathname !== '/login') window.location.replace('/login')
}

// Fire-and-forget background token refresh (avoids multiple parallel calls)
let _refreshing = false
function maybeRefresh(token) {
  if (_refreshing) return
  const exp = jwtExpiry(token)
  if (!exp) return
  const remainingMs = exp - Date.now()
  // Refresh when less than 60 min remain but token is still valid
  if (remainingMs > 0 && remainingMs < 60 * 60 * 1000) {
    _refreshing = true
    http.post('/auth/refresh', null, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => {
        const newToken = res.data?.data?.token
        if (newToken && localStorage.getItem('fw_token') === token) {
          localStorage.setItem('fw_token', newToken)
          try {
            const u = JSON.parse(localStorage.getItem('fw_user') || '{}')
            localStorage.setItem('fw_user', JSON.stringify({ ...u, token: newToken }))
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => { _refreshing = false })
  }
}

// Attach JWT on every request + trigger auto-refresh if token nears expiry
http.interceptors.request.use((config) => {
  if (config.url === '/auth/login') return config
  const token = localStorage.getItem('fw_token')
  if (token) {
    const expiry = jwtExpiry(token)
    if (!expiry || expiry <= Date.now()) {
      expireSession()
      return Promise.reject(new Error('Session expirée. Veuillez vous reconnecter.'))
    }
    config.headers.Authorization = `Bearer ${token}`
    if (config.url !== '/auth/refresh') maybeRefresh(token)
  }
  return config
})

// On 401 → redirect to login; on 403 → re-throw with readable message
http.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status
    if (status === 401 && err.config?.url !== '/auth/login') {
      expireSession()
    }
    if (status === 403) {
      // Surface the backend error message so callers can display it
      const msg = err.response?.data?.error
        || err.response?.data?.message
        || 'Accès refusé — permissions insuffisantes'
      return Promise.reject(new Error(msg))
    }
    return Promise.reject(err)
  }
)

export default http

/** Unwrap the standard ApiResponse envelope { success, data, message, error }. */
export function unwrap(res) {
  const body = res.data
  if (!body.success) throw new Error(body.error || body.message || 'Unknown error')
  return body.data
}
