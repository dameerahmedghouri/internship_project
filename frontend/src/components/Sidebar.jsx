import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  Settings2,
  LogOut,
  Activity,
  Zap,
  Terminal,
  AlertTriangle,
  Sliders,
  ArrowLeft,
  ShieldCheck,
  Search,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import { useAuth } from '../context/AuthContext';
import { useProjectStore } from '@/store/useProjectStore';

// ─── Design tokens (CSS variable tokens for Light/Dark mode) ────────────────────
const C = {
  canvas:      'var(--ch-canvas)',
  panel:       'var(--ch-panel)',
  card:        'var(--ch-card)',
  cardHov:     'var(--ch-card-hover)',
  border:      'var(--ch-border)',
  borderHov:   'var(--ch-border-hover)',
  accent:      'var(--ch-accent)',
  accentDim:   'var(--ch-accent-dim)',
  accentBdr:   'var(--ch-accent-border)',
  textPrimary: 'var(--ch-text-primary)',
  textSecond:  'var(--ch-text-secondary)',
  textMuted:   'var(--ch-text-muted)',
  textSubtle:  'var(--ch-text-subtle)',
  rose:        'var(--ch-rose)',
  roseDim:     'var(--ch-rose-dim)',
};

const navLinkBase = {
  display: 'flex', alignItems: 'center', gap: '8px',
  padding: '7px 10px', borderRadius: '8px', fontSize: '12px',
  fontWeight: 500, color: C.textMuted, textDecoration: 'none',
  transition: 'all 0.15s ease', position: 'relative',
  border: '1px solid transparent', cursor: 'pointer',
  background: 'transparent', width: '100%', textAlign: 'left',
};

const navLinkHover = {
  ...navLinkBase, background: C.card,
  color: C.textSecond, borderColor: 'rgba(35,35,38,0.5)',
};

const navLinkActive = {
  ...navLinkBase, background: C.card,
  color: C.textPrimary, borderColor: C.border, fontWeight: 600,
};

function SectionLabel({ children }) {
  return (
    <div style={{
      padding: '0 12px 6px', fontSize: '10px', fontWeight: 700,
      textTransform: 'uppercase', letterSpacing: '0.1em',
      color: C.textSubtle, fontFamily: "'JetBrains Mono', monospace",
    }}>
      {children}
    </div>
  );
}

function NavBtn({ icon: Icon, label, tab, activeTab, onClick, iconColor }) {
  const isActive = activeTab === tab;
  return (
    <button
      type="button"
      onClick={() => onClick(tab)}
      style={{
        ...navLinkBase,
        background: isActive ? C.card : 'transparent',
        color: isActive ? C.textPrimary : C.textMuted,
        borderColor: isActive ? C.border : 'transparent',
        fontWeight: isActive ? 600 : 500,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {isActive && (
        <span style={{
          position: 'absolute', left: 0, top: '20%', bottom: '20%',
          width: '3px', borderRadius: '0 3px 3px 0',
          background: C.accent,
        }} />
      )}
      <Icon size={15} style={{ color: isActive ? (iconColor || C.accent) : C.textSubtle, flexShrink: 0 }} />
      <span style={{ truncate: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  );
}

export default function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { activeProject, activeTab, setActiveTab, clearActiveProject } = useProjectStore();
  const [settingsOpen, setSettingsOpen] = useState(location.pathname.startsWith('/settings'));
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);

  const isProjectWorkspace =
    (location.pathname.includes('/projects/') && location.pathname !== '/projects' && location.pathname !== '/dashboard/projects') ||
    (location.pathname.includes('/dashboard/projects/') && location.pathname !== '/dashboard/projects');

  const handleLogout = async () => { await logout(); navigate('/login'); };
  const handleBackToGlobal = () => { clearActiveProject(); navigate('/dashboard/projects'); };

  const userInitials = user?.email ? user.email.substring(0, 2).toUpperCase() : 'US';

  return (
    <aside style={{
      width: '200px', minWidth: '200px', maxWidth: '200px',
      height: '100%', display: 'flex', flexDirection: 'column',
      background: C.panel, borderRight: `1px solid ${C.border}`,
      padding: '12px 8px', gap: '0', zIndex: 30, flexShrink: 0,
      fontFamily: "'Inter', sans-serif", userSelect: 'none',
      overflowY: 'auto', overflowX: 'hidden',
    }}>

      {/* ── Brand Header ── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 4px 14px', marginBottom: '12px',
        borderBottom: `1px solid ${C.border}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px', overflow: 'hidden' }}>
          <BrandLogo size={26} />
          <span style={{ fontSize: '13px', fontWeight: 700, color: C.textPrimary, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
            WEDS Console
          </span>
        </div>
        <span style={{
          fontSize: '10px', fontFamily: "'JetBrains Mono', monospace", fontWeight: 700,
          background: C.accentDim, color: C.accent, padding: '2px 7px',
          borderRadius: '6px', border: `1px solid ${C.accentBdr}`, flexShrink: 0,
        }}>
          v2.0
        </span>
      </div>

      {/* ── Search Bar ── */}
      <div style={{ position: 'relative', marginBottom: '14px', padding: '0 2px' }}>
        <Search size={13} style={{
          position: 'absolute', left: '10px', top: '50%',
          transform: 'translateY(-50%)', color: C.textSubtle, pointerEvents: 'none',
        }} />
        <input
          type="text"
          placeholder="Search..."
          style={{
            width: '100%', height: '32px', borderRadius: '9px',
            border: `1px solid ${C.border}`, background: C.canvas,
            paddingLeft: '30px', paddingRight: '28px',
            fontSize: '12px', color: C.textSecond,
            outline: 'none', transition: 'border-color 0.15s',
            boxSizing: 'border-box',
          }}
          onFocus={e => e.target.style.borderColor = C.accent}
          onBlur={e => e.target.style.borderColor = C.border}
        />
        <span style={{
          position: 'absolute', right: '8px', top: '50%',
          transform: 'translateY(-50%)', fontSize: '10px',
          fontFamily: "'JetBrains Mono', monospace", color: C.textSubtle,
          background: C.card, border: `1px solid ${C.border}`,
          padding: '1px 5px', borderRadius: '4px',
        }}>/</span>
      </div>

      {/* ── Navigation Body ── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px', overflowY: 'auto' }}>

        {!isProjectWorkspace ? (
          /* GLOBAL NAVIGATION */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <SectionLabel>Main Menu</SectionLabel>

            <NavLink
              to="/dashboard"
              end
              style={({ isActive }) => isActive ? navLinkActive : navLinkBase}
            >
              {({ isActive }) => (
                <>
                  {isActive && <span style={{ position:'absolute', left:0, top:'20%', bottom:'20%', width:'3px', borderRadius:'0 3px 3px 0', background: C.accent }} />}
                  <LayoutDashboard size={15} style={{ color: isActive ? C.accent : C.textSubtle, flexShrink: 0 }} />
                  <span>Dashboard</span>
                </>
              )}
            </NavLink>

            <NavLink
              to="/projects"
              style={({ isActive }) => isActive ? navLinkActive : navLinkBase}
            >
              {({ isActive }) => (
                <>
                  {isActive && <span style={{ position:'absolute', left:0, top:'20%', bottom:'20%', width:'3px', borderRadius:'0 3px 3px 0', background: C.accent }} />}
                  <FolderKanban size={15} style={{ color: isActive ? C.accent : C.textSubtle, flexShrink: 0 }} />
                  <span>Projects</span>
                </>
              )}
            </NavLink>

            <div style={{ height: '1px', background: C.border, margin: '8px 4px' }} />
            <SectionLabel>Account</SectionLabel>

            <div
              onClick={() => {
                if (location.pathname.startsWith('/settings')) {
                  setSettingsOpen(!settingsOpen);
                } else {
                  setSettingsOpen(true);
                  navigate('/settings');
                }
              }}
              style={{
                ...navLinkBase,
                background: location.pathname.startsWith('/settings') ? C.card : 'transparent',
                color: location.pathname.startsWith('/settings') ? C.textPrimary : C.textMuted,
                borderColor: location.pathname.startsWith('/settings') ? C.border : 'transparent',
                fontWeight: location.pathname.startsWith('/settings') ? 600 : 500,
                cursor: 'pointer',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {location.pathname.startsWith('/settings') && (
                  <span style={{ position: 'absolute', left: 0, top: '20%', bottom: '20%', width: '3px', borderRadius: '0 3px 3px 0', background: C.accent }} />
                )}
                <Settings2 size={15} style={{ color: location.pathname.startsWith('/settings') ? C.accent : C.textSubtle, flexShrink: 0 }} />
                <span>Settings</span>
              </div>
              {settingsOpen ? (
                <ChevronDown size={14} style={{ color: C.textSubtle }} />
              ) : (
                <ChevronRight size={14} style={{ color: C.textSubtle }} />
              )}
            </div>

            {settingsOpen && location.pathname.startsWith('/settings') && (
              <div style={{ paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '2px' }}>
                {[
                  { id: 'security', label: 'Account Security', icon: ShieldCheck },
                  { id: 'theme', label: 'Theme & Colors', icon: Sliders },
                  { id: 'profile', label: 'Profile Details', icon: Activity },
                  { id: 'notifications', label: 'Notifications', icon: Terminal },
                ].map(({ id, label, icon: SubIcon }) => {
                  const searchTab = new URLSearchParams(location.search).get('tab') || 'security';
                  const isSubActive = searchTab === id;
                  return (
                    <NavLink
                      key={id}
                      to={`/settings?tab=${id}`}
                      style={{
                        ...navLinkBase,
                        fontSize: '12px',
                        padding: '6px 10px',
                        color: isSubActive ? C.textPrimary : C.textMuted,
                        fontWeight: isSubActive ? 600 : 400,
                        background: isSubActive ? C.card : 'transparent',
                        borderColor: isSubActive ? C.border : 'transparent',
                      }}
                    >
                      <SubIcon size={13} style={{ color: isSubActive ? C.accent : C.textSubtle }} />
                      <span>{label}</span>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* PROJECT WORKSPACE NAVIGATION */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>

            {/* Back button */}
            <button
              type="button"
              onClick={handleBackToGlobal}
              style={{
                display: 'flex', alignItems: 'center', gap: '7px',
                fontSize: '11px', fontWeight: 600, color: C.textMuted,
                background: 'transparent', border: 'none', cursor: 'pointer',
                padding: '6px 8px', borderRadius: '8px',
                transition: 'color 0.15s',
              }}
              onMouseEnter={e => e.currentTarget.style.color = C.accent}
              onMouseLeave={e => e.currentTarget.style.color = C.textMuted}
            >
              <ArrowLeft size={13} />
              <span>Back to Projects</span>
            </button>

            {/* Active workspace badge */}
            <div style={{
              borderRadius: '12px', border: `1px solid ${C.border}`,
              background: C.card, padding: '10px 12px', margin: '4px 0 8px',
            }}>
              <div style={{ fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.12em', color: C.accent, fontFamily: "'JetBrains Mono', monospace" }}>
                Active Workspace
              </div>
              <div style={{ fontSize: '12px', fontWeight: 700, color: C.textPrimary, marginTop: '3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {activeProject?.name || 'Project Workspace'}
              </div>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: '4px',
                marginTop: '5px', fontSize: '10px', fontWeight: 700,
                background: C.accentDim, color: C.accent,
                padding: '2px 8px', borderRadius: '999px',
                border: `1px solid ${C.accentBdr}`,
              }}>
                <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: C.accent, display: 'inline-block' }} />
                Active
              </span>
            </div>

            <SectionLabel>Project Telemetry</SectionLabel>

            <NavBtn icon={Activity}     label="Overview & Metrics"    tab="overview"   activeTab={activeTab} onClick={setActiveTab} />
            <NavBtn icon={Sliders}      label="Event Config & Rules"  tab="events"     activeTab={activeTab} onClick={setActiveTab} />
            <NavBtn icon={Zap}          label="Webhook Simulator"     tab="simulator"  activeTab={activeTab} onClick={setActiveTab} iconColor="#F59E0B" />
            <NavBtn icon={Terminal}     label="Live Logs Explorer"    tab="logs"       activeTab={activeTab} onClick={setActiveTab} />
            <NavBtn icon={AlertTriangle} label="Dead Letter Queue"    tab="dlq"        activeTab={activeTab} onClick={setActiveTab} iconColor={C.rose} />

            <div style={{ height: '1px', background: C.border, margin: '6px 4px' }} />

            <SectionLabel>Project Settings</SectionLabel>

            <div
              onClick={() => {
                const nextState = !projectSettingsOpen;
                setProjectSettingsOpen(nextState);
                if (nextState && (!activeTab || !activeTab.startsWith('settings'))) {
                  setActiveTab('settings-credentials');
                }
              }}
              style={{
                ...navLinkBase,
                background: activeTab && activeTab.startsWith('settings') ? C.card : 'transparent',
                color: activeTab && activeTab.startsWith('settings') ? C.textPrimary : C.textMuted,
                borderColor: activeTab && activeTab.startsWith('settings') ? C.border : 'transparent',
                fontWeight: activeTab && activeTab.startsWith('settings') ? 600 : 500,
                cursor: 'pointer',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {activeTab && activeTab.startsWith('settings') && (
                  <span style={{ position: 'absolute', left: 0, top: '20%', bottom: '20%', width: '3px', borderRadius: '0 3px 3px 0', background: C.accent }} />
                )}
                <Settings2 size={15} style={{ color: activeTab && activeTab.startsWith('settings') ? C.accent : C.textSubtle, flexShrink: 0 }} />
                <span>Settings &amp; Keys</span>
              </div>
              {projectSettingsOpen ? (
                <ChevronDown size={14} style={{ color: C.textSubtle }} />
              ) : (
                <ChevronRight size={14} style={{ color: C.textSubtle }} />
              )}
            </div>

            {projectSettingsOpen && (
              <div style={{ paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '2px' }}>
                <NavBtn icon={ShieldCheck}  label="Credentials &amp; Keys"   tab="settings-credentials" activeTab={activeTab} onClick={setActiveTab} />
                <NavBtn icon={FolderKanban} label="Project Identity"     tab="settings-identity"    activeTab={activeTab} onClick={setActiveTab} />
                <NavBtn icon={Sliders}      label="Retention &amp; Schedule" tab="settings-retention"   activeTab={activeTab} onClick={setActiveTab} />
                <NavBtn icon={AlertTriangle} label="Danger Zone"          tab="settings-danger"      activeTab={activeTab} onClick={setActiveTab} iconColor={C.rose} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── User Profile Footer ── */}
      <div style={{
        marginTop: 'auto', paddingTop: '12px',
        borderTop: `1px solid ${C.border}`,
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: C.card, border: `1px solid ${C.border}`,
          borderRadius: '10px', padding: '7px 8px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', overflow: 'hidden' }}>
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
                  const sibling = e.currentTarget.parentElement?.querySelector('.sidebar-avatar-fallback');
                  if (sibling) sibling.style.display = 'flex';
                }}
              />
            ) : null}
            <div
              className="sidebar-avatar-fallback"
              style={{
                width: '28px', height: '28px', borderRadius: '8px',
                background: C.accent, display: user?.profile_image ? 'none' : 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#050505', fontWeight: 800, fontSize: '11px', flexShrink: 0,
              }}
            >
              {userInitials}
            </div>
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: C.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '95px' }}>
                {user?.email || 'Admin Operator'}
              </div>
              <div style={{ fontSize: '9px', color: C.textSubtle, textTransform: 'capitalize', marginTop: '1px' }}>
                {user?.role || 'Company Admin'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            style={{
              background: 'transparent', border: 'none', cursor: 'pointer',
              padding: '6px', borderRadius: '8px', color: C.textMuted,
              display: 'flex', alignItems: 'center', transition: 'all 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = C.roseDim; e.currentTarget.style.color = C.rose; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = C.textMuted; }}
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>

    </aside>
  );
}
