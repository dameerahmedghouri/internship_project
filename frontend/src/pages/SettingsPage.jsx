import React, { useState, useRef, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2, AlertTriangle, X, Key, Eye, EyeOff,
  Laptop, Smartphone, User, Shield, Bell, Lock, Palette, Sparkles, Check,
  Upload, FolderOpen, Image, Trash2, Camera, Link, RefreshCw
} from 'lucide-react';
import ProtectedLayout from '../components/ProtectedLayout';
import { useAuth } from '../context/AuthContext';
import { useTheme, THEME_PRESETS } from '../context/ThemeContext';
import apiClient from '@/api/client';

const C = {
  canvas:     'var(--ch-canvas)',
  panel:      'var(--ch-panel)',
  card:       'var(--ch-card)',
  cardHov:    'var(--ch-card-hover)',
  border:     'var(--ch-border)',
  borderHov:  'var(--ch-border-hover)',
  accent:     'var(--ch-accent)',
  accentDim:  'var(--ch-accent-dim)',
  accentBdr:  'var(--ch-accent-border)',
  textPrim:   'var(--ch-text-primary)',
  textSec:    'var(--ch-text-secondary)',
  textMuted:  'var(--ch-text-muted)',
  textSubtle: 'var(--ch-text-subtle)',
  rose:       'var(--ch-rose)',
  roseDim:    'var(--ch-rose-dim)',
  roseBdr:    'var(--ch-rose-border)',
};

// ── Reusable row: label left, value/control right ─────────────
function SettingRow({ label, description, children, borderBottom = true }) {
  return (
    <div style={{
      display:'flex', alignItems:'center', justifyContent:'space-between',
      gap:'16px', padding:'14px 0',
      borderBottom: borderBottom ? `1px solid ${C.border}` : 'none',
    }}>
      <div style={{ flex:1 }}>
        <div style={{ fontSize:'12px', fontWeight:600, color: C.textSec }}>{label}</div>
        {description && (
          <div style={{ fontSize:'11px', color: C.textSubtle, marginTop:'2px' }}>{description}</div>
        )}
      </div>
      <div>{children}</div>
    </div>
  );
}

// ── Toggle switch ─────────────────────────────────────────────
function Toggle({ enabled, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      style={{
        position:'relative', width:'42px', height:'24px', borderRadius:'999px',
        background: enabled ? C.accent : C.card,
        border:`1px solid ${enabled ? C.accent : C.border}`,
        cursor:'pointer', transition:'all 0.2s ease', flexShrink:0,
        boxShadow: enabled ? '0 0 10px var(--ch-accent-dim)' : 'none',
      }}
    >
      <span style={{
        position:'absolute', top:'2px',
        left: enabled ? '19px' : '2px',
        width:'18px', height:'18px', borderRadius:'50%',
        background: enabled ? '#050505' : C.textSubtle,
        transition:'left 0.2s ease',
        boxShadow:'0 1px 4px rgba(0,0,0,0.5)',
      }} />
    </button>
  );
}

// ── Action button component ───────────────────────────────────
function ActionBtn({ label, onClick, isPrimary = false, danger = false }) {
  const [hov, setHov] = useState(false);
  if (danger) {
    return (
      <button
        type="button"
        onClick={onClick}
        onMouseEnter={() => setHov(true)}
        onMouseLeave={() => setHov(false)}
        style={{
          padding:'7px 16px', borderRadius:'9px', fontSize:'12px', fontWeight:600,
          border: `1px solid ${C.roseBdr}`,
          background: hov ? C.rose : C.roseDim,
          color: hov ? '#fff' : C.rose,
          cursor:'pointer', transition:'all 0.15s', whiteSpace:'nowrap',
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        padding:'7px 16px', borderRadius:'9px', fontSize:'12px', fontWeight:600,
        border: isPrimary ? 'none' : `1px solid ${hov ? C.borderHov : C.border}`,
        background: isPrimary ? C.accent : (hov ? C.cardHov : C.card),
        color: isPrimary ? '#050505' : (hov ? C.textPrim : C.textSec),
        cursor:'pointer', transition:'all 0.15s', whiteSpace:'nowrap',
      }}
    >
      {label}
    </button>
  );
}

export default function SettingsPage() {
  const { user, updateProfileImage } = useAuth();
  const { theme, setTheme, toggleTheme } = useTheme();
  const [searchParams] = useSearchParams();
  const activeTabParam = searchParams.get('tab') || 'security';

  const fileInputRef = useRef(null);
  const [showUrlInput, setShowUrlInput]     = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [feedback, setFeedback]             = useState({ type:'', message:'' });
  const [savingPassword, setSavingPassword] = useState(false);
  const [savingProfile, setSavingProfile]   = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showNewPw, setShowNewPw]           = useState(false);
  const [showConfirmPw, setShowConfirmPw]   = useState(false);
  const [passwordForm, setPasswordForm]     = useState({ currentPassword:'', newPassword:'', confirmPassword:'' });
  const [profileForm, setProfileForm]       = useState({
    companyName: user?.company_name || 'Coinstax',
    email: user?.email || 'admin@example.com',
    avatarUrl: user?.profile_image || '',
    walletAddress: '0x71C...89A2',
  });

  // Keep profileForm in sync with currently logged in user
  useEffect(() => {
    if (user) {
      setProfileForm((prev) => ({
        ...prev,
        companyName: user.company_name || prev.companyName,
        email: user.email || prev.email,
        avatarUrl: user.profile_image || '',
      }));
    }
  }, [user?.email, user?.profile_image, user?.company_name]);

  // Browse file and compress to crisp Data URL
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'error', message: 'Please select an image file (PNG, JPG, WebP).' });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setFeedback({ type: 'error', message: 'Image size should be under 10MB.' });
      return;
    }

    setUploadingImage(true);
    const reader = new FileReader();
    reader.onload = (readerEvent) => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 256;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        setProfileForm((prev) => ({ ...prev, avatarUrl: dataUrl }));
        setUploadingImage(false);
        setFeedback({ type: 'success', message: '✓ Photo loaded! Click "Save Changes" to apply to your account.' });
        setTimeout(() => setFeedback({ type: '', message: '' }), 4000);
      };
      img.onerror = () => {
        setUploadingImage(false);
        setFeedback({ type: 'error', message: 'Could not process image file.' });
      };
      img.src = readerEvent.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await apiClient.put('/company/profile', {
        companyName: profileForm.companyName,
        profile_image: profileForm.avatarUrl || null,
      });
      if (updateProfileImage) {
        await updateProfileImage(profileForm.avatarUrl || null);
      }
      setFeedback({ type: 'success', message: 'Profile details and avatar updated successfully!' });
      setTimeout(() => setFeedback({ type: '', message: '' }), 3000);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setFeedback({ type:'error', message:'New password and confirmation do not match.' });
      return;
    }
    setSavingPassword(true);
    try {
      await apiClient.post('/auth/change-password', { password: passwordForm.newPassword });
      setFeedback({ type:'success', message:'Password updated successfully!' });
      setShowPasswordModal(false);
      setPasswordForm({ currentPassword:'', newPassword:'', confirmPassword:'' });
    } catch (err) {
      setFeedback({ type:'error', message: err.message || 'Failed to update password.' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSelectTheme = (themeId) => {
    setTheme(themeId);
    setFeedback({ type: 'success', message: `Theme updated to "${THEME_PRESETS.find(t => t.id === themeId)?.name}"!` });
    setTimeout(() => setFeedback({ type: '', message: '' }), 3000);
  };

  return (
    <ProtectedLayout>
      <div style={{ fontFamily:"'Inter',sans-serif", userSelect:'none', paddingBottom:'40px', maxWidth:'1100px', margin:'0 auto', width:'100%' }}>

        {/* Page header */}
        <div style={{ marginBottom:'24px' }}>
          <h1 style={{ fontSize:'22px', fontWeight:800, color: C.textPrim, margin:0, letterSpacing:'-0.02em' }}>Settings</h1>
          <p style={{ fontSize:'12px', color: C.textSubtle, marginTop:'4px', marginBottom:0 }}>Manage your account security, profile, themes, and preferences.</p>
        </div>

        {/* Toast */}
        {feedback.message && (
          <div style={{
            display:'flex', alignItems:'center', justifyContent:'space-between',
            padding:'12px 16px', borderRadius:'12px', marginBottom:'18px', fontSize:'12px', fontWeight:600,
            background: feedback.type === 'error' ? C.roseDim : C.accentDim,
            color: feedback.type === 'error' ? C.rose : C.accent,
            border:`1px solid ${feedback.type === 'error' ? C.roseBdr : C.accentBdr}`,
          }}>
            <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
              {feedback.type === 'error'
                ? <AlertTriangle size={14} />
                : <CheckCircle2 size={14} />}
              <span>{feedback.message}</span>
            </div>
            <button type="button" onClick={() => setFeedback({ type:'', message:'' })} style={{ background:'transparent', border:'none', cursor:'pointer', color:'inherit', display:'flex' }}>
              <X size={14} />
            </button>
          </div>
        )}

        {/* Main Content */}
        <div style={{ display:'flex', flexDirection:'column', gap:'20px' }}>

          {/* Account Security */}
          {activeTabParam === 'security' && (
            <div style={{ display:'flex', flexDirection:'column', gap:'14px' }}>

              {/* Account Information card */}
              <div style={{ background: C.card, border:`1px solid ${C.border}`, borderRadius:'14px', padding:'20px' }}>
                <h3 style={{ fontSize:'13px', fontWeight:700, color: C.textPrim, margin:'0 0 4px' }}>Account Information</h3>
                <p style={{ fontSize:'11px', color: C.textSubtle, margin:'0 0 14px' }}>Your registered account details.</p>
                <SettingRow label="Email address" description="To change your email, please contact Customer Service.">
                  <span style={{ fontSize:'12px', color: C.textSec, fontFamily:"'JetBrains Mono',monospace", fontWeight:600 }}>
                    {profileForm.email}
                  </span>
                </SettingRow>
                <SettingRow label="Wallet address" description="Connect a preferred wallet address for Web3 authentication." borderBottom={false}>
                  <ActionBtn label="Connect wallet" onClick={() => alert('Wallet connection triggered')} />
                </SettingRow>
              </div>

              {/* Security Settings card */}
              <div style={{ background: C.card, border:`1px solid ${C.border}`, borderRadius:'14px', padding:'20px' }}>
                <h3 style={{ fontSize:'13px', fontWeight:700, color: C.textPrim, margin:'0 0 4px' }}>Security Settings</h3>
                <p style={{ fontSize:'11px', color: C.textSubtle, margin:'0 0 14px' }}>Manage 2FA and password protection.</p>

                <SettingRow
                  label="Google Authenticator (2FA)"
                  description="Use the Authenticator to get verification codes for better security."
                >
                  <Toggle enabled={twoFactorEnabled} onToggle={() => setTwoFactorEnabled(!twoFactorEnabled)} />
                </SettingRow>

                <SettingRow
                  label="Password"
                  description="Set a unique, strong password for better account protection."
                  borderBottom={false}
                >
                  <ActionBtn label="Set password" onClick={() => setShowPasswordModal(true)} />
                </SettingRow>
              </div>

              {/* Devices & Activities card */}
              <div style={{ background: C.card, border:`1px solid ${C.border}`, borderRadius:'14px', padding:'20px' }}>
                <h3 style={{ fontSize:'13px', fontWeight:700, color: C.textPrim, margin:'0 0 4px' }}>Devices &amp; Activities</h3>
                <p style={{ fontSize:'11px', color: C.textSubtle, margin:'0 0 14px' }}>Authorize and manage devices with account access.</p>

                <SettingRow label="Device Management" description="View and revoke authorized devices linked to your account.">
                  <ActionBtn label="Manage" onClick={() => alert('Device management panel opened')} />
                </SettingRow>

                {/* Active session tile */}
                <div style={{
                  display:'flex', alignItems:'center', justifyContent:'space-between',
                  marginTop:'10px', padding:'12px 14px', borderRadius:'10px',
                  background: C.panel, border:`1px solid ${C.border}`,
                }}>
                  <div style={{ display:'flex', alignItems:'center', gap:'10px' }}>
                    <div style={{ padding:'7px', borderRadius:'8px', background: C.card, border:`1px solid ${C.border}`, display:'flex', alignItems:'center' }}>
                      <Laptop size={14} style={{ color: C.textMuted }} />
                    </div>
                    <div>
                      <div style={{ fontSize:'12px', fontWeight:700, color: C.textPrim }}>Arc on macOS</div>
                      <div style={{ display:'flex', alignItems:'center', gap:'7px', marginTop:'2px' }}>
                        <span style={{ display:'flex', alignItems:'center', gap:'4px', fontSize:'10px', fontWeight:700, color: C.accent }}>
                          <span style={{ width:'5px', height:'5px', borderRadius:'50%', background: C.accent, display:'inline-block' }} />
                          Current session
                        </span>
                        <span style={{ fontSize:'10px', color: C.textSubtle }}>• Active: 126 sessions</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          )}

          {/* Theme Preferences */}
          {activeTabParam === 'theme' && (
            <div style={{ display:'flex', flexDirection:'column', gap:'16px' }}>
              <div style={{ background: C.card, border:`1px solid ${C.border}`, borderRadius:'14px', padding:'20px' }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'16px' }}>
                  <div>
                    <h3 style={{ fontSize:'14px', fontWeight:700, color: C.textPrim, margin:'0 0 4px', display:'flex', alignItems:'center', gap:'8px' }}>
                      <Palette size={16} style={{ color: C.accent }} />
                      Theme Preferences &amp; Color Combinations
                    </h3>
                    <p style={{ fontSize:'11px', color: C.textSubtle, margin:0 }}>
                      Choose your preferred color theme system. Your selection persists across browser sessions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    style={{
                      display:'flex', alignItems:'center', gap:'8px', padding:'8px 14px', borderRadius:'10px',
                      background: C.panel, border:`1px solid ${C.border}`, color: C.textPrim, fontSize:'12px', fontWeight:600, cursor:'pointer'
                    }}
                  >
                    <Sparkles size={14} style={{ color: C.accent }} />
                    Quick Light / Dark Toggle
                  </button>
                </div>

                {/* Theme Preset Cards Grid */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))', gap:'14px', marginTop:'16px' }}>
                  {THEME_PRESETS.map((preset) => {
                    const isSelected = theme === preset.id;
                    return (
                      <div
                        key={preset.id}
                        onClick={() => handleSelectTheme(preset.id)}
                        style={{
                          background: preset.panel,
                          border: `2px solid ${isSelected ? C.accent : C.border}`,
                          borderRadius: '12px',
                          padding: '14px',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                          position: 'relative',
                          boxShadow: isSelected ? `0 0 16px ${C.accentDim}` : 'none',
                        }}
                      >
                        {/* Header Swatch */}
                        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'12px' }}>
                          <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                            <span style={{ width:'14px', height:'14px', borderRadius:'50%', background: preset.bg, border:'1px solid rgba(255,255,255,0.2)', display:'inline-block' }} />
                            <span style={{ width:'14px', height:'14px', borderRadius:'50%', background: preset.panel, border:'1px solid rgba(255,255,255,0.2)', display:'inline-block' }} />
                            <span style={{ width:'14px', height:'14px', borderRadius:'50%', background: preset.accent, display:'inline-block', boxShadow:`0 0 6px ${preset.accent}` }} />
                          </div>

                          {isSelected && (
                            <span style={{ display:'flex', alignItems:'center', gap:'4px', fontSize:'10px', fontWeight:700, color: C.accent, background: C.accentDim, padding:'2px 8px', borderRadius:'999px', border:`1px solid ${C.accentBdr}` }}>
                              <Check size={11} /> Active
                            </span>
                          )}
                        </div>

                        {/* Title & Desc */}
                        <div style={{ fontSize:'13px', fontWeight:700, color: '#FFFFFF' }}>{preset.name}</div>
                        <div style={{ fontSize:'11px', color: 'rgba(255,255,255,0.6)', marginTop:'4px', lineHeight:'1.4' }}>{preset.desc}</div>

                        {/* Mode badge */}
                        <div style={{ marginTop:'12px', display:'flex', alignItems:'center', gap:'6px' }}>
                          <span style={{ fontSize:'10px', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.06em', color: preset.mode === 'light' ? '#0F172A' : '#94A3B8', background: preset.mode === 'light' ? '#E2E8F0' : 'rgba(255,255,255,0.1)', padding:'2px 6px', borderRadius:'4px' }}>
                            {preset.mode} Mode
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Profile */}
          {activeTabParam === 'profile' && (
            <div style={{ background: C.card, border:`1px solid ${C.border}`, borderRadius:'14px', padding:'20px', display:'flex', flexDirection:'column', gap:'20px' }}>
              <div>
                <h3 style={{ fontSize:'14px', fontWeight:700, color: C.textPrim, margin:'0 0 4px' }}>Profile &amp; Avatar Customization</h3>
                <p style={{ fontSize:'11px', color: C.textSubtle, margin:0 }}>Manage your display avatar (Google profile picture or custom image) and organization details.</p>
              </div>

              {/* Avatar Preview & File Browser */}
              <div style={{ display:'flex', alignItems:'center', gap:'18px', padding:'18px', background: C.panel, borderRadius:'14px', border:`1px solid ${C.border}` }}>
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  title="Click to browse and upload image from your computer"
                  style={{ position:'relative', flexShrink:0, cursor:'pointer' }}
                >
                  {profileForm.avatarUrl ? (
                    <img
                      src={profileForm.avatarUrl}
                      alt="Avatar"
                      referrerPolicy="no-referrer"
                      crossOrigin="anonymous"
                      style={{ width:'72px', height:'72px', borderRadius:'18px', objectFit:'cover', border:`2px solid ${C.accent}`, display:'block' }}
                      onError={(e) => { e.currentTarget.src = `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(profileForm.companyName || 'EDS')}`; }}
                    />
                  ) : (
                    <div style={{
                      width:'72px', height:'72px', borderRadius:'18px',
                      background: C.accent, display:'flex', alignItems:'center',
                      justifyContent:'center', color:'#050505',
                      fontWeight:900, fontSize:'22px', border:`2px solid ${C.border}`
                    }}>
                      {(profileForm.companyName || user?.email || 'US').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  {/* Camera overlay badge */}
                  <div style={{
                    position:'absolute', bottom:'-4px', right:'-4px',
                    width:'24px', height:'24px', borderRadius:'50%',
                    background: C.accent, border:'2px solid #000',
                    display:'flex', alignItems:'center', justifyContent:'center',
                    color: '#050505', boxShadow: '0 2px 6px rgba(0,0,0,0.4)'
                  }}>
                    <Camera size={12} />
                  </div>
                </div>

                <div style={{ flex:1, display:'flex', flexDirection:'column', gap:'8px' }}>
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:'8px' }}>
                    <div>
                      <div style={{ fontSize:'13px', fontWeight:700, color: C.textPrim }}>
                        Profile Photo
                      </div>
                      <div style={{ fontSize:'11px', color: C.textMuted }}>
                        JPG, PNG, GIF or WebP. Max 10MB.
                      </div>
                    </div>

                    <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileChange}
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        style={{
                          display:'inline-flex', alignItems:'center', gap:'6px',
                          padding:'7px 14px', borderRadius:'9px',
                          background: C.accent, color:'#050505',
                          fontSize:'12px', fontWeight:700, border:'none',
                          cursor:'pointer', transition:'opacity 0.15s'
                        }}
                      >
                        <FolderOpen size={14} />
                        <span>{uploadingImage ? 'Loading...' : 'Browse Photo'}</span>
                      </button>

                      {profileForm.avatarUrl && (
                        <button
                          type="button"
                          onClick={() => setProfileForm({ ...profileForm, avatarUrl: '' })}
                          style={{
                            display:'inline-flex', alignItems:'center', gap:'5px',
                            padding:'7px 12px', borderRadius:'9px',
                            background: C.roseDim, border:`1px solid ${C.roseBdr}`,
                            color: C.rose, fontSize:'12px', fontWeight:600,
                            cursor:'pointer'
                          }}
                          title="Remove photo and use initials"
                        >
                          <Trash2 size={13} />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Toggle Direct Image URL Input */}
                  <div style={{ marginTop:'4px' }}>
                    {!showUrlInput ? (
                      <button
                        type="button"
                        onClick={() => setShowUrlInput(true)}
                        style={{ background:'none', border:'none', padding:0, color: C.textSubtle, fontSize:'11px', textDecoration:'underline', cursor:'pointer' }}
                      >
                        + Paste Image URL directly instead
                      </button>
                    ) : (
                      <div style={{ display:'flex', alignItems:'center', gap:'6px', marginTop:'4px' }}>
                        <input
                          type="url"
                          value={profileForm.avatarUrl}
                          onChange={e => setProfileForm({ ...profileForm, avatarUrl: e.target.value })}
                          placeholder="https://lh3.googleusercontent.com/... or https://..."
                          style={{
                            flex:1, padding:'7px 10px', borderRadius:'8px',
                            border:`1px solid ${C.border}`, background: C.canvas,
                            color: C.textPrim, fontSize:'11px', outline:'none',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowUrlInput(false)}
                          style={{ padding:'6px 10px', borderRadius:'8px', background: C.card, border:`1px solid ${C.border}`, color: C.textMuted, fontSize:'11px', cursor:'pointer' }}
                        >
                          Close
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Quick Preset Avatars */}
                  <div style={{ display:'flex', alignItems:'center', gap:'6px', marginTop:'2px' }}>
                    <span style={{ fontSize:'10px', color: C.textSubtle }}>Or Choose Preset:</span>
                    {['Bot', 'Fox', 'Pixel', 'Coder'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setProfileForm({ ...profileForm, avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${preset}` })}
                        style={{
                          fontSize:'10px', padding:'2px 8px', borderRadius:'6px',
                          background: C.card, border:`1px solid ${C.border}`,
                          color: C.textSec, cursor:'pointer'
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Organization details */}
              <div style={{ display:'flex', flexDirection:'column', gap:'14px' }}>
                <div>
                  <label style={{ display:'block', fontSize:'11px', fontWeight:600, color: C.textMuted, marginBottom:'6px', textTransform:'uppercase', letterSpacing:'0.08em' }}>
                    Organization Name
                  </label>
                  <input
                    type="text"
                    value={profileForm.companyName}
                    onChange={e => setProfileForm({ ...profileForm, companyName: e.target.value })}
                    style={{
                      width:'100%', padding:'10px 14px', borderRadius:'9px',
                      border:`1px solid ${C.border}`, background: C.canvas,
                      color: C.textPrim, fontSize:'13px', outline:'none',
                      transition:'border-color 0.15s', boxSizing:'border-box',
                    }}
                    onFocus={e => e.target.style.borderColor = C.accent}
                    onBlur={e => e.target.style.borderColor = C.border}
                  />
                </div>
                <div style={{ display:'flex', justifyContent:'flex-end' }}>
                  <ActionBtn
                    label={savingProfile ? 'Saving Changes...' : 'Save Changes'}
                    variant="primary"
                    onClick={handleSaveProfile}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Notifications */}
          {activeTabParam === 'notifications' && (
            <div style={{ background: C.card, border:`1px solid ${C.border}`, borderRadius:'14px', padding:'20px' }}>
              <h3 style={{ fontSize:'13px', fontWeight:700, color: C.textPrim, margin:'0 0 4px' }}>Notification Preferences</h3>
              <p style={{ fontSize:'12px', color: C.textSubtle, margin:'0 0 20px' }}>
                Configure email and real-time webhook delivery alert rules.
              </p>
              <SettingRow label="Email Alerts" description="Receive email notifications for failed webhook deliveries.">
                <Toggle enabled={true} onToggle={() => {}} />
              </SettingRow>
              <SettingRow label="DLQ Alerts" description="Get notified when dead-letter queue entries exceed threshold." borderBottom={false}>
                <Toggle enabled={false} onToggle={() => {}} />
              </SettingRow>
            </div>
          )}
        </div>
      </div>

      {/* Password Modal */}
      {showPasswordModal && (
        <div style={{ position:'fixed', inset:0, zIndex:50, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(0,0,0,0.82)', backdropFilter:'blur(8px)', padding:'16px' }}>
          <div style={{ width:'100%', maxWidth:'420px', background: C.panel, border:`1px solid ${C.border}`, borderRadius:'18px', padding:'24px', boxShadow:'0 24px 64px rgba(0,0,0,0.7)' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', paddingBottom:'14px', borderBottom:`1px solid ${C.border}`, marginBottom:'18px' }}>
              <h3 style={{ fontSize:'15px', fontWeight:800, color: C.textPrim, margin:0, display:'flex', alignItems:'center', gap:'8px' }}>
                <Lock size={15} style={{ color: C.accent }} />
                Set New Password
              </h3>
              <button type="button" onClick={() => setShowPasswordModal(false)} style={{ background:'transparent', border:'none', cursor:'pointer', color: C.textMuted, display:'flex', padding:'4px' }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleChangePassword} style={{ display:'flex', flexDirection:'column', gap:'14px' }}>
              {[
                { label:'New Password', key:'newPassword', show:showNewPw, toggle:() => setShowNewPw(!showNewPw) },
                { label:'Confirm Password', key:'confirmPassword', show:showConfirmPw, toggle:() => setShowConfirmPw(!showConfirmPw) },
              ].map(({ label, key, show, toggle }) => (
                <div key={key}>
                  <label style={{ display:'block', fontSize:'11px', fontWeight:600, color: C.textMuted, marginBottom:'6px', textTransform:'uppercase', letterSpacing:'0.08em' }}>
                    {label}
                  </label>
                  <div style={{ position:'relative' }}>
                    <input
                      type={show ? 'text' : 'password'}
                      required
                      placeholder="Min 6 characters"
                      value={passwordForm[key]}
                      onChange={e => setPasswordForm({ ...passwordForm, [key]: e.target.value })}
                      style={{
                        width:'100%', padding:'10px 38px 10px 14px', borderRadius:'9px',
                        border:`1px solid ${C.border}`, background: C.canvas,
                        color: C.textPrim, fontSize:'13px', outline:'none',
                        transition:'border-color 0.15s', boxSizing:'border-box',
                      }}
                      onFocus={e => e.target.style.borderColor = C.accent}
                      onBlur={e => e.target.style.borderColor = C.border}
                    />
                    <button type="button" onClick={toggle} style={{ position:'absolute', right:'10px', top:'50%', transform:'translateY(-50%)', background:'transparent', border:'none', cursor:'pointer', color: C.textSubtle, display:'flex' }}>
                      {show ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              ))}

              <div style={{ display:'flex', justifyContent:'flex-end', gap:'10px', paddingTop:'8px', borderTop:`1px solid ${C.border}` }}>
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  style={{ padding:'8px 18px', borderRadius:'9px', border:`1px solid ${C.border}`, background: C.card, color: C.textMuted, fontSize:'12px', fontWeight:600, cursor:'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  style={{ padding:'8px 20px', borderRadius:'9px', background: C.accent, color:'#050505', fontSize:'12px', fontWeight:700, border:'none', cursor:'pointer', opacity: savingPassword ? 0.5 : 1 }}
                >
                  {savingPassword ? 'Saving...' : 'Save Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </ProtectedLayout>
  );
}
