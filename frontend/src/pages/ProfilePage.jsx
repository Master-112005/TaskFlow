import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import api, { ROLE_LABELS, formatWhen, errorMessage } from '../api'
import { useAuth } from '../AuthContext'
import ProfileMenu from '../components/ProfileMenu'
import { UserAvatar, AVATAR_KEYS, AvatarImage } from '../components/Avatar'
import { ArrowLeft, X, Trash } from '../components/Icons'

export default function ProfilePage() {
  const { user, refresh } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [name, setName] = useState(user?.name || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [savingAvatar, setSavingAvatar] = useState(false)
  const [avatarError, setAvatarError] = useState('')
  // password change: collapsed behind a button until clicked
  const [pwOpen, setPwOpen] = useState(false)
  const [pwBusy, setPwBusy] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwSaved, setPwSaved] = useState(false)

  // linked GitHub / LinkedIn accounts (all users — normal users get 1 GitHub account, admins 3)
  const isAdmin = user?.userType === 'ADMIN'
  const githubLimit = isAdmin ? 3 : 1
  const [accounts, setAccounts] = useState(null)
  const [accountsError, setAccountsError] = useState('')
  const [removingId, setRemovingId] = useState(null)
  const [connecting, setConnecting] = useState(false)
  // "Add account" chooser: GitHub (OAuth) or LinkedIn (paste profile link)
  const [chooseOpen, setChooseOpen] = useState(false)
  const [linkedinOpen, setLinkedinOpen] = useState(false)
  const [linkedinUrl, setLinkedinUrl] = useState('')
  const [addingLinkedIn, setAddingLinkedIn] = useState(false)
  // message shown after returning from the GitHub OAuth flow
  const [githubNote, setGithubNote] = useState(null)

  // two-step removal: click × -> warning with OK -> OK arms -> click × again to remove
  const [warnAccount, setWarnAccount] = useState(null)
  const [armedAccountId, setArmedAccountId] = useState(null)

  // projects created by this admin (profile "Projects" panel)
  const [projects, setProjects] = useState([])
  const [warnProject, setWarnProject] = useState(null)
  const [armedProjectId, setArmedProjectId] = useState(null)
  const [deletingProjectId, setDeletingProjectId] = useState(null)

  const githubCount = accounts?.filter((a) => a.provider === 'GITHUB').length ?? 0

  useEffect(() => {
    api.get('/github/accounts')
      .then((res) => setAccounts(res.data))
      .catch((err) => setAccountsError(errorMessage(err)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Projects this admin created (profile "Projects" panel)
  useEffect(() => {
    if (!isAdmin) return
    api.get('/projects/created')
      .then((res) => setProjects(res.data))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin])

  // Returning from the GitHub OAuth flow ("Add account")
  useEffect(() => {
    const status = searchParams.get('github')
    const login = searchParams.get('login')
    if (status === 'connected') {
      setGithubNote(`GitHub account ${login} linked successfully.`)
      refresh().catch(() => {})
      api.get('/github/accounts')
        .then((res) => setAccounts(res.data))
        .catch(() => {})
      setSearchParams({}, { replace: true })
      // A normal user who just connected (first-login flow) continues home.
      if (user?.userType === 'NORMAL') {
        navigate('/home', { replace: true })
      }
    } else if (status === 'already') {
      setGithubNote(
        <span>
          {login} was already linked — its connection was refreshed. To add a different GitHub
          account, click Add account again and pick that account in GitHub's account picker.
        </span>
      )
      setSearchParams({}, { replace: true })
    } else if (status === 'error') {
      setAccountsError('GitHub connection failed or was cancelled. Please try again.')
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // First sign-in for a normal user: GitHub must be connected before projects.
  useEffect(() => {
    if (searchParams.get('connect') === 'first') {
      setChooseOpen(true)
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Pick an avatar on the profile page: saved immediately, click again to clear.
  async function chooseAvatar(key) {
    if (savingAvatar) return
    const next = user?.avatar === key ? '' : key
    setSavingAvatar(true)
    setAvatarError('')
    try {
      await api.put('/auth/profile', { name: user.name, avatar: next })
      await refresh()
    } catch (err) {
      setAvatarError(errorMessage(err))
    } finally {
      setSavingAvatar(false)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      const trimmed = name.trim()
      await api.put('/auth/profile', { name: trimmed })
      await refresh()
      setName(trimmed)
      setSaved(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitPassword(e) {
    e.preventDefault()
    setPwBusy(true)
    setPwError('')
    setPwSaved(false)
    try {
      await api.put('/auth/profile', {
        name: user?.name,
        currentPassword,
        newPassword
      })
      setCurrentPassword('')
      setNewPassword('')
      setPwOpen(false)
      setPwSaved(true)
    } catch (err) {
      setPwError(errorMessage(err))
    } finally {
      setPwBusy(false)
    }
  }

  function openPassword() {
    setPwSaved(false)
    setPwError('')
    setPwOpen(true)
  }

  function closePassword() {
    setCurrentPassword('')
    setNewPassword('')
    setPwError('')
    setPwOpen(false)
  }

  // Start the GitHub OAuth flow to link one more account; come back to this page.
  // With an account already linked, GitHub's account picker is forced so the
  // user can connect another GitHub account WITHOUT logging out of the first.
  async function addAccount() {
    setConnecting(true)
    setAccountsError('')
    setGithubNote(null)
    try {
      const params = { returnTo: '/profile' }
      if (githubCount > 0) params.picker = 'select'
      const { data } = await api.get('/github/connect-url', { params })
      window.location.href = data.url
    } catch (err) {
      setAccountsError(errorMessage(err))
      setConnecting(false)
    }
  }

  // Save a pasted LinkedIn profile link — no OAuth needed
  async function submitLinkedIn(e) {
    e.preventDefault()
    if (addingLinkedIn) return
    setAddingLinkedIn(true)
    setAccountsError('')
    try {
      const { data } = await api.post('/accounts/linkedin', { url: linkedinUrl.trim() })
      setAccounts((prev) => [...(prev || []), data])
      setLinkedinUrl('')
      setLinkedinOpen(false)
      setChooseOpen(false)
    } catch (err) {
      setAccountsError(errorMessage(err))
    } finally {
      setAddingLinkedIn(false)
    }
  }

  // Remove one linked account; the list is refreshed afterwards
  async function removeAccount(account) {
    setRemovingId(account.id)
    setAccountsError('')
    try {
      const { data } = await api.post(`/github/accounts/${account.id}/remove`)
      setAccounts((prev) => prev.filter((a) => a.id !== account.id))
      // when the active account changed, githubConnected may change too
      if (data.activeChanged) {
        await refresh()
      }
    } catch (err) {
      setAccountsError(errorMessage(err))
    } finally {
      setRemovingId(null)
    }
  }

  // Two-step removal of a linked account: click × -> warning with OK ->
  // OK arms the row -> click × again to actually remove. Every time.
  function requestRemoveAccount(account) {
    if (armedAccountId === account.id) {
      setArmedAccountId(null)
      setWarnAccount(null)
      removeAccount(account)
    } else {
      setWarnAccount(account)
      setArmedAccountId(null)
    }
  }

  function confirmRemoveAccount() {
    setArmedAccountId(warnAccount?.id || null)
    setWarnAccount(null)
  }

  async function deleteProject(project) {
    setDeletingProjectId(project.id)
    setAccountsError('')
    try {
      await api.delete(`/projects/${project.id}`)
      setProjects((prev) => prev.filter((p) => p.id !== project.id))
      setArmedProjectId(null)
      setWarnProject(null)
    } catch (err) {
      setAccountsError(errorMessage(err))
    } finally {
      setDeletingProjectId(null)
    }
  }

  // Two-step project delete: dustbin -> warning with OK -> OK arms ->
  // dustbin again -> deleted. Every time.
  function requestDeleteProject(project) {
    if (armedProjectId === project.id) {
      deleteProject(project)
    } else {
      setWarnProject(project)
      setArmedProjectId(null)
    }
  }

  function confirmDeleteProject() {
    setArmedProjectId(warnProject?.id || null)
    setWarnProject(null)
  }

  const count = accounts?.length ?? 0
  return (
    <div className="home-page">
      <header className="top-bar">
        <div className="top-left">
          <button className="back-btn" onClick={() => navigate(-1)} title="Go back" aria-label="Go back">
            <ArrowLeft size={18} />
          </button>
          <Link className="logo-link" to={isAdmin ? '/admin' : '/home'} title="Go to home">TaskFlow</Link>
        </div>
        <ProfileMenu />
      </header>

      <main className="profile-wrap">
        {user?.userType === 'NORMAL' && !user?.githubConnected && (
          <div className="first-connect-note">
            Connect your GitHub account below to continue — issues and pull requests you create
            will be made under your own GitHub account. You can enter projects once it is connected.
          </div>
        )}
        <div className="profile-grid">
          {/* left: profile */}
          <div className="profile-card">
            <aside className="profile-side">
              <UserAvatar name={name} avatar={user?.avatar} className="xl" />
              <div className="profile-avatar-picker" role="group" aria-label="Choose avatar">
                {AVATAR_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`avatar-option ${user?.avatar === key ? 'selected' : ''}`}
                    onClick={() => chooseAvatar(key)}
                    disabled={savingAvatar}
                    title={user?.avatar === key ? 'Back to initials' : 'Use this avatar'}
                    aria-label={user?.avatar === key ? 'Use initials instead' : 'Use this avatar'}
                  >
                    <AvatarImage id={key} />
                  </button>
                ))}
              </div>
              {user?.avatar && (
                <button
                  type="button"
                  className="avatar-reset"
                  onClick={() => chooseAvatar(user.avatar)}
                  disabled={savingAvatar}
                >
                  Use initials instead
                </button>
              )}
              {avatarError && <div className="form-error">{avatarError}</div>}
              <h2 className="profile-side-name">{name}</h2>
              <div className="profile-side-email">{user?.email}</div>
              <div className="profile-side-badges">
                <span className={`badge ${user?.userType === 'ADMIN' ? 'badge-admin' : 'badge-normal'}`}>
                  {user?.userType === 'ADMIN' ? 'Team Lead' : 'Team Member'}
                </span>
                {user?.role !== 'TEAM_LEAD' && (
                  <span className="badge badge-role">{ROLE_LABELS[user?.role] || user?.role}</span>
                )}
              </div>
              {user?.createdAt && (
                <div className="profile-side-since">Member since {formatWhen(user.createdAt)}</div>
              )}
            </aside>
            <div className="profile-form">
              <form className="account-form" onSubmit={submit}>
                <h3 className="team-heading">Account details</h3>
                <label htmlFor="profile-name">Name</label>
                <input
                  id="profile-name"
                  value={name}
                  onChange={(e) => { setName(e.target.value); setSaved(false) }}
                  required
                  minLength={2}
                />

                <label htmlFor="profile-email">Email</label>
                <input id="profile-email" value={user?.email || ''} disabled />
                <p className="hint">Email is your login and cannot be changed.</p>

                {saved && <p className="profile-saved">Profile saved.</p>}
                {error && <div className="form-error">{error}</div>}

                {name.trim() !== (user?.name || '') && (
                  <button className="btn primary" disabled={busy}>
                    {busy ? 'Saving…' : 'Save changes'}
                  </button>
                )}
              </form>

              <section className="password-section">
                <h3 className="team-heading">Change password</h3>
                {!pwOpen ? (
                  <>
                    {pwSaved && <p className="profile-saved">Password changed.</p>}
                    <button type="button" className="btn" onClick={openPassword}>
                      Change password
                    </button>
                  </>
                ) : (
                  <form className="password-form" onSubmit={submitPassword}>
                    <label htmlFor="current-password">Current password</label>
                    <input
                      id="current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter your current password"
                      autoComplete="current-password"
                      required
                    />

                    <label htmlFor="new-password">New password</label>
                    <input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      minLength={6}
                      autoComplete="new-password"
                      required
                    />

                    {pwError && <div className="form-error">{pwError}</div>}

                    <div className="password-actions">
                      <button className="btn primary" disabled={pwBusy}>
                        {pwBusy ? 'Saving…' : 'OK'}
                      </button>
                      <button type="button" className="btn ghost" onClick={closePassword} disabled={pwBusy}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </section>
            </div>
          </div>

          {/* right column: linked accounts, with created projects below them */}
          <div className="profile-right">
          <section className="admin-panel github-accounts">
            <div className="panel-card-head">
              <h2>Accounts</h2>
              <button className="btn sm" onClick={() => { setChooseOpen(!chooseOpen); setLinkedinOpen(false) }} disabled={connecting}>
                {connecting ? 'Opening GitHub…' : 'Add account'}
              </button>
            </div>
            <p className="hint">
              {count === 0
                ? 'No account linked yet.'
                : `${count} account${count === 1 ? '' : 's'} linked to this profile.`}
            </p>

            {/* chooser: GitHub via OAuth, LinkedIn via pasted profile link */}
            {chooseOpen && (
              <div className="account-chooser">
                <button
                  className="btn account-btn"
                  onClick={addAccount}
                  disabled={connecting || githubCount >= githubLimit}
                  title={githubCount >= githubLimit ? 'GitHub limit reached — remove your account first' : 'Connect with GitHub OAuth'}
                >
                  <strong>GitHub</strong>
                  <small>
                    {githubCount >= githubLimit
                      ? isAdmin
                        ? 'Limit reached — up to 3 GitHub accounts. Remove one first.'
                        : 'Limit reached — normal users link one GitHub account. Remove it first.'
                        : githubCount > 0
                          ? 'GitHub shows the account picker — pick the account to add, no logout needed'
                          : isAdmin
                            ? 'Connect with one click (OAuth)'
                            : 'Issues and pull requests you create will be made as this account'}
                  </small>
                </button>
                <button
                  className="btn account-btn"
                  onClick={() => setLinkedinOpen(!linkedinOpen)}
                >
                  <strong>LinkedIn</strong>
                  <small>Paste your LinkedIn profile link</small>
                </button>
              </div>
            )}

              {/* LinkedIn: paste the profile link */}
              {linkedinOpen && (
                <form className="linkedin-form" onSubmit={submitLinkedIn}>
                  <input
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://www.linkedin.com/in/your-name"
                    required
                  />
                  <div className="linkedin-actions">
                    <button className="btn primary sm" disabled={addingLinkedIn}>
                      {addingLinkedIn ? 'Adding…' : 'Add'}
                    </button>
                    <button type="button" className="btn sm" onClick={() => setLinkedinOpen(false)}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {accounts === null && !accountsError && <div className="panel-loading">Loading accounts…</div>}

              {accounts && accounts.length === 0 && !accountsError && (
                <div className="panel-empty">Add your first account with "Add account".</div>
              )}

              {accounts && accounts.map((a) => (
                <div key={a.id} className="linked-account-row">
                  <div className="linked-info">
                    {a.provider === 'LINKEDIN' ? (
                      <a href={a.username} target="_blank" rel="noreferrer" className="linkedin-link">
                        {a.username.replace(/^https?:\/\/(www\.)?/i, '')}
                      </a>
                    ) : (
                      <strong>{a.username}</strong>
                    )}
                    <small>
                      {a.provider === 'LINKEDIN' ? 'LinkedIn profile' : a.active ? 'Active account' : 'Linked'}
                      {a.connectedAt ? ` · since ${formatWhen(a.connectedAt)}` : ''}
                    </small>
                  </div>
                  <button
                    className="member-remove"
                    title={
                      armedAccountId === a.id
                        ? `Click again to remove ${a.provider === 'LINKEDIN' ? 'this LinkedIn profile' : a.username}`
                        : `Remove ${a.provider === 'LINKEDIN' ? 'this LinkedIn profile' : a.username}`
                    }
                    disabled={removingId === a.id}
                    onClick={() => requestRemoveAccount(a)}
                    aria-label={`Remove ${a.provider === 'LINKEDIN' ? 'this LinkedIn profile' : a.username}`}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}

              {warnAccount && (
                <div className="warn-note">
                  <span>
                    Remove {warnAccount.provider === 'LINKEDIN'
                      ? 'this LinkedIn profile'
                      : `the GitHub account ${warnAccount.username}`}
                    ? Issues and pull requests you made with it will fall back to the project's
                    account. Press OK, then click remove again to delete it.
                  </span>
                  <button className="btn sm warn-ok" onClick={confirmRemoveAccount}>OK</button>
                </div>
              )}

              {githubNote && <div className="github-note">{githubNote}</div>}
              {accountsError && <div className="form-error">{accountsError}</div>}
          </section>

          {/* below accounts: projects this admin created, with delete (dustbin) */}
          {isAdmin && (
            <section className="admin-panel github-accounts profile-projects">
              <div className="panel-card-head">
                <h2>Projects</h2>
              </div>
              <p className="hint">
                {projects.length === 0
                  ? 'No projects created yet.'
                  : `${projects.length} project${projects.length === 1 ? '' : 's'} created by you.`}
              </p>

              {warnProject && (
                <div className="warn-note">
                  <span>
                    Delete the project <strong>{warnProject.name}</strong>? Its members and join
                    requests are removed with it — the GitHub repository itself is not touched.
                    Press OK, then click the bin again to delete.
                  </span>
                  <button className="btn sm warn-ok" onClick={confirmDeleteProject}>OK</button>
                </div>
              )}

              {projects.map((p) => (
                <div key={p.id} className="profile-project-row">
                  <div className="linked-info">
                    <strong>{p.name}</strong>
                    <small>
                      {p.repoOwner ? `${p.repoOwner}/${p.repoName}` : 'No repository connected yet'}
                      {` · ${p.memberCount} member${p.memberCount === 1 ? '' : 's'}`}
                    </small>
                  </div>
                  <button
                    className={`dustbin-btn ${armedProjectId === p.id ? 'armed' : ''}`}
                    title={armedProjectId === p.id ? `Click again to delete ${p.name}` : `Delete ${p.name}`}
                    disabled={deletingProjectId === p.id}
                    onClick={() => requestDeleteProject(p)}
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))}
            </section>
          )}
          </div>
        </div>
      </main>
    </div>
  )
}
