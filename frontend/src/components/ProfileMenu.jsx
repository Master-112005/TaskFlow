import React, { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import api, { ROLE_LABELS, STATUS_LABELS, STATUS_CLASS, errorMessage } from '../api'
import { useAuth } from '../AuthContext'
import { UserAvatar } from './Avatar'
import { ChevronDown } from './Icons'

export default function ProfileMenu() {
  const { user, refresh, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const ref = useRef(null)
  const onHome = ['/home', '/admin', '/team'].includes(location.pathname)

  useEffect(() => {
    function onClick(e) {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false)
        setStatusOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  useEffect(() => {
    if (!open) return
    function onKey(e) {
      if (e.key === 'Escape') {
        if (statusOpen) setStatusOpen(false)
        else setOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, statusOpen])

  // Set the availability status right in the dropdown: saved immediately.
  async function chooseStatus(key) {
    if (saving) return
    const next = user?.status === key ? '' : key
    setSaving(true)
    setError('')
    try {
      await api.put('/auth/profile', { name: user.name, status: next })
      await refresh()
      setStatusOpen(false)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="profile-menu" ref={ref}>
      <button
        className="avatar-btn-wrap"
        onClick={() => {
          setOpen(!open)
          setStatusOpen(false)
          setError('')
        }}
        title={user?.name}
        aria-label="Account menu"
        aria-expanded={open}
      >
        <UserAvatar name={user?.name} avatar={user?.avatar} />
      </button>
      {open && (
        <div className="profile-dropdown">
          <div className="profile-head">
            <UserAvatar name={user?.name} avatar={user?.avatar} className="big" />
            <div>
              <div className="profile-name">
                {user?.name}
                {user?.status && (
                  <span className={`badge badge-status ${STATUS_CLASS[user.status] || ''}`}>{STATUS_LABELS[user.status] || user.status}</span>
                )}
              </div>
              <div className="profile-email">{user?.email}</div>
              <span className={`badge ${user?.userType === 'ADMIN' ? 'badge-admin' : 'badge-normal'}`}>
                {user?.userType === 'ADMIN'
                  ? (user?.role === 'TEAM_LEAD' ? 'Team Lead' : `Admin · ${ROLE_LABELS[user?.role] || user?.role}`)
                  : `Team Member · ${ROLE_LABELS[user?.role] || user?.role}`}
              </span>
            </div>
          </div>

          <div className="dropdown-status">
            <button
              type="button"
              className={`status-trigger ${statusOpen ? 'open' : ''}`}
              onClick={() => setStatusOpen((v) => !v)}
              aria-expanded={statusOpen}
              aria-haspopup="listbox"
            >
              <span className="dropdown-label">Status</span>
              {user?.status ? (
                <span className={`badge badge-status ${STATUS_CLASS[user.status] || ''}`}>
                  {STATUS_LABELS[user.status] || user.status}
                </span>
              ) : (
                <span className="status-unset">Not set</span>
              )}
              <ChevronDown size={14} className="status-chevron" />
            </button>
            {statusOpen && (
              <div className="status-picker" role="listbox" aria-label="Choose status">
                {Object.keys(STATUS_LABELS).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="option"
                    aria-selected={user?.status === key}
                    className={`status-option ${user?.status === key ? 'selected' : ''}`}
                    onClick={() => chooseStatus(key)}
                    disabled={saving}
                    title={user?.status === key ? 'Remove this status' : `Set status to ${STATUS_LABELS[key]}`}
                  >
                    {STATUS_LABELS[key]}
                  </button>
                ))}
              </div>
            )}
            {error && <div className="chat-error">{error}</div>}
          </div>

          <button
            className="dropdown-item"
            onClick={() => {
              setOpen(false)
              navigate('/profile')
            }}
          >
            Edit profile
          </button>
          {!onHome && (
            <button
              className="dropdown-item"
              onClick={() => {
                setOpen(false)
                navigate(user.userType === 'ADMIN' ? '/admin' : '/home')
              }}
            >
              Home
            </button>
          )}
          <button className="dropdown-item danger" onClick={() => { signOut(); navigate('/login', { replace: true }) }}>
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
