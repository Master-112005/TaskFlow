import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api, { errorMessage } from '../api'
import { useAuth } from '../AuthContext'
import ProfileMenu from '../components/ProfileMenu'
import ProjectBoard from '../components/ProjectBoard'
import { X } from '../components/Icons'

export default function UserHomePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [joinOpen, setJoinOpen] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(false)
  const [projects, setProjects] = useState([])

  useEffect(() => {
    api.get('/projects/my')
      .then((res) => setProjects(res.data))
      .catch(() => {})
  }, [])

  function openJoin() {
    setError('')
    setPending(false)
    setJoinOpen(true)
  }

  function closeJoin() {
    if (busy) return
    setJoinOpen(false)
  }

  async function join(e) {
    e.preventDefault()
    if (!code.trim() || busy) return
    setBusy(true)
    setError('')
    setPending(false)
    try {
      const { data } = await api.post('/projects/join', { code: code.trim() })
      if (data.status === 'JOINED' && data.project) {
        setJoinOpen(false)
        navigate(`/project/${data.project.id}`)
      } else {
        // the team lead now has to approve the request before the user can enter
        setPending(true)
        setBusy(false)
      }
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="home-page">
      <header className="top-bar">
        <Link className="logo-link" to="/home" title="Go to home">TaskFlow</Link>
        <div className="top-right">
          <button className="btn sm" onClick={openJoin}>Join Team</button>
          <ProfileMenu />
        </div>
      </header>

      <main className="home-center wide">
        <h1>Welcome, {user?.name}</h1>

        <ProjectBoard
          projects={projects}
          setProjects={setProjects}
          canManage={false}
          onOpen={(p) => navigate(`/project/${p.id}`)}
        />
      </main>

      {joinOpen && (
        <>
          <div className="modal-backdrop" onClick={closeJoin} />
          <div className="join-modal" role="dialog" aria-modal="true" aria-label="Join a team">
            <div className="modal-head">
              <h2>Join a team</h2>
              <button className="icon-btn" onClick={closeJoin} title="Close" aria-label="Close" disabled={busy}>
                <X size={16} />
              </button>
            </div>
            <form className="join-modal-form" onSubmit={join}>
              <input
                className="code-input join-code-input"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Team code"
                maxLength={12}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                aria-label="Team code"
                autoFocus
              />
              {error && <div className="form-error">{error}</div>}
              {pending && (
                <div className="join-pending">
                  Request sent — your team lead must approve you before you can enter.
                </div>
              )}
              <button className="btn primary full" disabled={busy || !code.trim()}>
                {busy ? 'Joining…' : 'Join team'}
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  )
}
