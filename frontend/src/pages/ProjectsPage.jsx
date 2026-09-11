import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, X, AlertTriangle, CheckCircle2, Clock, Calendar, Database, ShieldCheck } from 'lucide-react';
import ProtectedLayout from '../components/ProtectedLayout';
import ProjectsGrid from '../components/dashboard/ProjectsGrid';
import apiClient from '@/api/client';
import { API_ENDPOINTS } from '@/utils/constants';
import { createProjectPayload } from '@/utils/projectPayloads';

export default function ProjectsPage({ initialSubView = 'directory' }) {
  const navigate = useNavigate();
  const [subView, setSubView] = useState(initialSubView);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  useEffect(() => {
    if (initialSubView) setSubView(initialSubView);
  }, [initialSubView]);
  
  const [newProjectForm, setNewProjectForm] = useState({
    name: '',
    description: '',
    targetUrl: '',
    retentionMode: 'preset_days',
    retentionDays: 30,
    deleteDate: '',
    deleteHour: '04',
    deleteMinute: '03',
    deleteSecond: '02',
  });

  const loadProjects = async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get(API_ENDPOINTS.PROJECTS.LIST);
      setProjects(Array.isArray(data) ? data : []);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to load projects' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newProjectForm.name.trim()) return;

    setCreating(true);
    setFeedback({ type: '', message: '' });
    try {
      const formattedTime = `${String(newProjectForm.deleteHour).padStart(2, '0')}:${String(newProjectForm.deleteMinute).padStart(2, '0')}:${String(newProjectForm.deleteSecond).padStart(2, '0')}`;
      
      const payload = createProjectPayload({
        name: newProjectForm.name.trim(),
        description: newProjectForm.description.trim(),
        eventConfigs: [{ event_type: 'webhook.received', target_urls: [newProjectForm.targetUrl.trim()] }],
        isActive: true,
        retentionMode: newProjectForm.retentionMode,
        retentionDays: Number(newProjectForm.retentionDays),
        deleteDate: newProjectForm.deleteDate,
        deleteTime: formattedTime,
      });

      payload.metadata_json = {
        retention_mode: newProjectForm.retentionMode,
        delete_hour: newProjectForm.deleteHour,
        delete_minute: newProjectForm.deleteMinute,
        delete_second: newProjectForm.deleteSecond,
        delete_time: formattedTime,
      };

      const { data: created } = await apiClient.post(API_ENDPOINTS.PROJECTS.CREATE, payload);
      setFeedback({ type: 'success', message: `✓ Project "${created.name}" created successfully!` });
      setShowCreateModal(false);
      setNewProjectForm({
        name: '',
        description: '',
        targetUrl: '',
        retentionMode: 'preset_days',
        retentionDays: 30,
        deleteDate: '',
        deleteHour: '04',
        deleteMinute: '03',
        deleteSecond: '02',
      });
      navigate(`/dashboard/projects/${created.id}`);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to create project.' });
    } finally {
      setCreating(false);
    }
  };

  return (
    <ProtectedLayout title="Project Management Directory" eyebrow="Workspace Setup">
      <div style={{ display:'flex', flexDirection:'column', gap:'20px', fontFamily:"'Inter',sans-serif", paddingBottom:'40px' }}>

        {/* Page header */}
        <div style={{ paddingBottom:'16px', borderBottom:'1px solid #232326' }}>
          <h1 style={{ fontSize:'22px', fontWeight:800, color:'#FFFFFF', margin:0, letterSpacing:'-0.02em' }}>Project Management</h1>
          <p style={{ fontSize:'12px', color:'#71717A', marginTop:'4px', marginBottom:0 }}>Provision, configure, and monitor all project webhook nodes.</p>
        </div>

        {/* Sub-Navigation Pill Bar */}
        <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
          {[['directory','Project Directory'], ['tenant-rules','Tenant Isolation Rules'], ['routing-rules','Event Routing Rules']].map(([view, label]) => (
            <button
              key={view}
              type="button"
              onClick={() => { setSubView(view); navigate(view === 'directory' ? '/projects' : `/projects/${view}`); }}
              style={{
                padding:'7px 16px', fontSize:'12px', fontWeight: subView===view ? 700 : 600,
                borderRadius:'9px', border:`1px solid ${subView===view ? '#2E2E32' : '#232326'}`,
                background: subView===view ? '#1A1A1C' : 'transparent',
                color: subView===view ? '#39FF14' : '#A1A1AA',
                cursor:'pointer', transition:'all 0.15s',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {feedback.message && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'12px 16px', borderRadius:'12px', fontSize:'12px', fontWeight:600, background: feedback.type==='error' ? 'rgba(244,63,94,0.10)' : 'rgba(57,255,20,0.10)', color: feedback.type==='error' ? '#F43F5E' : '#39FF14', border:`1px solid ${feedback.type==='error' ? 'rgba(244,63,94,0.22)' : 'rgba(57,255,20,0.22)'}` }}>
            <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
              {feedback.type === 'error' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
              <span>{feedback.message}</span>
            </div>
            <button type="button" onClick={() => setFeedback({ type:'', message:'' })} style={{ background:'transparent', border:'none', cursor:'pointer', color:'inherit', display:'flex' }}>
              <X size={14} />
            </button>
          </div>
        )}

        {subView === 'directory' && (
          <ProjectsGrid
            projects={projects}
            onRefresh={loadProjects}
            onCreateClick={() => setShowCreateModal(true)}
          />
        )}

        {subView === 'tenant-rules' && (
          <div style={{ borderRadius:'16px', border:'1px solid #232326', background:'#1A1A1C', padding:'24px', display:'flex', flexDirection:'column', gap:'16px' }}>
            <div style={{ paddingBottom:'14px', borderBottom:'1px solid #232326' }}>
              <h3 style={{ fontSize:'14px', fontWeight:800, color:'#FFFFFF', margin:0, display:'flex', alignItems:'center', gap:'8px' }}>
                <ShieldCheck size={16} style={{ color:'#39FF14' }} />
                Tenant Isolation Boundaries &amp; Security Rules
              </h3>
              <p style={{ fontSize:'12px', color:'#71717A', marginTop:'6px', marginBottom:0 }}>Enforces isolated Redis key namespaces, HMAC-SHA256 signature requirements, and rate limit quotas.</p>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:'14px' }}>
              {[{t:'Strict Namespace Isolation',c:'#39FF14',d:'Each project operates in isolated Redis Pub/Sub channels and database scope.'},{t:'Signature Enforcement',c:'#39FF14',d:'Mandatory constant-time HMAC-SHA256 verification on all incoming webhook payloads.'},{t:'Rate Limiting & Throttling',c:'#F59E0B',d:'Per-second sliding window limits (100 req/sec per node) backed by Redis atomic memory.'}].map(({t,c,d}) => (
                <div key={t} style={{ borderRadius:'12px', border:'1px solid #232326', background:'#0E0E0F', padding:'16px' }}>
                  <div style={{ fontSize:'12px', fontWeight:700, color:c, marginBottom:'6px' }}>{t}</div>
                  <p style={{ fontSize:'11px', color:'#71717A', margin:0, lineHeight:'1.6' }}>{d}</p>
                </div>
              ))}
            </div>
            <div style={{ borderRadius:'12px', border:'1px solid #232326', background:'#0E0E0F', padding:'16px' }}>
              <div style={{ fontSize:'12px', fontWeight:700, color:'#E4E4E7', marginBottom:'10px' }}>Active Tenant Workspaces</div>
              <div style={{ display:'flex', flexDirection:'column' }}>
                {projects.map((p) => (
                  <div key={p.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 0', borderBottom:'1px solid #1F1F23' }}>
                    <div>
                      <div style={{ fontSize:'12px', fontWeight:600, color:'#FFFFFF' }}>{p.name}</div>
                      <div style={{ fontSize:'10px', color:'#71717A', fontFamily:"'JetBrains Mono',monospace", marginTop:'2px' }}>ID: {p.id} • Retention: {p.retention_days || 30} Days</div>
                    </div>
                    <span style={{ fontSize:'10px', fontWeight:700, fontFamily:"'JetBrains Mono',monospace", background:'rgba(57,255,20,0.10)', color:'#39FF14', padding:'3px 10px', borderRadius:'999px', border:'1px solid rgba(57,255,20,0.22)' }}>Isolated Active</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {subView === 'routing-rules' && (
          <div style={{ borderRadius:'16px', border:'1px solid #232326', background:'#1A1A1C', padding:'24px', display:'flex', flexDirection:'column', gap:'16px' }}>
            <div style={{ paddingBottom:'14px', borderBottom:'1px solid #232326' }}>
              <h3 style={{ fontSize:'14px', fontWeight:800, color:'#FFFFFF', margin:0, display:'flex', alignItems:'center', gap:'8px' }}>
                <Database size={16} style={{ color:'#39FF14' }} />
                Event Routing Rules &amp; Destination Targets
              </h3>
              <p style={{ fontSize:'12px', color:'#71717A', marginTop:'6px', marginBottom:0 }}>Configure multi-destination URL targets, fallbacks, and dead-letter routing queues.</p>
            </div>
            <div style={{ display:'flex', flexDirection:'column', gap:'10px' }}>
              {projects.map((p) => (
                <div key={p.id} style={{ borderRadius:'12px', border:'1px solid #232326', background:'#0E0E0F', padding:'16px', display:'flex', alignItems:'center', justifyContent:'space-between', gap:'12px' }}>
                  <div>
                    <div style={{ fontSize:'12px', fontWeight:700, color:'#39FF14' }}>{p.name}</div>
                    <p style={{ fontSize:'11px', color:'#71717A', margin:'4px 0 0', lineHeight:'1.5' }}>Routes event types to upstream endpoints with exponential backoff retries (1–5 attempts) and DLQ failover.</p>
                  </div>
                  <button type="button" onClick={() => navigate(`/projects/${p.id}`)} style={{ fontSize:'11px', fontWeight:700, color:'#39FF14', background:'transparent', border:'none', cursor:'pointer', whiteSpace:'nowrap' }}>
                    Configure →
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Provision New Project Node Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#1f1f23] bg-[#121214] p-6 space-y-5 shadow-2xl custom-scrollbar text-zinc-100">
              <div className="flex items-center justify-between border-b border-[#1f1f23] pb-3">
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Plus className="h-5 w-5 text-emerald-400" />
                  Provision New Project Workspace Node
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="text-zinc-400 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleCreate} className="space-y-4 text-xs font-sans">
                {/* Basic Metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-zinc-400 uppercase tracking-wider mb-1">
                      Project Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Payment Gateway Ingestion"
                      value={newProjectForm.name}
                      onChange={(e) => setNewProjectForm((prev) => ({ ...prev, name: e.target.value }))}
                      className="w-full rounded-xl border border-[#1f1f23] bg-[#09090b] px-3.5 py-2.5 text-white outline-none focus:border-[#10b981] font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-zinc-400 uppercase tracking-wider mb-1">
                      Description
                    </label>
                    <input
                      type="text"
                      placeholder="Optional project purpose..."
                      value={newProjectForm.description}
                      onChange={(e) => setNewProjectForm((prev) => ({ ...prev, description: e.target.value }))}
                      className="w-full rounded-xl border border-[#1f1f23] bg-[#09090b] px-3.5 py-2.5 text-zinc-200 outline-none focus:border-[#10b981]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Default Webhook Endpoint URL *
                  </label>
                  <input
                    type="url"
                    required
                    placeholder="https://api.yourcompany.com/webhooks"
                    value={newProjectForm.targetUrl}
                    onChange={(e) => setNewProjectForm((prev) => ({ ...prev, targetUrl: e.target.value }))}
                    className="w-full rounded-xl border border-[#1f1f23] bg-[#09090b] px-3.5 py-2.5 font-mono text-emerald-400 outline-none focus:border-[#10b981]"
                  />
                </div>

                {/* Custom Data Retention Settings */}
                <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-400 font-extrabold text-xs">
                    <Clock className="h-4 w-4" />
                    <span>Project-Level Retention & Purge Settings</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-bold text-zinc-400 uppercase tracking-wider mb-1">
                        Retention Policy Mode
                      </label>
                      <select
                        value={newProjectForm.retentionMode}
                        onChange={(e) => setNewProjectForm((prev) => ({ ...prev, retentionMode: e.target.value }))}
                        className="w-full rounded-xl border border-[#1f1f23] bg-[#09090b] px-3 py-2 text-white outline-none focus:border-[#10b981]"
                      >
                        <option value="preset_days">Rolling Retention (Days)</option>
                        <option value="specific_datetime">Specific Expiration Date</option>
                        <option value="interval_schedule">Custom Cron Interval</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-zinc-400 uppercase tracking-wider mb-1">
                        Retention Period (Days)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={newProjectForm.retentionDays}
                        onChange={(e) => setNewProjectForm((prev) => ({ ...prev, retentionDays: e.target.value }))}
                        className="w-full rounded-xl border border-[#1f1f23] bg-[#09090b] px-3 py-2 font-mono text-white outline-none focus:border-[#10b981]"
                      />
                    </div>
                  </div>

                  {/* Daily Purge Schedule */}
                  <div>
                    <label className="block font-bold text-zinc-400 uppercase tracking-wider mb-1">
                      Daily Automated Purge Execution Time (HH : MM : SS)
                    </label>
                    <div className="flex items-center gap-2 font-mono">
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={newProjectForm.deleteHour}
                        onChange={(e) => setNewProjectForm((prev) => ({ ...prev, deleteHour: e.target.value }))}
                        className="w-16 rounded-xl border border-[#1f1f23] bg-[#09090b] p-2 text-center text-white outline-none focus:border-[#10b981]"
                      />
                      <span>:</span>
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={newProjectForm.deleteMinute}
                        onChange={(e) => setNewProjectForm((prev) => ({ ...prev, deleteMinute: e.target.value }))}
                        className="w-16 rounded-xl border border-[#1f1f23] bg-[#09090b] p-2 text-center text-white outline-none focus:border-[#10b981]"
                      />
                      <span>:</span>
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={newProjectForm.deleteSecond}
                        onChange={(e) => setNewProjectForm((prev) => ({ ...prev, deleteSecond: e.target.value }))}
                        className="w-16 rounded-xl border border-[#1f1f23] bg-[#09090b] p-2 text-center text-white outline-none focus:border-[#10b981]"
                      />
                      <span className="text-[11px] text-zinc-400 font-sans ml-2">(UTC)</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#1f1f23] flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="rounded-xl border border-[#1f1f23] bg-[#1a1a1d] px-4 py-2.5 font-semibold text-zinc-300 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="rounded-xl bg-[#10b981] hover:bg-[#059669] px-5 py-2.5 font-bold text-black shadow-lg transition active:scale-95 disabled:opacity-50"
                  >
                    {creating ? 'Provisioning...' : 'Provision Project Workspace'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </ProtectedLayout>
  );
}
