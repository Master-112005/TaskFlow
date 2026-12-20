import React from 'react'

// Same section icons as the project workspace (mobile bottom nav + desktop sidebar)
const FEATURES = [
  {
    icon: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
    title: 'Team chat',
    desc: 'Project and private conversations with mentions and issue links.'
  },
  {
    icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v5M12 16.5v.01',
    title: 'Issues',
    desc: 'Track bugs and tasks straight from your GitHub repository.'
  },
  {
    icon: 'M6 3v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9v3a3 3 0 0 1-3 3h-3',
    title: 'Pull requests',
    desc: 'Review, comment, approve and merge without leaving the project.'
  },
  {
    icon: 'M6 4l14 8-14 8z',
    title: 'Actions',
    desc: 'Run workflows and follow every build from one place.'
  }
]

export default function AuthAside() {
  return (
    <aside className="auth-aside">
      <div className="auth-aside-top">
        <div className="auth-aside-eyebrow">Team workspace for GitHub projects</div>
        <h2>Everything your team ships, in one calm place.</h2>
      </div>
      <ul className="auth-features">
        {FEATURES.map((f) => (
          <li key={f.title}>
            <span className="auth-feature-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={f.icon} />
              </svg>
            </span>
            <span className="auth-feature-text">
              <strong>{f.title}</strong>
              <small>{f.desc}</small>
            </span>
          </li>
        ))}
      </ul>
      <div className="auth-aside-foot">Chat · Issues · Pull requests · Actions · Team</div>
    </aside>
  )
}
