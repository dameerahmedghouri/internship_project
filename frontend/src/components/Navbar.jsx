import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LogOut, ChevronRight, Bell } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from './ThemeToggle';

const C = {
  canvas:    'var(--ch-canvas)',
  panel:     'var(--ch-panel)',
  card:      'var(--ch-card)',
  border:    'var(--ch-border)',
  accent:    'var(--ch-accent)',
  accentDim: 'var(--ch-accent-dim)',
  accentBdr: 'var(--ch-accent-border)',
  textPrim:  'var(--ch-text-primary)',
  textSec:   'var(--ch-text-secondary)',
  textMuted: 'var(--ch-text-muted)',
  textSubtle:'var(--ch-text-subtle)',
  rose:      'var(--ch-rose)',
  roseDim:   'var(--ch-rose-dim)',
};

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => { await logout(); navigate('/login'); };

  const getPageTitle = () => {
    const p = location.pathname;
    if (p.includes('/dashboard/projects/')) return 'Project Workspace';
    if (p.includes('/dashboard/projects') || p === '/projects') return 'Project Management';
    if (p.includes('/settings')) return 'Settings & Security';
    if (p.includes('/logs')) return 'Live Logs Explorer';
    if (p.includes('/dlq')) return 'Dead Letter Queue';
    return 'Company Dashboard';
  };

  const userInitials = user?.email ? user.email.substring(0, 2).toUpperCase() : 'US';

  return (
    <header style={{
      height: '56px', minHeight: '56px',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 24px',
      borderBottom: `1px solid ${C.border}`,
      background: C.panel,
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      zIndex: 20, flexShrink: 0,
      fontFamily: "'Inter', sans-serif",
      userSelect: 'none',
    }}>

      {/* Left: Breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
        <span style={{ fontSize: '12px', color: C.textSubtle, fontWeight: 500 }}>
          EDS Gateway
        </span>
        <ChevronRight size={13} style={{ color: C.textSubtle }} />
        <h1 style={{
          fontSize: '13px', fontWeight: 700, color: C.textPrim,
          margin: 0, letterSpacing: '-0.01em',
        }}>
          {getPageTitle()}
        </h1>
      </div>

      {/* Right: Status + User badge + Logout */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>

        {/* Live system indicator */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '6px',
          padding: '4px 11px', borderRadius: '999px',
          background: C.accentDim, border: `1px solid ${C.accentBdr}`,
        }}>
          <span style={{
            width: '6px', height: '6px', borderRadius: '50%',
            background: C.accent, display: 'inline-block',
            animation: 'chPulse 2s ease-in-out infinite',
          }} />
          <span style={{ fontSize: '11px', fontWeight: 700, color: C.accent, letterSpacing: '0.02em' }}>
            Live
          </span>
        </div>

        {/* Theme toggle */}
        <ThemeToggle />

        {/* Notification bell */}
        <button
          type="button"
          style={{
            background: C.card, border: `1px solid ${C.border}`,
            borderRadius: '9px', padding: '6px', cursor: 'pointer',
            display: 'flex', alignItems: 'center', color: C.textMuted,
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.textSec; }}
          onMouseLeave={e => { e.currentTarget.style.color = C.textMuted; }}
          title="Notifications"
        >
          <Bell size={14} />
        </button>

        {/* Divider */}
        <div style={{ width: '1px', height: '22px', background: C.border }} />

        {/* User badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
          {user?.profile_image ? (
            <img
              src={user.profile_image}
              alt="Profile"
              referrerPolicy="no-referrer"
              crossOrigin="anonymous"
              style={{
                width: '28px', height: '28px', borderRadius: '8px',
                objectFit: 'cover', border: `1px solid ${C.border}`, flexShrink: 0,
              }}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                const sibling = e.currentTarget.parentElement?.querySelector('.avatar-fallback');
                if (sibling) sibling.style.display = 'flex';
              }}
            />
          ) : null}
          <div
            className="avatar-fallback"
            style={{
              width: '28px', height: '28px', borderRadius: '8px',
              background: C.accent, display: user?.profile_image ? 'none' : 'flex', alignItems: 'center',
              justifyContent: 'center', color: '#050505',
              fontWeight: 800, fontSize: '11px', flexShrink: 0,
            }}
          >
            {userInitials}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: C.textSec, maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.company_name || 'Organization'}
            </span>
            <span style={{ fontSize: '10px', color: C.textSubtle, maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.email}
            </span>
          </div>
        </div>

        {/* Exit button */}
        <button
          type="button"
          onClick={handleLogout}
          title="Exit / Logout"
          style={{
            display: 'flex', alignItems: 'center', gap: '5px',
            padding: '6px 12px', borderRadius: '9px',
            border: `1px solid ${C.border}`, background: C.card,
            fontSize: '12px', fontWeight: 600, color: C.rose,
            cursor: 'pointer', transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = C.roseDim; e.currentTarget.style.borderColor = 'rgba(244,63,94,0.25)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = C.card; e.currentTarget.style.borderColor = C.border; }}
        >
          <LogOut size={13} />
          <span>Exit</span>
        </button>

      </div>
    </header>
  );
}
