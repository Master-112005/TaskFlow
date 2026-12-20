import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api, { errorMessage } from '../api'
import { useAuth } from '../AuthContext'
import ProfileMenu from '../components/ProfileMenu'
import { ArrowLeft } from '../components/Icons'
import Chat from '../components/Chat'
import ActionsPanel from '../components/ActionsPanel'
import GitHubPanel from '../components/GitHubPanel'
import JoinRequestsPanel from '../components/JoinRequestsPanel'
import RepoPicker from '../components/RepoPicker'
import TeamPanel from '../components/TeamPanel'

export default function ProjectPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [project, setProject] = useState(null)
  const [error, setError] = useState('')
  const [panel, setPanel] = useState(null) // null | 'issues' | 'pulls' | 'actions' | 'requests'
  // phones only: the team/details panel is its own full-screen view (bottom tab bar)
  const [teamOpen, setTeamOpen] = useState(false)
  const [codeCopied, setCodeCopied] = useState(false)
  // private chat partner (MemberDto) — shared by the chat area and the team panel
  const [dmUser, setDmUser] = useState(null)
  // lead flow: connect GitHub, then pick the repository for a repo-less project
  const [repoPickerOpen, setRepoPickerOpen] = useState(false)
  const [attachBusy, setAttachBusy] = useState(false)
  const [setupNote, setSetupNote] = useState('')

  // Normal users must have their own GitHub account connected BEFORE entering
  // a project (their issues/PRs are made under their account).
  useEffect(() => {
    if (user && user.userType === 'NORMAL' && !user.githubConnected) {
      navigate('/profile?connect=first', { replace: true })
    }
  }, [user, navigate])

  useEffect(() => {
    api.get(`/projects/${id}`)
      .then((res) => setProject(res.data))
      .catch((err) => setError(errorMessage(err)))
  }, [id])

  // Returning from the GitHub OAuth connect started from this page:
  // a repo-less project goes straight into the repository picker; a project
  // that already has a repo just reloads (the fresh token heals Issues/PRs).
  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get('github')
    if (status === 'connected' || status === 'already') {
      // clean the URL without reloading
      window.history.replaceState({}, '', `/project/${id}`)
      api.get(`/projects/${id}`).then((res) => {
        setProject(res.data)
        if (status === 'connected' && !(res.data.repoOwner && res.data.repoName)) {
          setRepoPickerOpen(true)
        } else {
          setSetupNote(status === 'connected'
            ? `GitHub account connected — repository connection refreshed.`
            : `GitHub account is already connected to TaskFlow.`)
        }
      }).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  async function connectGitHub() {
    setError('')
    setSetupNote('')
    try {
      const { data } = await api.get('/github/connect-url', { params: { returnTo: `/project/${id}` } })
      window.location.href = data.url
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function attachRepo(owner, name, accountId) {
    setAttachBusy(true)
    setSetupNote('')
    try {
      const { data } = await api.post(`/projects/${id}/repo`, {
        repoOwner: owner,
        repoName: name,
        accountId: accountId || undefined
      })
      setProject(data)
      setRepoPickerOpen(false)
      setSetupNote(`Repository ${data.repoOwner}/${data.repoName} connected — Issues, Pull Requests and Actions are now available.`)
    } catch (err) {
      throw err // RepoPicker shows the error inline
    } finally {
      setAttachBusy(false)
    }
  }

  // Bottom tab bar (phones): Chat, Issues, Pull requests, Actions, Team (+ Requests for admins)
  function openView(view) {
    if (view === 'team') {
      setPanel(null)
      setTeamOpen(true)
    } else {
      setTeamOpen(false)
      setPanel(view === 'chat' ? null : view)
    }
  }

  function copyInvite(code) {
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {})
    setCodeCopied(true)
    setTimeout(() => setCodeCopied(false), 1600)
  }

  if (error) {
    return (
      <div className="home-page">
        <header className="top-bar">
          <div className="top-left">
            <button className="back-btn" onClick={() => navigate(-1)} title="Go back" aria-label="Go back">
              <ArrowLeft size={18} />
            </button>
            <Link className="logo-link" to={user?.userType === 'ADMIN' ? '/admin' : '/home'} title="Go to home">TaskFlow</Link>
          </div>
          <ProfileMenu />
        </header>
        <main className="home-center"><div className="form-error">{error}</div></main>
      </div>
    )
  }

  if (!project) {
    return <div className="page-loading">Loading project…</div>
  }

  const isAdmin = user?.userType === 'ADMIN'
  const hasRepo = Boolean(project.repoOwner && project.repoName)

  const mobileItems = [
    { id: 'chat', label: 'Chat', icon: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z' },
    ...(hasRepo ? [
      { id: 'issues', label: 'Issues', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16.5v.01' },
      { id: 'pulls', label: 'Pulls', icon: 'M6 3v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9v3a3 3 0 0 1-3 3h-3' },
      { id: 'actions', label: 'Actions', icon: 'M6 4l14 8-14 8z' }
    ] : []),
    ...(isAdmin ? [{ id: 'requests', label: 'Requests', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6' }] : []),
    { id: 'team', label: 'Team', icon: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2.5 21c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5M17 4.5a4 4 0 0 1 0 7M19 15.5c1.3.7 2.2 2.3 2.5 5.5' }
  ]
  const currentView = teamOpen ? 'team' : (panel || 'chat')

  return (
    <div className="project-page">
      <header className="top-bar">
        <div className="top-left">
          <button className="back-btn" onClick={() => navigate(-1)} title="Go back" aria-label="Go back">
            <ArrowLeft size={18} />
          </button>
          <div className="project-heading">
            <strong>{project.name}</strong>
            <small>{hasRepo ? `${project.repoOwner}/${project.repoName}` : 'No repository connected yet'}</small>
          </div>
          {isAdmin && (
            <button
              type="button"
              className="invite-pill"
              title="Copy invite code"
              onClick={() => copyInvite(project.inviteCode)}
            >
              <span className="invite-label">{codeCopied ? 'Copied' : 'Invite code'}</span>
              <span className="invite-value">{project.inviteCode}</span>
            </button>
          )}
        </div>
        <div className="top-right project-tabs">
          {hasRepo && (
            <>
              <button
                className={`btn plain ${panel === 'issues' ? 'active' : ''}`}
                aria-pressed={panel === 'issues'}
                onClick={() => setPanel(panel === 'issues' ? null : 'issues')}
              >
                Issues
              </button>
              <button
                className={`btn plain ${panel === 'pulls' ? 'active' : ''}`}
                aria-pressed={panel === 'pulls'}
                onClick={() => setPanel(panel === 'pulls' ? null : 'pulls')}
              >
                Pull Requests
              </button>
              <button
                className={`btn plain ${panel === 'actions' ? 'active' : ''}`}
                aria-pressed={panel === 'actions'}
                onClick={() => setPanel(panel === 'actions' ? null : 'actions')}
              >
                Actions
              </button>
            </>
          )}
          {isAdmin && (
            <button
              className={`btn plain ${panel === 'requests' ? 'active' : ''}`}
              aria-pressed={panel === 'requests'}
              onClick={() => setPanel(panel === 'requests' ? null : 'requests')}
            >
              Requests
            </button>
          )}
          <ProfileMenu />
        </div>
      </header>

      {!hasRepo && (
        <div className="repo-setup-banner">
          {isAdmin ? (
            <>
              <span>
                This project has no GitHub repository yet. Connect your GitHub account, then pick
                the repository — after that Issues, Pull Requests, Actions and the invite-code flow work as usual.
              </span>
              <div className="repo-setup-actions">
                <button className="btn primary sm" onClick={connectGitHub}>Connect GitHub</button>
                <button className="btn sm" onClick={() => setRepoPickerOpen(true)}>
                  {project.githubToken ? 'Change repository' : 'Select repository'}
                </button>
              </div>
              {setupNote && <div className="github-note">{setupNote}</div>}
            </>
          ) : (
            <span>The team lead hasn't connected a GitHub repository for this project yet.</span>
          )}
        </div>
      )}

      <div className="project-body">
        <main className="chat-area">
          <Chat projectId={project.id} dmUser={dmUser} onDmUser={setDmUser} />
        </main>
        {panel === 'requests' && (
          <JoinRequestsPanel project={project} onClose={() => setPanel(null)} />
        )}
        {panel === 'actions' && hasRepo && (
          <ActionsPanel project={project} onClose={() => setPanel(null)} />
        )}
        {panel && panel !== 'requests' && panel !== 'actions' && hasRepo && (
          <GitHubPanel mode={panel} project={project} onClose={() => setPanel(null)} />
        )}
        <div className={`team-slot ${teamOpen ? 'open' : ''}`}>
          <TeamPanel
            project={project}
            onOpenChat={(u) => { setDmUser(u); setTeamOpen(false); setPanel(null) }}
          />
        </div>
      </div>

      <nav className="mobile-nav" aria-label="Project sections">
        {mobileItems.map((it) => (
          <button
            key={it.id}
            type="button"
            className={`mobile-nav-item ${currentView === it.id ? 'active' : ''}`}
            aria-current={currentView === it.id ? 'page' : undefined}
            onClick={() => openView(it.id)}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={it.icon} />
            </svg>
            <span>{it.label}</span>
          </button>
        ))}
      </nav>

      {repoPickerOpen && (
        <RepoPicker
          onClose={() => setRepoPickerOpen(false)}
          onPick={attachRepo}
        />
      )}
    </div>
  )
}
