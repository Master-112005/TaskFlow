import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api, { errorMessage } from '../api'
import { useAuth } from '../AuthContext'
import ProfileMenu from '../components/ProfileMenu'
import ProjectBoard from '../components/ProjectBoard'
import { ArrowRight } from '../components/Icons'

export default function UserHomePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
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

  async function join(e) {
    e.preventDefault()
    if (!code.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post('/projects/join', { code: code.trim() })
      if (data.status === 'JOINED' && data.project) {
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

  const joinPanel = (
    <div className="board-join">
      <h2>Join a project</h2>
      <p className="board-join-hint">Enter the invite code your team lead shared with you.</p>
      <form className="code-form board-code-form" onSubmit={join}>
        <input
          className="code-input"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="e.g. 7KX2M9"
          maxLength={12}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-label="Project invite code"
        />
        <button className="btn primary" disabled={busy || !code.trim()}>
          {busy ? 'Joining…' : <>Enter <ArrowRight size={15} /></>}
        </button>
      </form>
      {error && <div className="form-error">{error}</div>}
      {pending && (
        <div className="join-pending">
          Request sent — your team lead must approve you before you can enter.
          The project will appear under "Your projects" once approved.
        </div>
      )}
    </div>
  )

  return (
    <div className="home-page">
      <header className="top-bar">
        <Link className="logo-link" to="/home" title="Go to home">TaskFlow</Link>
        <ProfileMenu />
      </header>

      <main className="home-center wide">
        <h1>Welcome, {user?.name}</h1>
        <p className="home-sub">
          Your projects and team are on one page — pick a project to see its team lead and members.
        </p>

        <ProjectBoard
          projects={projects}
          setProjects={setProjects}
          canManage={false}
          onOpen={(p) => navigate(`/project/${p.id}`)}
          leftTop={joinPanel}
        />
      </main>
    </div>
  )
}
