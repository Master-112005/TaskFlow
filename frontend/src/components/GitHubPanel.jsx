import React, { useEffect, useMemo, useState } from 'react'
import api, { formatWhen, errorMessage } from '../api'
import { X, RefreshCw, Plus, ChevronLeft } from './Icons'

// Last list shown per project + panel. Re-opening a panel shows it instantly while the
// fresh list loads in the background (stale-while-revalidate).
const listCache = new Map()
// Repository labels (name + colour) per project — they change rarely.
const labelsCache = new Map()

const ISSUE_TABS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'closed', label: 'Closed' }
]
const PULL_TABS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'merged', label: 'Merged' },
  { id: 'closed', label: 'Closed' },
  { id: 'draft', label: 'Draft' }
]

const ISSUE_SORTS = [
  { id: 'newest', label: 'Newest' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'updated', label: 'Recently updated' },
  { id: 'comments', label: 'Most commented' }
]
const PULL_SORTS = [
  { id: 'newest', label: 'Newest' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'updated', label: 'Recently updated' }
]

// Stable colour tone for a label when the repo label has no colour.
const LABEL_TONES = ['label-blue', 'label-green', 'label-amber', 'label-purple', 'label-red', 'label-cyan']
function labelToneClass(label) {
  let h = 0
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) >>> 0
  return LABEL_TONES[h % LABEL_TONES.length]
}

// GitHub labels carry a hex colour. Render them as a translucent tinted chip with
// readable text on the dark theme (dark colours get lightened for the text).
function labelStyle(name, colors) {
  if (!colors) return null
  const raw = colors[name] || colors[String(name).toLowerCase()]
  if (!raw) return null
  const hex = String(raw).replace('#', '').trim()
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  const lift = (c) => Math.round(c + (255 - c) * 0.62)
  const tr = lum < 0.45 ? lift(r) : r
  const tg = lum < 0.45 ? lift(g) : g
  const tb = lum < 0.45 ? lift(b) : b
  return {
    background: `rgba(${r}, ${g}, ${b}, 0.18)`,
    borderColor: `rgba(${r}, ${g}, ${b}, 0.45)`,
    color: `rgb(${tr}, ${tg}, ${tb})`
  }
}

function LabelChip({ name, display, colors, active = false, onClick, disabled = false, title, className = '' }) {
  const style = labelStyle(name, colors)
  const cls = [
    'gh-label-chip',
    style ? '' : labelToneClass(name),
    active ? 'active' : '',
    className
  ].filter(Boolean).join(' ')
  const text = display || name
  if (onClick) {
    return (
      <button
        type="button"
        className={cls}
        style={style || undefined}
        onClick={onClick}
        disabled={disabled}
        title={title || name}
      >
        {text}
      </button>
    )
  }
  return <span className={cls} style={style || undefined} title={title || name}>{text}</span>
}

function StateIcon({ kind, size = 16 }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true
  }
  if (kind === 'open') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  if (kind === 'closed') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 12.2l2.4 2.4 4.6-5.2" />
      </svg>
    )
  }
  if (kind === 'merged') {
    return (
      <svg {...props}>
        <circle cx="6" cy="5.5" r="2.2" />
        <circle cx="6" cy="18.5" r="2.2" />
        <circle cx="18" cy="5.5" r="2.2" />
        <path d="M6 7.7v8.6M18 7.7v1.8a4.2 4.2 0 0 1-4.2 4.2H9.8" />
      </svg>
    )
  }
  if (kind === 'draft') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
        <path d="M9 12h6" />
      </svg>
    )
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </svg>
  )
}

function stateKeyOf(item, isIssues) {
  if (isIssues) return item.state === 'open' ? 'open' : 'closed'
  if (item.merged) return 'merged'
  if (item.state === 'open') return item.isDraft ? 'draft' : 'open'
  return 'closed'
}

function stateLabel(key) {
  if (key === 'open') return 'Open'
  if (key === 'merged') return 'Merged'
  if (key === 'draft') return 'Draft'
  return 'Closed'
}

function stateClass(key, isIssues) {
  if (key === 'open') return 'gh-state-open'
  if (key === 'merged') return 'gh-state-merged'
  if (key === 'draft') return 'gh-state-draft'
  return isIssues ? 'gh-state-closed' : 'gh-state-unmerged'
}

function toTime(value) {
  if (!value) return 0
  const t = new Date(value).getTime()
  return Number.isNaN(t) ? 0 : t
}

function reviewClass(state) {
  switch (state) {
    case 'APPROVED': return 'run-success'
    case 'CHANGES_REQUESTED': return 'run-failure'
    default: return 'run-neutral'
  }
}

function initialOf(name) {
  return (name || '?').trim().charAt(0).toUpperCase() || '?'
}

/**
 * Slide-in panel for GitHub issues (mode="issues") and pull requests
 * (mode="pulls"): search, sort, state tabs (open / closed / merged / draft),
 * label filters with the repository's label colours, a create form with labels,
 * and an in-app detail view with labels editing, comments, reviews, merge and
 * close/reopen controls.
 */
export default function GitHubPanel({ mode, project, onClose }) {
  const isIssues = mode === 'issues'
  const endpoint = isIssues ? 'issues' : 'pulls'
  const base = `/projects/${project.id}`

  const [items, setItems] = useState(null)
  const [repoLabels, setRepoLabels] = useState(() => labelsCache.get(project.id) || [])
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [branches, setBranches] = useState(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')

  // list filters
  const [tab, setTab] = useState('all')
  const [selectedLabels, setSelectedLabels] = useState([])
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('newest')

  // create form
  const [newTitle, setNewTitle] = useState('')
  const [newBody, setNewBody] = useState('')
  const [newLabels, setNewLabels] = useState([])
  const [newHead, setNewHead] = useState('')
  const [newBase, setNewBase] = useState('')
  const [newDraft, setNewDraft] = useState(false)

  // detail view
  const [detail, setDetail] = useState(null)
  const [comments, setComments] = useState(null)
  const [reviews, setReviews] = useState(null)
  const [detailError, setDetailError] = useState('')
  const [detailBusy, setDetailBusy] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editBody, setEditBody] = useState('')
  const [mergeMethod, setMergeMethod] = useState('merge')
  const [labelInput, setLabelInput] = useState('')
  const [labelBusy, setLabelBusy] = useState(false)

  async function load() {
    const key = `${project.id}:${endpoint}`
    const cached = listCache.get(key)
    setItems(cached ?? null)
    setError('')
    try {
      const { data } = await api.get(`${base}/${endpoint}`)
      listCache.set(key, data)
      setItems(data)
    } catch (e) {
      setError(errorMessage(e))
      if (!cached) setItems([])
    }
  }

  async function loadLabels() {
    const cached = labelsCache.get(project.id)
    if (cached) setRepoLabels(cached)
    try {
      const { data } = await api.get(`${base}/labels`)
      labelsCache.set(project.id, data)
      setRepoLabels(data)
    } catch {
      // labels are optional — chips fall back to tone colours
    }
  }

  useEffect(() => {
    if (!project) return
    load()
    loadLabels()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, endpoint])

  // switching panels resets filters, the form and the detail state
  useEffect(() => {
    setCreating(false)
    setFormError('')
    setDetail(null)
    setEditOpen(false)
    setTab('all')
    setSelectedLabels([])
    setSearch('')
    setSort('newest')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  const labelColors = useMemo(() => {
    const map = {}
    repoLabels.forEach((l) => {
      if (!l || !l.name) return
      if (l.color) {
        map[l.name] = l.color
        map[l.name.toLowerCase()] = l.color
      }
    })
    return map
  }, [repoLabels])

  const allLabels = useMemo(() => {
    const map = new Map()
    repoLabels.forEach((l) => { if (l && l.name) map.set(l.name, l) })
    ;(items || []).forEach((it) => {
      ;(it.labels || []).forEach((name) => {
        if (name && !map.has(name)) map.set(name, { name, color: null })
      })
    })
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [repoLabels, items])

  const counts = useMemo(() => {
    const c = { all: 0, open: 0, closed: 0, merged: 0, draft: 0 }
    ;(items || []).forEach((it) => {
      c.all += 1
      if (isIssues) {
        if (it.state === 'open') c.open += 1
        else c.closed += 1
      } else {
        if (it.state === 'open') {
          c.open += 1
          if (it.isDraft) c.draft += 1
        }
        if (it.merged) c.merged += 1
        if (it.state === 'closed' && !it.merged) c.closed += 1
      }
    })
    return c
  }, [items, isIssues])

  const tabs = isIssues ? ISSUE_TABS : PULL_TABS
  const sorts = isIssues ? ISSUE_SORTS : PULL_SORTS

  function matchesTab(it) {
    if (tab === 'all') return true
    if (isIssues) {
      if (tab === 'open') return it.state === 'open'
      if (tab === 'closed') return it.state !== 'open'
      return true
    }
    if (tab === 'open') return it.state === 'open'
    if (tab === 'merged') return Boolean(it.merged)
    if (tab === 'closed') return it.state === 'closed' && !it.merged
    if (tab === 'draft') return it.state === 'open' && Boolean(it.isDraft)
    return true
  }

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, '')
    let list = [...(items || [])]
    list = list.filter(matchesTab)
    if (selectedLabels.length) {
      list = list.filter((it) => selectedLabels.every((name) => (it.labels || []).includes(name)))
    }
    if (q) {
      list = list.filter((it) =>
        String(it.number).includes(q) ||
        (it.title || '').toLowerCase().includes(q) ||
        (it.author || '').toLowerCase().includes(q) ||
        (it.labels || []).some((l) => l.toLowerCase().includes(q)))
    }
    if (sort === 'oldest') {
      list.sort((a, b) => toTime(a.createdAt) - toTime(b.createdAt))
    } else if (sort === 'updated') {
      list.sort((a, b) => toTime(b.updatedAt || b.createdAt) - toTime(a.updatedAt || a.createdAt))
    } else if (sort === 'comments') {
      list.sort((a, b) => (b.comments || 0) - (a.comments || 0))
    } else {
      list.sort((a, b) => toTime(b.createdAt) - toTime(a.createdAt))
    }
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, tab, selectedLabels, search, sort, isIssues])

  const hasActiveFilters = tab !== 'all' || selectedLabels.length > 0 || search.trim() !== ''

  function clearFilters() {
    setTab('all')
    setSelectedLabels([])
    setSearch('')
  }

  function toggleFilterLabel(name) {
    setSelectedLabels((prev) => prev.includes(name) ? prev.filter((l) => l !== name) : [...prev, name])
  }

  function toggleNewLabel(name) {
    setNewLabels((prev) => prev.includes(name) ? prev.filter((l) => l !== name) : [...prev, name])
  }

  // ---------------------------------------------------------------
  // Create form
  // ---------------------------------------------------------------

  function openForm() {
    setCreating(true)
    setFormError('')
    setNewTitle('')
    setNewBody('')
    setNewLabels([])
    setNewDraft(false)
    setNewHead('')
    setNewBase('')
    if (!isIssues) {
      setBranches(null)
      api.get(`${base}/branches`)
        .then(({ data }) => {
          const sorted = [...data].sort((a, b) => a.name.localeCompare(b.name))
          setBranches(sorted)
          const names = sorted.map((b) => b.name)
          const baseName = names.includes('main') ? 'main'
            : names.includes('master') ? 'master'
              : names.includes('develop') ? 'develop'
                : names[0] || ''
          const headName = names.find((n) => n !== baseName) || baseName
          setNewBase(baseName)
          setNewHead(headName)
        })
        .catch(() => setBranches([]))
    }
  }

  async function submitCreate(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setFormError('')
    try {
      if (isIssues) {
        await api.post(`${base}/issues`, {
          title: newTitle.trim(),
          body: newBody.trim(),
          labels: newLabels
        })
      } else {
        await api.post(`${base}/pulls`, {
          title: newTitle.trim(),
          head: newHead,
          base: newBase,
          body: newBody.trim(),
          draft: newDraft,
          labels: newLabels
        })
      }
      setCreating(false)
      load()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  // ---------------------------------------------------------------
  // Detail view
  // ---------------------------------------------------------------

  async function openDetail(item) {
    setDetail(item)
    setComments(null)
    setReviews(null)
    setDetailError('')
    setCommentText('')
    setEditOpen(false)
    setLabelInput('')
    await loadThread(item)
  }

  async function loadThread(item) {
    try {
      const { data } = await api.get(`${base}/${endpoint}/${item.number}/comments`)
      setComments(data)
    } catch (e) {
      setComments([])
      setDetailError(errorMessage(e))
    }
    if (!isIssues) {
      try {
        const { data } = await api.get(`${base}/pulls/${item.number}/reviews`)
        setReviews(data)
      } catch {
        setReviews([])
      }
    }
  }

  async function refreshDetail() {
    if (!detail) return
    await loadThread(detail)
    try {
      const { data } = await api.get(`${base}/${endpoint}`)
      listCache.set(`${project.id}:${endpoint}`, data)
      setItems(data)
      const fresh = data.find((it) => it.number === detail.number)
      if (fresh) {
        setDetail((prev) => (prev && prev.number === fresh.number ? { ...prev, ...fresh } : prev))
      }
    } catch {
      // keep the detail shown; the thread refresh above is enough
    }
  }

  async function patchDetail(payload) {
    setDetailBusy(true)
    setDetailError('')
    try {
      const { data } = await api.patch(`${base}/${endpoint}/${detail.number}`, payload)
      setDetail(data)
      load()
      return true
    } catch (e) {
      setDetailError(errorMessage(e))
      return false
    } finally {
      setDetailBusy(false)
    }
  }

  async function toggleState() {
    await patchDetail({ state: detail.state === 'open' ? 'closed' : 'open' })
  }

  function openEdit() {
    setEditTitle(detail.title)
    setEditBody(detail.body || '')
    setEditOpen(true)
    setDetailError('')
  }

  async function saveEdit(e) {
    e.preventDefault()
    const ok = await patchDetail({ title: editTitle.trim(), body: editBody })
    if (ok) setEditOpen(false)
  }

  async function merge() {
    setDetailBusy(true)
    setDetailError('')
    try {
      await api.post(`${base}/pulls/${detail.number}/merge`, { mergeMethod })
      setDetail((prev) => ({
        ...prev,
        state: 'closed',
        merged: true,
        mergedAt: new Date().toISOString()
      }))
      load()
    } catch (e) {
      setDetailError(errorMessage(e))
    } finally {
      setDetailBusy(false)
    }
  }

  async function submitReview(event) {
    setDetailBusy(true)
    setDetailError('')
    try {
      await api.post(`${base}/pulls/${detail.number}/reviews`, {
        event,
        body: commentText.trim()
      })
      setCommentText('')
      await loadThread(detail)
      load()
    } catch (e) {
      setDetailError(errorMessage(e))
    } finally {
      setDetailBusy(false)
    }
  }

  async function submitComment() {
    if (!commentText.trim()) return
    setDetailBusy(true)
    setDetailError('')
    try {
      const { data } = await api.post(`${base}/${endpoint}/${detail.number}/comments`, {
        body: commentText.trim()
      })
      setComments((prev) => [...(prev || []), data])
      setCommentText('')
      load()
    } catch (e) {
      setDetailError(errorMessage(e))
    } finally {
      setDetailBusy(false)
    }
  }

  async function saveLabels(nextLabels) {
    if (labelBusy || detailBusy) return
    setLabelBusy(true)
    setDetailError('')
    try {
      const { data } = await api.patch(`${base}/${endpoint}/${detail.number}`, { labels: nextLabels })
      setDetail(data)
      load()
    } catch (e) {
      setDetailError(errorMessage(e))
    } finally {
      setLabelBusy(false)
    }
  }

  function toggleDetailLabel(name) {
    const current = detail.labels || []
    const next = current.includes(name) ? current.filter((l) => l !== name) : [...current, name]
    saveLabels(next)
  }

  function addCustomLabel(e) {
    e.preventDefault()
    const name = labelInput.trim()
    if (!name || labelBusy) return
    setLabelInput('')
    const current = detail.labels || []
    if (current.includes(name)) return
    saveLabels([...current, name])
  }

  // The GitHub connection behind this panel is dead (expired / revoked):
  // offer the reconnect right here instead of sending the user to the profile.
  const connectionDead = error.includes('connect it again')

  async function reconnectGitHub() {
    setError('')
    try {
      const { data } = await api.get('/github/connect-url', { params: { returnTo: `/project/${project.id}` } })
      window.location.href = data.url
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  // ---------------------------------------------------------------
  // Detail rendering
  // ---------------------------------------------------------------

  if (detail) {
    const open = detail.state === 'open'
    const key = stateKeyOf(detail, isIssues)
    const labelOptions = (() => {
      const map = new Map()
      repoLabels.forEach((l) => { if (l && l.name) map.set(l.name, l) })
      ;(detail.labels || []).forEach((name) => { if (name && !map.has(name)) map.set(name, { name, color: null }) })
      return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
    })()
    const activeLabels = detail.labels || []

    return (
      <aside className={`side-panel ${mode}`}>
        <div className="panel-head">
          <div className="gh-detail-heading">
            <button className="icon-btn" onClick={() => setDetail(null)} title={`Back to ${isIssues ? 'issues' : 'pull requests'}`} aria-label="Back">
              <ChevronLeft size={18} />
            </button>
            <h2>{isIssues ? 'Issue' : 'Pull request'} <span className="gh-head-number">#{detail.number}</span></h2>
          </div>
          <div>
            <button className="icon-btn" onClick={refreshDetail} title="Refresh" aria-label="Refresh"><RefreshCw size={16} /></button>
            {onClose && (
              <button className="icon-btn" onClick={onClose} title="Close panel" aria-label="Close panel"><X size={18} /></button>
            )}
          </div>
        </div>
        <div className="panel-sub">
          {project.repoOwner ? `${project.repoOwner}/${project.repoName}` : ''} · {isIssues ? 'issue' : 'pull request'}
        </div>

        <div className="panel-body gh-detail">
          <div className="gh-detail-top">
            <div className="gh-detail-status">
              <span className={`gh-state ${stateClass(key, isIssues)}`}>
                <StateIcon kind={!isIssues && key === 'closed' ? 'unmerged' : key} size={14} />
                {stateLabel(key)}
              </span>
              {detail.author && <span>by <strong>{detail.author}</strong></span>}
              <span>opened {formatWhen(detail.createdAt)}</span>
            </div>
            <h3 className="detail-title">{detail.title}</h3>

            {!isIssues && (
              <div className="gh-branch-line">
                <code>{detail.headBranch}</code>
                <span aria-hidden="true">→</span>
                <code>{detail.baseBranch}</code>
                {detail.isDraft && <span className="gh-state gh-state-draft">Draft</span>}
              </div>
            )}
            {!isIssues && detail.merged && detail.mergedAt && (
              <div className="gh-merged-note">Merged {formatWhen(detail.mergedAt)}</div>
            )}

            <div className="gh-label-row">
              {activeLabels.length > 0
                ? activeLabels.map((label) => (
                  <LabelChip key={label} name={label} colors={labelColors} />
                ))
                : <span className="gh-muted">No labels</span>}
            </div>

            {detail.htmlUrl && (
              <a className="gh-ext-link" href={detail.htmlUrl} target="_blank" rel="noreferrer">
                View on GitHub ↗
              </a>
            )}
          </div>

          <section className="gh-detail-section">
            <div className="gh-section-label">Description</div>
            <div className="detail-body">{detail.body?.trim() ? detail.body : 'No description.'}</div>
          </section>

          <div className="detail-actions gh-detail-actions">
            {!( !isIssues && detail.merged ) && (
              <button className="btn sm" onClick={toggleState} disabled={detailBusy}>
                {open
                  ? (isIssues ? 'Close issue' : 'Close pull request')
                  : (isIssues ? 'Reopen issue' : 'Reopen pull request')}
              </button>
            )}
            <button className="btn sm" onClick={openEdit} disabled={detailBusy}>Edit</button>
          </div>

          {!isIssues && open && !detail.merged && (
            <div className="gh-merge-row">
              <select value={mergeMethod} onChange={(e) => setMergeMethod(e.target.value)} aria-label="Merge method">
                <option value="merge">Merge commit</option>
                <option value="squash">Squash and merge</option>
                <option value="rebase">Rebase and merge</option>
              </select>
              <button
                className="btn primary sm"
                onClick={merge}
                disabled={detailBusy || detail.isDraft}
                title={detail.isDraft ? 'Draft pull requests cannot be merged' : undefined}
              >
                {detailBusy ? 'Working…' : 'Merge pull request'}
              </button>
            </div>
          )}
          {!isIssues && open && detail.isDraft && (
            <div className="gh-hint">Draft pull requests cannot be merged until marked ready for review.</div>
          )}

          {editOpen && (
            <form className="panel-form detail-edit gh-edit-form" onSubmit={saveEdit}>
              <label>
                Title
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  maxLength={256}
                  autoFocus
                />
              </label>
              <label>
                Description
                <textarea
                  rows={5}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                />
              </label>
              <div className="detail-actions">
                <button className="btn primary sm" disabled={detailBusy}>
                  {detailBusy ? 'Saving…' : 'Save changes'}
                </button>
                <button type="button" className="btn sm" onClick={() => setEditOpen(false)}>Cancel</button>
              </div>
            </form>
          )}

          <section className="gh-detail-section gh-labels-editor">
            <div className="gh-section-label-row">
              <span className="gh-section-label">Labels</span>
              {labelBusy && <span className="gh-saving">Saving…</span>}
            </div>
            {labelOptions.length > 0 && (
              <div className="gh-label-picker">
                {labelOptions.map((l) => {
                  const active = activeLabels.includes(l.name)
                  return (
                    <LabelChip
                      key={l.name}
                      name={l.name}
                      display={`${active ? '✓ ' : '+ '}${l.name}`}
                      colors={labelColors}
                      active={active}
                      onClick={() => toggleDetailLabel(l.name)}
                      disabled={labelBusy || detailBusy}
                      title={active ? `Remove label ${l.name}` : `Add label ${l.name}`}
                      className="gh-label-toggle"
                    />
                  )
                })}
              </div>
            )}
            <form className="gh-label-add" onSubmit={addCustomLabel}>
              <input
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="Add a label…"
                maxLength={50}
                aria-label="Add a label"
              />
              <button className="btn sm" disabled={!labelInput.trim() || labelBusy || detailBusy}>Add</button>
            </form>
          </section>

          {detailError && <div className="form-error">{detailError}</div>}

          {!isIssues && reviews?.length > 0 && (
            <section className="thread">
              <h4 className="thread-title">Reviews</h4>
              {reviews.map((r) => (
                <div key={r.id} className="comment-row gh-review-row">
                  <div className="comment-head">
                    <span className="gh-avatar">{initialOf(r.author)}</span>
                    <strong>{r.author}</strong>
                    <span className={`state-badge ${reviewClass(r.state)}`}>{r.state?.replace('_', ' ')}</span>
                    <span>{formatWhen(r.submittedAt)}</span>
                  </div>
                  {r.body && <div className="comment-body">{r.body}</div>}
                </div>
              ))}
            </section>
          )}

          <section className="thread">
            <h4 className="thread-title">Activity</h4>
            {comments === null && <div className="panel-loading">Loading…</div>}
            {comments?.length === 0 && <div className="panel-empty small">No comments yet.</div>}
            {comments?.map((c) => (
              <div key={c.id} className="comment-row gh-comment-row">
                <div className="comment-head">
                  <span className="gh-avatar">{initialOf(c.author)}</span>
                  <strong>{c.author}</strong>
                  <span>{formatWhen(c.createdAt)}</span>
                </div>
                <div className="comment-body">{c.body}</div>
              </div>
            ))}

            <div className="gh-composer">
              <textarea
                className="comment-box"
                rows={3}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={isIssues ? 'Leave a comment…' : 'Leave a comment or review note…'}
              />
              <div className="gh-composer-actions">
                <button
                  className="btn primary sm"
                  onClick={submitComment}
                  disabled={detailBusy || !commentText.trim()}
                >
                  {detailBusy ? 'Sending…' : 'Comment'}
                </button>
                {!isIssues && open && (
                  <>
                    <button
                      className="btn success sm"
                      onClick={() => submitReview('APPROVE')}
                      disabled={detailBusy}
                      title="Approve this pull request"
                    >
                      Approve
                    </button>
                    <button
                      className="btn warn sm"
                      onClick={() => submitReview('REQUEST_CHANGES')}
                      disabled={detailBusy || !commentText.trim()}
                      title="Request changes (add a note first)"
                    >
                      Request changes
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>
      </aside>
    )
  }

  // ---------------------------------------------------------------
  // List rendering
  // ---------------------------------------------------------------

  const branchSame = !isIssues && branches && branches.length > 0 && newHead === newBase

  return (
    <aside className={`side-panel ${mode}`}>
      <div className="panel-head">
        <h2>{isIssues ? 'Issues' : 'Pull Requests'}</h2>
        <div>
          {!creating && (
            <button
              className="icon-btn accent"
              onClick={openForm}
              title={isIssues ? 'New issue' : 'New pull request'}
              aria-label={isIssues ? 'New issue' : 'New pull request'}
            >
              <Plus size={17} />
            </button>
          )}
          <button className="icon-btn" onClick={load} title="Refresh" aria-label="Refresh"><RefreshCw size={16} /></button>
          {creating && (
            <button className="btn ghost sm" onClick={() => { setCreating(false); setFormError('') }} title="Cancel">
              Cancel
            </button>
          )}
          {onClose && (
            <button className="icon-btn" onClick={onClose} title="Close panel" aria-label="Close panel"><X size={18} /></button>
          )}
        </div>
      </div>
      <div className="panel-sub gh-sub">
        <span>{project.repoOwner ? `${project.repoOwner}/${project.repoName}` : ''}</span>
        {items && (
          <span className="gh-sub-counts">
            {isIssues
              ? `${counts.open} open · ${counts.closed} closed`
              : `${counts.open} open · ${counts.merged} merged · ${counts.closed} closed`}
          </span>
        )}
      </div>

      {connectionDead && (
        <div className="reconnect-note">
          <span>{error}</span>
          <button className="btn primary sm" onClick={reconnectGitHub}>Reconnect GitHub</button>
        </div>
      )}

      {creating && (
        <form className="panel-form gh-create-form" onSubmit={submitCreate}>
          <div className="gh-form-heading">{isIssues ? 'New issue' : 'New pull request'}</div>
          <label>
            Title
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              required
              maxLength={256}
              placeholder={isIssues ? 'What is the issue about?' : 'What does this pull request do?'}
              autoFocus
            />
          </label>
          {!isIssues && (
            <>
              <div className="gh-branch-picker">
                <label>
                  Base branch
                  <select
                    value={newBase}
                    onChange={(e) => setNewBase(e.target.value)}
                    required
                    disabled={branches === null || branches.length === 0}
                  >
                    {branches === null && <option value="">Loading branches…</option>}
                    {branches && branches.length === 0 && <option value="">No branches found</option>}
                    {(branches || []).map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                  </select>
                </label>
                <label>
                  Head branch
                  <select
                    value={newHead}
                    onChange={(e) => setNewHead(e.target.value)}
                    required
                    disabled={branches === null || branches.length === 0}
                  >
                    {branches === null && <option value="">Loading branches…</option>}
                    {branches && branches.length === 0 && <option value="">No branches found</option>}
                    {(branches || []).map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                  </select>
                </label>
              </div>
              {branchSame && <div className="gh-hint">Base and head must be different branches.</div>}
            </>
          )}
          <label>
            Description
            <textarea
              rows={4}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              placeholder={isIssues ? 'Describe the problem (optional)' : 'Describe the changes (optional)'}
            />
          </label>
          {allLabels.length > 0 && (
            <div className="gh-form-labels">
              <span className="field-label">Labels</span>
              <div className="gh-label-picker">
                {allLabels.map((l) => {
                  const active = newLabels.includes(l.name)
                  return (
                    <LabelChip
                      key={l.name}
                      name={l.name}
                      display={`${active ? '✓ ' : '+ '}${l.name}`}
                      colors={labelColors}
                      active={active}
                      onClick={() => toggleNewLabel(l.name)}
                      title={active ? `Remove label ${l.name}` : `Add label ${l.name}`}
                      className="gh-label-toggle"
                    />
                  )
                })}
              </div>
            </div>
          )}
          {!isIssues && (
            <label className="panel-check">
              <input type="checkbox" checked={newDraft} onChange={(e) => setNewDraft(e.target.checked)} /> Open as draft
            </label>
          )}
          <div className="gh-form-actions">
            <button
              className="btn primary"
              disabled={busy || (!isIssues && (branches === null || branches.length === 0 || branchSame))}
            >
              {busy ? 'Creating…' : isIssues ? 'Create issue' : 'Open pull request'}
            </button>
            <button type="button" className="btn" onClick={() => { setCreating(false); setFormError('') }}>
              Cancel
            </button>
          </div>
          {formError && <div className="form-error">{formError}</div>}
        </form>
      )}

      <div className="gh-controls">
        <div className="gh-toolbar">
          <div className="gh-search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isIssues ? 'Search issues…' : 'Search pull requests…'}
              aria-label={isIssues ? 'Search issues' : 'Search pull requests'}
            />
            {search && (
              <button type="button" className="gh-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
                <X size={13} />
              </button>
            )}
          </div>
          <select className="gh-sort" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            {sorts.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>

        <div className="gh-tabs" role="tablist" aria-label={isIssues ? 'Issue state' : 'Pull request state'}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`gh-tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              <span className="gh-tab-count">{counts[t.id] || 0}</span>
            </button>
          ))}
        </div>

        {allLabels.length > 0 && (
          <div className="gh-label-filter">
            <span className="gh-filter-label">Labels</span>
            <div className="gh-label-scroll">
              {allLabels.map((l) => (
                <LabelChip
                  key={l.name}
                  name={l.name}
                  colors={labelColors}
                  active={selectedLabels.includes(l.name)}
                  onClick={() => toggleFilterLabel(l.name)}
                  title={`Filter by ${l.name}`}
                  className="gh-label-filter-chip"
                />
              ))}
            </div>
            {selectedLabels.length > 0 && (
              <button type="button" className="link-btn gh-clear-labels" onClick={() => setSelectedLabels([])}>
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      <div className="panel-body gh-list-body">
        {items === null && <div className="panel-loading">Loading…</div>}
        {items && visibleItems.length === 0 && (
          <div className="gh-empty">
            <div className="gh-empty-icon">
              <StateIcon kind={isIssues ? 'open' : 'merged'} size={26} />
            </div>
            <div className="gh-empty-title">
              {hasActiveFilters
                ? 'No matching items'
                : `No ${isIssues ? 'issues' : 'pull requests'} yet`}
            </div>
            <div className="gh-empty-sub">
              {hasActiveFilters
                ? 'Try another filter or clear the search.'
                : isIssues
                  ? 'Create the first issue to start tracking work.'
                  : 'Open a pull request from one of your branches.'}
            </div>
            {hasActiveFilters && (
              <button type="button" className="btn sm" onClick={clearFilters}>Clear filters</button>
            )}
          </div>
        )}
        {items && visibleItems.map((it) => {
          const key = stateKeyOf(it, isIssues)
          const iconTone = key === 'open' ? 'gh-icon-open'
            : key === 'merged' ? 'gh-icon-merged'
              : key === 'draft' ? 'gh-icon-draft'
                : (isIssues ? 'gh-icon-closed' : 'gh-icon-unmerged')
          return (
            <button
              key={it.number}
              type="button"
              className={`gh-card gh-card-${key}`}
              onClick={() => openDetail(it)}
            >
              <span className={`gh-card-icon ${iconTone}`}>
                <StateIcon kind={!isIssues && key === 'closed' ? 'unmerged' : key} size={17} />
              </span>
              <span className="gh-card-main">
                <span className="gh-card-title">{it.title}</span>
                {it.labels?.length > 0 && (
                  <span className="gh-card-labels">
                    {it.labels.map((label) => (
                      <LabelChip key={label} name={label} colors={labelColors} />
                    ))}
                  </span>
                )}
                {!isIssues && (
                  <span className="gh-card-branch">
                    <code>{it.headBranch}</code>
                    <span aria-hidden="true">→</span>
                    <code>{it.baseBranch}</code>
                  </span>
                )}
                <span className="gh-card-meta">
                  <span className="gh-card-number">#{it.number}</span>
                  {it.author && <span>by {it.author}</span>}
                  <span>updated {formatWhen(it.updatedAt || it.createdAt)}</span>
                  {isIssues && it.comments > 0 && (
                    <span>{it.comments} comment{it.comments === 1 ? '' : 's'}</span>
                  )}
                </span>
              </span>
              <span className={`gh-state gh-card-state ${stateClass(key, isIssues)}`}>
                {stateLabel(key)}
              </span>
            </button>
          )
        })}
      </div>
      {error && !connectionDead && <div className="chat-error">{error}</div>}
    </aside>
  )
}
