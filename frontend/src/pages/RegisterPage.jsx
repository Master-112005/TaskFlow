import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api, { errorMessage } from '../api'
import { useAuth } from '../AuthContext'
import AuthAside from '../components/AuthAside'

const MEMBER_ROLES = [
  { value: 'FRONTEND_DEVELOPER', label: 'Frontend' },
  { value: 'BACKEND_DEVELOPER', label: 'Backend' },
  { value: 'TESTER', label: 'Testing' },
  { value: 'DEV_TEAM', label: 'DevOps' }
]

export default function RegisterPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    accountType: 'TEAM_MEMBER',
    specialization: 'FRONTEND_DEVELOPER'
  })
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const isLead = form.accountType === 'TEAM_LEAD'
      const { data } = await api.post('/auth/register', {
        name: form.name,
        email: form.email,
        password: form.password,
        userType: isLead ? 'ADMIN' : 'NORMAL',
        role: isLead ? 'TEAM_LEAD' : form.specialization
      })
      signIn(data)
      // A team member must connect GitHub before entering projects — first
      // sign-in goes to the profile's connect prompt, then straight home.
      if (data.user.userType === 'NORMAL' && !data.user.githubConnected) {
        navigate('/profile?connect=first', { replace: true })
      } else {
        navigate(data.user.userType === 'ADMIN' ? '/admin' : '/home', { replace: true })
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <AuthAside />
      <div className="auth-main">
        <form className="auth-card" onSubmit={submit}>
          <h1 className="logo">TaskFlow</h1>
          <p className="auth-sub">Create your account</p>

          <label htmlFor="reg-name">Name</label>
          <input
            id="reg-name"
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            autoComplete="name"
            required
            autoFocus
          />

          <label htmlFor="reg-email">Email</label>
          <input
            id="reg-email"
            type="email"
            value={form.email}
            onChange={(e) => set('email', e.target.value)}
            autoComplete="email"
            required
          />

          <label htmlFor="reg-password">Password</label>
          <div className="pw-wrap">
            <input
              id="reg-password"
              type={showPw ? 'text' : 'password'}
              value={form.password}
              onChange={(e) => set('password', e.target.value)}
              autoComplete="new-password"
              required
              minLength={6}
            />
            <button
              type="button"
              className="pw-toggle"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
            >
              {showPw ? 'Hide' : 'Show'}
            </button>
          </div>

          <label htmlFor="reg-account-type">You are a</label>
          <select
            id="reg-account-type"
            value={form.accountType}
            onChange={(e) => set('accountType', e.target.value)}
          >
            <option value="TEAM_MEMBER">Team Member</option>
            <option value="TEAM_LEAD">Team Lead</option>
          </select>

          {form.accountType === 'TEAM_MEMBER' && (
            <>
              <label htmlFor="reg-specialization">Team</label>
              <select
                id="reg-specialization"
                value={form.specialization}
                onChange={(e) => set('specialization', e.target.value)}
              >
                {MEMBER_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </>
          )}

          {error && <div className="form-error">{error}</div>}

          <button className="btn primary full" disabled={busy}>
            {busy ? 'Creating…' : 'Create account'}
          </button>
          <p className="auth-switch">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </form>
      </div>
    </div>
  )
}
