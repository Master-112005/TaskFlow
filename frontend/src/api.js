import axios from 'axios'

// Optional: set VITE_API_URL (e.g. https://taskflow-backend.onrender.com) at build time to
// call the Render backend directly instead of going through the Vercel/Netlify /api proxy.
// That removes one network hop from every request. Leave it unset to keep using the proxy.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')

const api = axios.create({ baseURL: `${API_BASE}/api` })

/**
 * Render's free tier puts the backend to sleep when idle; the first request after that
 * can take up to a minute and the proxy answers 502/503/504 while it wakes. Pinging the
 * health endpoint as soon as the app opens starts the wake-up while the user is still
 * on the login screen.
 */
export function warmUp() {
  try {
    fetch(`${API_BASE}/api/health`, { cache: 'no-store' }).catch(() => {})
  } catch {
    /* ignore */
  }
}

const MAX_RETRIES = 3
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('tf_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    // Read requests are retried a few times while the backend is waking up
    // (network error or 502/503/504). Writes are never retried automatically, and
    // callers that poll can opt out with { __noRetry: true }.
    const cfg = err.config
    const method = (cfg?.method || '').toLowerCase()
    const transient = err.response
      ? [502, 503, 504].includes(err.response.status)
      : err.code !== 'ERR_CANCELED' && navigator.onLine !== false
    if (cfg && method === 'get' && !cfg.__noRetry && transient && (cfg.__retryCount || 0) < MAX_RETRIES) {
      cfg.__retryCount = (cfg.__retryCount || 0) + 1
      await sleep(1500 * cfg.__retryCount)
      return api.request(cfg)
    }

    const status = err.response?.status
    const url = err.config?.url || ''
    // A wrong password on login/register is NOT a session logout: never wipe
    // storage or redirect because of it.
    const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/register')
    // ONLY the explicit session check (/auth/me) proves the session is dead.
    // Every other endpoint answers 401/400 with a readable message for its own
    // reasons (e.g. an expired GitHub token) — those must stay inline errors
    // instead of throwing the user out of the app.
    const isSessionCheck = url.includes('/auth/me')
    if (status === 401 && !isAuthAttempt && isSessionCheck) {
      localStorage.removeItem('tf_token')
      localStorage.removeItem('tf_user')
      const path = window.location.pathname
      if (!path.startsWith('/login') && !path.startsWith('/register')) {
        // replace() keeps the dead page out of the browser history,
        // so Back cannot return to the signed-out app.
        window.location.replace('/login')
      }
    }
    return Promise.reject(err)
  }
)

export function errorMessage(err) {
  return err?.response?.data?.message || err?.message || 'Something went wrong'
}

export function formatWhen(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export const ROLE_LABELS = {
  FRONTEND_DEVELOPER: 'Frontend',
  BACKEND_DEVELOPER: 'Backend',
  TESTER: 'Testing',
  // Stored as DEV_TEAM so existing databases (ENUM column) accept it.
  DEV_TEAM: 'DevOps',
  TEAM_LEAD: 'Team Lead',
  ADMIN: 'Admin',
  MANAGER: 'Manager'
}

// availability statuses shown under the avatar picker
export const STATUS_LABELS = {
  BUSY: 'Busy',
  AVAILABLE: 'Available',
  LEAVE: 'Leave',
  VACATION: 'Vacation'
}

// maps a status key to its coloured badge modifier
export const STATUS_CLASS = {
  AVAILABLE: 'status-available',
  BUSY: 'status-busy',
  LEAVE: 'status-leave',
  VACATION: 'status-vacation'
}

export default api
