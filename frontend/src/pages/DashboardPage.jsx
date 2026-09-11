import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  RefreshCw,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Activity,
  ChevronRight,
  Copy,
  X,
  FileText,
  Code2,
  Terminal,
} from 'lucide-react';
import ProtectedLayout from '../components/ProtectedLayout';
import { useAuth } from '../context/AuthContext';
import { useProjectStore } from '@/store/useProjectStore';
import apiClient from '@/api/client';
import { API_ENDPOINTS, WS_ENDPOINTS, withToken } from '@/utils/constants';

// ── Design tokens (CSS variable tokens for Light/Dark mode) ──
const C = {
  canvas:      'var(--ch-canvas)',
  panel:       'var(--ch-panel)',
  card:        'var(--ch-card)',
  cardHov:     'var(--ch-card-hover)',
  border:      'var(--ch-border)',
  borderAlt:   'var(--ch-border-alt)',
  borderHov:   'var(--ch-border-hover)',
  accent:      'var(--ch-accent)',
  accentDim:   'var(--ch-accent-dim)',
  accentBdr:   'var(--ch-accent-border)',
  textPrim:    'var(--ch-text-primary)',
  textSec:     'var(--ch-text-secondary)',
  textMuted:   'var(--ch-text-muted)',
  textSubtle:  'var(--ch-text-subtle)',
  rose:        'var(--ch-rose)',
  roseDim:     'var(--ch-rose-dim)',
  roseBdr:     'var(--ch-rose-border)',
  amber:       'var(--ch-amber)',
  amberDim:    'var(--ch-amber-dim)',
  amberBdr:    'var(--ch-amber-border)',
  blue:        'var(--ch-blue)',
  blueDim:     'var(--ch-blue-dim)',
  blueBdr:     'var(--ch-blue-border)',
};

// ── Safe date formatting helpers ─────────────────────────────
const parseSafeDate = (val) => {
  if (!val) return null;
  try {
    const s = typeof val === 'string' ? val.replace(' ', 'T') : val;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
};

const safeIso = (val) => {
  const d = parseSafeDate(val);
  return d ? d.toISOString() : (typeof val === 'string' && val.trim() ? val : new Date().toISOString());
};

const safeTime = (val) => {
  const d = parseSafeDate(val);
  return d ? d.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit', second:'2-digit' }) : '—:——:——';
};

const safeDate = (val) => {
  const d = parseSafeDate(val);
  return d ? d.toLocaleDateString('en-GB', { day:'2-digit', month:'short' }) : '— —';
};

// ═══════════════════════════════════════════════════════════════
//   DASHBOARD PAGE
// ═══════════════════════════════════════════════════════════════
export default function DashboardPage({ initialSubView = 'overview' }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [subView, setSubView] = useState(initialSubView);
  const {
    companyMetrics,
    setCompanyMetrics,
    companyMetricsLoading,
    setCompanyMetricsLoading
  } = useProjectStore();

  useEffect(() => {
    if (initialSubView) setSubView(initialSubView);
  }, [initialSubView]);

  // ── Data loading (Metrics only, logs are in Logs Explorer) ──
  const loadCompanyData = async (silent = false) => {
    if (!silent && !companyMetrics) setCompanyMetricsLoading(true);
    try {
      const { data: metricsData } = await apiClient.get(API_ENDPOINTS.METRICS.COMPANY);
      setCompanyMetrics(metricsData);
    } catch (err) {
      console.error('Failed to load company metrics:', err);
    } finally {
      if (!silent) setCompanyMetricsLoading(false);
    }
  };

  useEffect(() => {
    loadCompanyData(companyMetrics ? true : false);
    const refreshInterval = setInterval(() => loadCompanyData(true), 30000);

    let socket = null;
    let reconnectTimer = null;
    let retryCount = 0;

    const connectWs = () => {
      const token = user?.access_token || (localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user'))?.access_token : null);
      if (!token) return;
      const wsUrl = withToken(WS_ENDPOINTS.DASHBOARD(), token);
      try {
        socket = new WebSocket(wsUrl);
        socket.onopen  = () => { retryCount = 0; loadCompanyData(true); };
        socket.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            const isMetricsUpdate = payload.type === 'DASHBOARD_UPDATE' || payload.total_webhooks !== undefined || payload.total_webhooks_24h !== undefined || payload.success_rate !== undefined || payload.success_rate_pct !== undefined;
            if (isMetricsUpdate) {
              setCompanyMetrics((prev) => {
                const totalWh = payload.total_webhooks_24h ?? payload.total_webhooks ?? prev?.total_webhooks_24h ?? 0;
                const failed = payload.failed_count ?? prev?.failed_count ?? (totalWh > 0 && payload.failure_rate_pct != null ? Math.round(totalWh * (payload.failure_rate_pct / 100)) : (prev?.failed_count ?? 0));
                const successful = payload.successful_count ?? payload.success_count ?? prev?.successful_count ?? prev?.success_count ?? (totalWh > 0 && payload.success_rate_pct != null ? Math.round(totalWh * (payload.success_rate_pct / 100)) : (prev?.successful_count ?? 0));
                const derivedFailureRate = totalWh > 0 ? (payload.failure_rate_pct ?? payload.failure_rate ?? (failed != null ? Math.round((failed / Math.max(totalWh, 1)) * 10000) / 100 : (prev?.failure_rate_pct ?? 0))) : (prev?.failure_rate_pct ?? 0);
                const derivedSuccessRate = payload.success_rate_pct ?? payload.success_rate ?? prev?.success_rate_pct ?? null;
                const activeProj = payload.active_projects_count ?? payload.active_projects ?? prev?.active_projects_count ?? 0;
                const totalProj = payload.total_projects_count ?? payload.total_projects ?? prev?.total_projects_count ?? 0;
                const dlqCount = payload.total_dlq_count ?? payload.dlq_count ?? prev?.total_dlq_count ?? 0;
                const throughputSeries = (Array.isArray(payload.throughput_series) && payload.throughput_series.length > 0)
                  ? payload.throughput_series
                  : (prev?.throughput_series || []);

                return {
                  ...(prev || {}),
                  ...payload,
                  total_webhooks_24h:   totalWh,
                  successful_count:     successful,
                  failed_count:         failed,
                  success_rate_pct:     derivedSuccessRate,
                  failure_rate_pct:     derivedFailureRate,
                  avg_latency_ms:       payload.avg_latency_ms ?? prev?.avg_latency_ms ?? 0,
                  active_projects_count:activeProj,
                  total_projects_count: totalProj,
                  total_dlq_count:      dlqCount,
                  throughput_series:    throughputSeries,
                };
              });
            }
          } catch (err) { console.warn('Dashboard WS parse error:', err); }
        };
        socket.onclose = () => {
          const delay = Math.min(1000 * Math.pow(2, retryCount), 15000);
          retryCount++;
          reconnectTimer = setTimeout(connectWs, delay);
        };
        socket.onerror = () => { try { socket.close(); } catch {} };
      } catch (err) { console.warn('WebSocket connection error:', err); }
    };

    connectWs();
    return () => { clearInterval(refreshInterval); if (reconnectTimer) clearTimeout(reconnectTimer); if (socket) socket.close(); };
  }, [user?.access_token]);

  // ── Derived metrics ──
  const m = companyMetrics || {
    total_webhooks_24h: 0, success_rate_pct: null, failure_rate_pct: 0.0,
    avg_latency_ms: 0.0, p50_latency_ms: 0.0, p90_latency_ms: 0.0,
    p95_latency_ms: 0.0, p99_latency_ms: 0.0,
    active_projects_count: 0, total_projects_count: 0, total_dlq_count: 0, throughput_series: [],
  };

  const totalSent      = m.total_webhooks_24h || 0;
  const isColdStart    = m.success_rate_pct === null || m.success_rate_pct === undefined;
  const successCount   = m.successful_deliveries ?? m.successful_count ?? m.success_count ?? (isColdStart ? 0 : Math.round(totalSent * ((m.success_rate_pct || 0) / 100)));
  const failedCount    = m.failed_count ?? Math.round(totalSent * ((m.failure_rate_pct || 0) / 100));
  const pendingCount   = m.total_dlq_count || 0;
  const retryRate      = `${(m.failure_rate_pct || 0).toFixed(1)}%`;
  const series         = Array.isArray(m.throughput_series) ? m.throughput_series : [];

  // ── SVG chart geometry ──
  const chartGeometry = useMemo(() => {
    const W = 500, H = 110, base = 140;
    if (!series.length) return { linePath:`M 0 ${base} L ${W} ${base}`, areaPath:`M 0 ${base} L ${W} ${base} L ${W} 160 L 0 160 Z`, peakX:W/2, peakY:base, peakTotal:0 };
    const maxVal = Math.max(...series.map(s => s.total || 0), 1);
    const pts = series.map((s, i) => ({ x: series.length > 1 ? (i/(series.length-1))*W : W/2, y: base - ((s.total||0)/maxVal)*H, total: s.total||0 }));
    const linePath = pts.reduce((acc,p,i) => i===0 ? `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}` : `${acc} L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`, '');
    let peak = pts[0];
    pts.forEach(p => { if (p.total > (peak.total||0)) peak = p; });
    return { linePath, areaPath:`${linePath} L ${W} 160 L 0 160 Z`, peakX:peak.x, peakY:peak.y, peakTotal:peak.total };
  }, [series]);

  const getSparkline = (key='total') => {
    if (!series.length) return 'M 2 10 L 38 10';
    const vals = series.map(s => s[key]||0);
    const mx = Math.max(...vals, 1);
    return vals.map((v,i) => `${i===0?'M':'L'} ${(2+(i/(vals.length-1))*36).toFixed(1)} ${(14-(v/mx)*10).toFixed(1)}`).join(' ');
  };

  // ── Metric tile component ──
  const MetricTile = ({ label, value, sparkKey, valueColor, onClick, title }) => (
    <div
      onClick={onClick}
      title={title}
      style={{
        padding:'16px', borderRadius:'14px',
        background: C.card, border:`1px solid ${C.border}`,
        cursor: onClick ? 'pointer' : 'default',
        transition:'border-color 0.15s', display:'flex', flexDirection:'column', gap:'6px',
      }}
      onMouseEnter={e => e.currentTarget.style.borderColor = C.borderHov}
      onMouseLeave={e => e.currentTarget.style.borderColor = C.border}
    >
      <span style={{ fontSize:'10px', fontWeight:700, color: C.textSubtle, textTransform:'uppercase', letterSpacing:'0.1em' }}>
        {label} ↗
      </span>
      <div style={{ display:'flex', alignItems:'center', gap:'10px' }}>
        <span style={{ fontSize:'22px', fontWeight:900, color: valueColor || C.textPrim, letterSpacing:'-0.02em' }}>
          {value}
        </span>
        <svg width="40" height="16" viewBox="0 0 40 16" fill="none" stroke={valueColor || C.accent} strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d={getSparkline(sparkKey)} />
        </svg>
      </div>
    </div>
  );

  // ── Sub-nav button ──
  const SubNavBtn = ({ view, label }) => (
    <button
      type="button"
      onClick={() => { setSubView(view); navigate(`/dashboard/${view}`); }}
      style={{
        padding:'7px 16px', fontSize:'12px', fontWeight: subView===view ? 700 : 600,
        borderRadius:'9px', border:`1px solid ${subView===view ? C.borderHov : C.border}`,
        background: subView===view ? C.card : 'transparent',
        color: subView===view ? C.accent : C.textMuted,
        cursor:'pointer', transition:'all 0.15s',
      }}
    >
      {label}
    </button>
  );

  return (
    <ProtectedLayout>
      <div style={{ display:'flex', flexDirection:'column', gap:'24px', fontFamily:"'Inter',sans-serif", userSelect:'none', paddingBottom:'40px' }}>

        {/* ─── 1. Page Header ─── */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', paddingBottom:'16px', borderBottom:`1px solid ${C.border}` }}>
          <div>
            <h1 style={{ fontSize:'22px', fontWeight:800, color: C.textPrim, margin:0, letterSpacing:'-0.02em' }}>
              Company Webhooks Dashboard
            </h1>
            <p style={{ fontSize:'12px', color: C.textSubtle, marginTop:'4px', marginBottom:0 }}>
              Real-time ingress telemetry &amp; system health monitoring
            </p>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
            <button
              type="button"
              onClick={() => loadCompanyData(false)}
              style={{ padding:'7px', borderRadius:'9px', border:`1px solid ${C.border}`, background: C.card, color: C.textMuted, cursor:'pointer', display:'flex', alignItems:'center', transition:'all 0.15s' }}
              onMouseEnter={e => e.currentTarget.style.color = C.textPrim}
              onMouseLeave={e => e.currentTarget.style.color = C.textMuted}
              title="Refresh"
            >
              <RefreshCw size={14} className={companyMetricsLoading ? 'ch-spinner' : ''} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard/projects')}
              style={{ display:'flex', alignItems:'center', gap:'6px', padding:'8px 16px', background: C.accent, color:'#050505', fontSize:'12px', fontWeight:700, border:'none', borderRadius:'9px', cursor:'pointer', transition:'all 0.15s' }}
              onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 0 20px rgba(57,255,20,0.3)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
              onMouseLeave={e => { e.currentTarget.style.boxShadow = 'none'; e.currentTarget.style.transform = 'none'; }}
            >
              <span>Manage Projects</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        {/* ─── 2. Metrics Row ─── */}
        {companyMetricsLoading && !companyMetrics ? (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:'14px', paddingBottom:'24px', borderBottom:`1px solid ${C.border}` }}>
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="animate-pulse" style={{ height:'76px', borderRadius:'14px', background: C.card, border:`1px solid ${C.border}` }} />
            ))}
          </div>
        ) : (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:'14px', paddingBottom:'24px', borderBottom:`1px solid ${C.border}` }}>
            <MetricTile label="Total Sent"   value={totalSent.toLocaleString()} sparkKey="total"  onClick={() => navigate('/dashboard/projects?sort=volume')} title="View by volume" />
            <MetricTile label="Successful"   value={isColdStart ? '0' : successCount.toLocaleString()} sparkKey="success" valueColor={C.accent} onClick={() => navigate('/dashboard/projects?sort=success')} />
            <MetricTile label="Failed"        value={failedCount} sparkKey="failed" valueColor={C.rose} onClick={() => navigate('/dashboard/projects?sort=failure')} />
            <MetricTile label="Pending DLQ"  value={pendingCount} sparkKey="failed" valueColor={C.amber} onClick={() => navigate('/dashboard/projects?sort=dlq')} />
            <MetricTile label="Retry Rate"   value={retryRate}   sparkKey="failed" valueColor={C.rose} onClick={() => navigate('/dashboard/projects?sort=failure')} />
          </div>
        )}

        {/* ─── 3. Charts Row ─── */}
        <div style={{ display:'grid', gridTemplateColumns:'7fr 5fr', gap:'16px' }}>

          {/* Left: Throughput Chart */}
          <div style={{ borderRadius:'16px', border:`1px solid ${C.border}`, background: C.card, padding:'22px', display:'flex', flexDirection:'column', gap:'14px' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <div>
                <h2 style={{ fontSize:'13px', fontWeight:800, color: C.textPrim, margin:0, letterSpacing:'-0.01em' }}>
                  Webhook Delivery Statistics
                </h2>
                <p style={{ fontSize:'11px', color: C.textSubtle, margin:'3px 0 0' }}>Real-time throughput trend (24h)</p>
              </div>
              <select style={{ borderRadius:'8px', border:`1px solid ${C.border}`, background: C.canvas, fontSize:'11px', padding:'5px 10px', color: C.textMuted, outline:'none', cursor:'pointer' }}>
                <option>Last 24 Hours</option>
              </select>
            </div>

            <div style={{ position:'relative', height:'200px' }}>
              <svg style={{ width:'100%', height:'100%', overflow:'visible' }} viewBox="0 0 500 160" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="splineGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%"   stopColor={C.accent} stopOpacity="0.3" />
                    <stop offset="100%" stopColor={C.accent} stopOpacity="0"   />
                  </linearGradient>
                </defs>
                <line x1="0" y1="40"  x2="500" y2="40"  stroke={C.borderAlt} strokeDasharray="3 3" />
                <line x1="0" y1="80"  x2="500" y2="80"  stroke={C.borderAlt} strokeDasharray="3 3" />
                <line x1="0" y1="120" x2="500" y2="120" stroke={C.borderAlt} strokeDasharray="3 3" />
                <path d={chartGeometry.areaPath} fill="url(#splineGrad)" />
                <path d={chartGeometry.linePath} fill="none" stroke={C.accent} strokeWidth="2.5" strokeLinecap="round" />
                <circle cx={chartGeometry.peakX} cy={chartGeometry.peakY} r="4.5" fill={C.accent} stroke="#fff" strokeWidth="1.5" />
              </svg>
              {chartGeometry.peakTotal > 0 && (
                <div style={{ position:'absolute', top:'10px', left:`${(chartGeometry.peakX/500)*100}%`, transform:'translateX(-50%)', borderRadius:'8px', background: C.panel, border:`1px solid ${C.border}`, padding:'5px 10px', pointerEvents:'none', whiteSpace:'nowrap' }}>
                  <div style={{ fontSize:'9px', color: C.textSubtle, fontFamily:"'JetBrains Mono',monospace" }}>Peak Traffic</div>
                  <div style={{ fontSize:'11px', fontWeight:700, color: C.accent, fontFamily:"'JetBrains Mono',monospace" }}>{chartGeometry.peakTotal} Webhooks</div>
                </div>
              )}
            </div>

            <div style={{ display:'flex', justifyContent:'space-between', fontSize:'10px', color: C.textSubtle, fontFamily:"'JetBrains Mono',monospace", paddingTop:'8px', borderTop:`1px solid ${C.border}` }}>
              {['0:00','6:00','12:00','18:00','24:00'].map(t => <span key={t}>{t}</span>)}
            </div>
          </div>

          {/* Right: Donut Chart */}
          <div style={{ borderRadius:'16px', border:`1px solid ${C.border}`, background: C.card, padding:'22px', display:'flex', flexDirection:'column', gap:'14px' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <div>
                <h2 style={{ fontSize:'13px', fontWeight:800, color: C.textPrim, margin:0, letterSpacing:'-0.01em' }}>
                  Delivery Status Distribution
                </h2>
                <p style={{ fontSize:'11px', color: C.textSubtle, margin:'3px 0 0' }}>Real-time status ratio</p>
              </div>
              <select style={{ borderRadius:'8px', border:`1px solid ${C.border}`, background: C.canvas, fontSize:'11px', padding:'5px 10px', color: C.textMuted, outline:'none', cursor:'pointer' }}>
                <option>All Events</option>
              </select>
            </div>

            <div style={{ display:'flex', alignItems:'center', justifyContent:'center', position:'relative', padding:'8px 0' }}>
              <svg style={{ width:'132px', height:'132px', transform:'rotate(-90deg)' }} viewBox="0 0 36 36">
                <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke={C.border} strokeWidth="3.5" />
                <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke={C.accent} strokeWidth="3.5" strokeDasharray={`${isColdStart ? 0 : (m.success_rate_pct||100)}, 100`} />
                {m.failure_rate_pct > 0 && (
                  <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke={C.rose} strokeWidth="3.5" strokeDasharray={`${m.failure_rate_pct}, 100`} strokeDashoffset={`-${isColdStart ? 0 : (m.success_rate_pct||100)}`} />
                )}
              </svg>
              <div style={{ position:'absolute', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', textAlign:'center' }}>
                <span style={{ fontSize:'9px', color: C.textSubtle, fontFamily:"'JetBrains Mono',monospace", textTransform:'uppercase', letterSpacing:'0.08em' }}>Total</span>
                <span style={{ fontSize:'18px', fontWeight:900, color: C.textPrim, letterSpacing:'-0.02em' }}>{totalSent}</span>
              </div>
            </div>

            <div style={{ display:'flex', justifyContent:'space-around', paddingTop:'10px', borderTop:`1px solid ${C.border}` }}>
              {[
                { color: C.accent, label:'Successful', count:`${successCount}`, pct:isColdStart?'N/A':`${m.success_rate_pct}%` },
                { color: C.rose,   label:'Failed/DLQ', count:`${failedCount}`, pct:`${m.failure_rate_pct}%` },
              ].map(item => (
                <div key={item.label} style={{ display:'flex', alignItems:'center', gap:'7px' }}>
                  <span style={{ width:'9px', height:'9px', borderRadius:'50%', background: item.color, flexShrink:0 }} />
                  <div>
                    <div style={{ fontSize:'12px', fontWeight:600, color: C.textSec }}>{item.label}</div>
                    <div style={{ fontSize:'10px', color: C.textSubtle, fontFamily:"'JetBrains Mono',monospace" }}>{item.count} ({item.pct})</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ─── 4. Latency Percentiles ─── */}
        <div style={{ borderRadius:'16px', border:`1px solid ${C.border}`, background: C.card, padding:'22px' }}>
          <h3 style={{ fontSize:'13px', fontWeight:700, color: C.textPrim, margin:'0 0 16px', display:'flex', alignItems:'center', gap:'7px' }}>
            <Clock size={14} style={{ color: C.accent }} />
            Latency Percentiles
          </h3>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:'16px' }}>
            {[
              { label:'P50', val: m.p50_latency_ms||0 },
              { label:'P90', val: m.p90_latency_ms||0 },
              { label:'P95', val: m.p95_latency_ms||0 },
              { label:'P99', val: m.p99_latency_ms||0 },
            ].map(({ label, val }) => (
              <div key={label} style={{ padding:'14px', borderRadius:'10px', background: C.panel, border:`1px solid ${C.border}` }}>
                <span style={{ fontSize:'10px', fontWeight:700, color: C.textSubtle, textTransform:'uppercase', letterSpacing:'0.1em', fontFamily:"'JetBrains Mono',monospace", display:'block' }}>{label}</span>
                <span style={{ fontSize:'18px', fontWeight:900, color: C.textPrim, marginTop:'6px', display:'block', letterSpacing:'-0.02em' }}>
                  {val} <span style={{ fontSize:'11px', fontWeight:400, color: C.textSubtle }}>ms</span>
                </span>
              </div>
            ))}
          </div>
        </div>

      </div>
    </ProtectedLayout>
  );
}
