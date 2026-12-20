import React, { useEffect, useState } from 'react'
import api, { ROLE_LABELS, STATUS_LABELS, STATUS_CLASS, formatWhen, errorMessage } from '../api'
import { UserAvatar } from './Avatar'
import { ArrowRight, Check, Copy, Trash } from './Icons'

/**
 * Home workspace shared by team leads and team members:
 * projects on the left, the selected project's team on the right.
 * Team leads additionally get project management actions.
 */
export default function ProjectBoard({ projects, setProjects, canManage, onOpen, leftTop, focusId }) {
  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [members, setMembers] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [removingId, setRemovingId] = useState(null)
  const [armedRemoveId, setArmedRemoveId] = useState(null)

  // After creating a project, focus it right away.
  useEffect(() => {
    if (focusId) setSelectedId(focusId)
  }, [focusId])

  // Keep the selection valid when the list loads or a project is closed.
  useEffect(() => {
    if (projects.length === 0) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !projects.some((p) => p.id === selectedId)) {
      setSelectedId(projects[0].id)
    }
  }, [projects, selectedId])

  // Load the selected project + its members.
  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      setMembers(null)
      return
    }
    let alive = true
    setLoading(true)
    setError('')
    setCopied(false)
    setConfirmClose(false)
    setArmedRemoveId(null)
    Promise.all([
      api.get(`/projects/${selectedId}`),
      api.get(`/projects/${selectedId}/members`)
    ])
      .then(([d, m]) => {
        if (!alive) return
        setDetail(d.data)
        setMembers(m.data)
      })
      .catch((err) => {
        if (alive) setError(errorMessage(err))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => { alive = false }
  }, [selectedId])

  async function copyCode() {
    if (!detail) return
    try {
      await navigator.clipboard.writeText(detail.inviteCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard not available */
    }
  }

  async function changeCode() {
    if (!detail || busy) return
    setBusy(true)
    setError('')
    try {
      const { data } = await api.put(`/projects/${detail.id}/invite-code`)
      setDetail(data)
      setProjects((prev) => prev.map((p) => (p.id === data.id ? { ...p, inviteCode: data.inviteCode } : p)))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function closeProject() {
    if (!detail || busy) return
    setBusy(true)
    setError('')
    try {
      await api.delete(`/projects/${detail.id}`)
      const remaining = projects.filter((p) => p.id !== detail.id)
      setProjects(remaining)
      setDetail(null)
      setMembers(null)
      setConfirmClose(false)
      setSelectedId(remaining[0]?.id ?? null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function removeMember(member) {
    if (!detail || busy) return
    if (armedRemoveId !== member.id) {
      setArmedRemoveId(member.id)
      return
    }
    setRemovingId(member.id)
    setError('')
    try {
      await api.delete(`/projects/${detail.id}/members/${member.id}`)
      setMembers((prev) => (prev || []).filter((m) => m.id !== member.id))
      setProjects((prev) => prev.map((p) => (
        p.id === detail.id ? { ...p, memberCount: Math.max(0, (p.memberCount || 1) - 1) } : p
      )))
      setArmedRemoveId(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setRemovingId(null)
    }
  }

  const selectedSummary = projects.find((p) => p.id === selectedId)
  const lead = detail
    ? (members || []).find((m) => m.id === detail.createdById) || {
        id: detail.createdById,
        name: detail.createdByName,
        role: 'TEAM_LEAD'
      }
    : null
  const teamMembers = detail
    ? (members || []).filter((m) => m.id !== detail.createdById)
    : []

  return (
    <div className="home-board">
      <aside className="home-board-list admin-panel">
        {leftTop}
        <div className="panel-card-head">
          <h2>Your projects</h2>
          <span className="board-count">{projects.length}</span>
        </div>
        {projects.length === 0 ? (
          <div className="panel-empty">
            {canManage ? 'No projects yet — create your first project.' : 'No projects yet — join one with an invite code.'}
          </div>
        ) : (
          <div className="project-table">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`project-row board-row ${p.id === selectedId ? 'selected' : ''}`}
                onClick={() => setSelectedId(p.id)}
              >
                <div className="project-cell main">
                  <strong>{p.name}</strong>
                  <small>{p.repoOwner ? `${p.repoOwner}/${p.repoName}` : 'No repository connected yet'}</small>
                </div>
                <div className="board-row-meta">
                  <small>{p.memberCount} {p.memberCount === 1 ? 'member' : 'members'}</small>
                </div>
              </button>
            ))}
          </div>
        )}
      </aside>

      <section className="home-board-detail admin-panel">
        {!selectedId && (
          <div className="panel-empty">Select a project on the left to see its team lead and members.</div>
        )}
        {selectedId && loading && !detail && <div className="panel-loading">Loading project…</div>}
        {detail && (
          <>
            <div className="board-head">
              <div>
                <h2>{detail.name}</h2>
                <p className="board-repo">
                  {detail.repoOwner && detail.repoName ? (
                    <a href={`https://github.com/${detail.repoOwner}/${detail.repoName}`} target="_blank" rel="noreferrer">
                      {detail.repoOwner}/{detail.repoName}
                    </a>
                  ) : (
                    'No repository connected yet'
                  )}
                </p>
              </div>
              <button className="btn primary sm" onClick={() => onOpen(selectedSummary || detail)}>
                Open project <ArrowRight size={14} />
              </button>
            </div>

            <div className="board-code-row">
              <div className="board-code">
                <span className="board-label">Invite code</span>
                <code>{detail.inviteCode}</code>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={copyCode}
                  title="Copy invite code"
                  aria-label="Copy invite code"
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                </button>
              </div>
              {canManage && (
                <button className="btn sm" onClick={changeCode} disabled={busy}>
                  Change code
                </button>
              )}
              {canManage && !confirmClose && (
                <button className="btn sm danger" onClick={() => setConfirmClose(true)}>
                  <Trash size={14} /> Close project
                </button>
              )}
            </div>

            {canManage && confirmClose && (
              <div className="warn-note board-confirm">
                <span>
                  Close <strong>{detail.name}</strong>? This removes the project, its chat and team for everyone.
                </span>
                <button className="btn sm danger" onClick={closeProject} disabled={busy}>
                  {busy ? 'Closing…' : 'Close project'}
                </button>
                <button className="btn sm ghost" onClick={() => setConfirmClose(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            )}

            <section className="board-team">
              <h3 className="team-heading">Team Lead</h3>
              {lead ? (
                <div className="board-person lead">
                  <UserAvatar name={lead.name} avatar={lead.avatar} className="sm" />
                  <div className="board-person-info">
                    <strong>{lead.name}</strong>
                    {lead.email && <small>{lead.email}</small>}
                  </div>
                  {lead.status && (
                    <span className={`badge badge-status ${STATUS_CLASS[lead.status] || ''}`}>
                      {STATUS_LABELS[lead.status] || lead.status}
                    </span>
                  )}
                  <span className="badge badge-role">Team Lead</span>
                </div>
              ) : (
                <div className="panel-loading">Loading team…</div>
              )}

              <h3 className="team-heading board-team-head">
                Team Members <span className="board-count">{teamMembers.length}</span>
              </h3>
              {members === null && <div className="panel-loading">Loading team…</div>}
              {members !== null && teamMembers.length === 0 && (
                <div className="panel-empty">No team members have joined yet. Share the invite code.</div>
              )}
              {teamMembers.map((m) => (
                <div key={m.id} className="board-person">
                  <UserAvatar name={m.name} avatar={m.avatar} className="sm" />
                  <div className="board-person-info">
                    <strong>{m.name}</strong>
                    <small>{m.email}</small>
                  </div>
                  {m.status && (
                    <span className={`badge badge-status ${STATUS_CLASS[m.status] || ''}`}>
                      {STATUS_LABELS[m.status] || m.status}
                    </span>
                  )}
                  <span className="badge badge-role">{ROLE_LABELS[m.role] || m.role}</span>
                  {canManage && (
                    <button
                      type="button"
                      className={`btn sm ${armedRemoveId === m.id ? 'danger' : 'ghost'}`}
                      disabled={removingId === m.id}
                      onClick={() => removeMember(m)}
                      title={armedRemoveId === m.id ? `Confirm removing ${m.name}` : `Remove ${m.name} from this project`}
                    >
                      {removingId === m.id ? 'Removing…' : armedRemoveId === m.id ? 'Confirm remove' : 'Remove'}
                    </button>
                  )}
                </div>
              ))}
            </section>

            {detail.createdAt && (
              <p className="board-created">Created by {detail.createdByName} · {formatWhen(detail.createdAt)}</p>
            )}
            {error && <div className="form-error">{error}</div>}
          </>
        )}
        {selectedId && !loading && !detail && error && <div className="form-error">{error}</div>}
      </section>
    </div>
  )
}
