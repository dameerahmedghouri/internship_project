import React, { useState, useEffect } from 'react';
import { 
  Clock, 
  Trash2, 
  Save, 
  RefreshCw, 
  Zap, 
  CheckCircle2, 
  AlertTriangle, 
  Database, 
  Calendar, 
  Sliders, 
  Layers, 
  ShieldAlert,
  Info
} from 'lucide-react';
import apiClient from '@/api/client';

export default function RetentionManager({ projectId, onUpdateSuccess }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pruning, setPruning] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [pruneResult, setPruneResult] = useState(null);

  // Form State
  const [mode, setMode] = useState('rolling_time'); // 'rolling_time' | 'specific_date' | 'max_count'
  const [unit, setUnit] = useState('days'); // 'minutes' | 'hours' | 'days'
  const [value, setValue] = useState(7);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'success_only'
  const [maxCount, setMaxCount] = useState(10000);
  const [deleteDate, setDeleteDate] = useState('');
  const [deleteTime, setDeleteTime] = useState('02:00');
  const [pruneNowOnSave, setPruneNowOnSave] = useState(true);

  // Load live retention stats
  const fetchRetentionStats = async (silent = false) => {
    if (!projectId) return;
    if (!silent) setLoading(true);
    try {
      const { data } = await apiClient.get(`/v1/projects/${projectId}/retention`);
      setStats(data);
      if (data) {
        setMode(data.retention_mode || 'rolling_time');
        setUnit(data.retention_unit || 'days');
        setValue(data.retention_value || data.retention_days || 7);
        setFilterType(data.retention_filter || 'all');
        setMaxCount(data.retention_max_count || 10000);
        setDeleteDate(data.delete_date || '');
        setDeleteTime(data.delete_time || '02:00');
      }
    } catch (err) {
      console.error('Failed to fetch retention stats:', err);
      setFeedback({ type: 'error', message: 'Failed to load retention settings from database.' });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchRetentionStats();
  }, [projectId]);

  // Handle Save Policy
  const handleSavePolicy = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    setFeedback({ type: '', message: '' });
    try {
      const payload = {
        retention_mode: mode,
        retention_unit: unit,
        retention_value: Number(value),
        retention_days: unit === 'days' ? Number(value) : (unit === 'hours' ? Math.max(1, Math.ceil(Number(value) / 24)) : 1),
        retention_filter: filterType,
        retention_max_count: mode === 'max_count' ? Number(maxCount) : null,
        delete_date: mode === 'specific_date' ? deleteDate : null,
        delete_time: mode === 'specific_date' ? deleteTime : '02:00',
        prune_now: pruneNowOnSave,
      };

      const { data } = await apiClient.post(`/v1/projects/${projectId}/retention`, payload);
      setFeedback({ 
        type: 'success', 
        message: '✓ Retention schedule and policy saved successfully.' 
      });
      if (data.prune_result) {
        setPruneResult(data.prune_result);
      }
      await fetchRetentionStats(true);
      if (onUpdateSuccess) onUpdateSuccess(data);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to save retention policy.' });
    } finally {
      setSaving(false);
    }
  };

  // Handle Manual Immediate Prune
  const handleExecutePrune = async () => {
    if (!window.confirm('Execute retention pruning now? This will permanently delete all matching expired logs from the database.')) {
      return;
    }
    setPruning(true);
    setFeedback({ type: '', message: '' });
    try {
      const payload = {
        retention_mode: mode,
        retention_unit: unit,
        retention_value: Number(value),
        retention_filter: filterType,
        retention_max_count: mode === 'max_count' ? Number(maxCount) : null,
        delete_date: mode === 'specific_date' ? deleteDate : null,
        delete_time: mode === 'specific_date' ? deleteTime : '02:00',
      };

      const { data } = await apiClient.post(`/v1/projects/${projectId}/retention/prune`, payload);
      setPruneResult(data);
      setFeedback({
        type: 'success',
        message: `✓ Pruning complete: Deleted ${data.deleted_logs} expired logs and ${data.deleted_events} events.`,
      });
      await fetchRetentionStats(true);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to execute pruning.' });
    } finally {
      setPruning(false);
    }
  };

  // Handle Full Purge (Wipe All Historical Logs)
  const handleFullPurge = async () => {
    if (!window.confirm('DANGER: This will permanently wipe ALL historical delivery logs and events for this project from the database. Continue?')) {
      return;
    }
    setPruning(true);
    try {
      const { data } = await apiClient.post(`/v1/projects/${projectId}/purge`);
      setFeedback({
        type: 'success',
        message: `✓ Clean Slate: Wiped ${data.deleted_logs} historical logs and ${data.deleted_events} events.`,
      });
      await fetchRetentionStats(true);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to purge project logs.' });
    } finally {
      setPruning(false);
    }
  };

  // Format relative timestamp helper
  const formatRelativeTime = (isoString) => {
    if (!isoString) return 'Never';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'Never';
    const diffMin = Math.round((Date.now() - d.getTime()) / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.round(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.round(diffHours / 24);
    return `${diffDays}d ago (${d.toLocaleDateString()})`;
  };

  if (loading) {
    return (
      <div className="flex h-48 items-center justify-center text-xs font-mono text-zinc-400">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
        Reading live database retention telemetry...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      {/* ── HEADER ── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2 font-mono">
            <Clock className="h-5 w-5 text-emerald-400" />
            Log Retention & Database Pruning Engine
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Configure rolling time windows, custom calendar purge schedules, and live database storage reclamation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 text-[11px] font-mono font-medium border border-emerald-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping" />
            Auto-Pruning Engine Active (15m Interval)
          </span>
          <button
            type="button"
            onClick={() => fetchRetentionStats(false)}
            className="p-1.5 rounded-lg border border-zinc-800 bg-[#161619] hover:bg-zinc-800 text-zinc-400 hover:text-white transition"
            title="Refresh database statistics"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* ── FEEDBACK TOAST ── */}
      {feedback.message && (
        <div className={`p-3 rounded-xl border text-xs font-mono flex items-center justify-between ${
          feedback.type === 'success' 
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' 
            : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
        }`}>
          <span>{feedback.message}</span>
          <button 
            type="button" 
            onClick={() => setFeedback({ type: '', message: '' })}
            className="text-zinc-500 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* ── REAL-TIME DATABASE STORAGE TELEMETRY HUD ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
        
        {/* Total Stored Logs in DB */}
        <div className="p-3.5 rounded-xl bg-[#121215] border border-[#222226] flex flex-col">
          <span className="text-[10px] text-zinc-500 uppercase tracking-tight flex items-center gap-1.5">
            <Database size={11} className="text-indigo-400" />
            Total Logs in DB
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-lg font-black text-white">{stats?.total_logs?.toLocaleString() || 0}</span>
            <span className="text-[10px] text-zinc-500">records</span>
          </div>
          <div className="flex items-center gap-2 mt-1.5 text-[10px]">
            <span className="text-emerald-400 font-semibold">{stats?.success_logs || 0} 2xx</span>
            <span className="text-zinc-600">•</span>
            <span className="text-rose-400 font-semibold">{stats?.failed_logs || 0} errors</span>
          </div>
        </div>

        {/* Oldest Log Age */}
        <div className="p-3.5 rounded-xl bg-[#121215] border border-[#222226] flex flex-col">
          <span className="text-[10px] text-zinc-500 uppercase tracking-tight flex items-center gap-1.5">
            <Clock size={11} className="text-amber-400" />
            Oldest Record
          </span>
          <div className="mt-1">
            <span className="text-xs font-bold text-zinc-200">
              {formatRelativeTime(stats?.oldest_log_at)}
            </span>
          </div>
          <span className="text-[10px] text-zinc-500 mt-1 truncate">
            {stats?.oldest_log_at ? new Date(stats.oldest_log_at).toLocaleString() : 'No historical logs'}
          </span>
        </div>

        {/* Last Pruned Execution */}
        <div className="p-3.5 rounded-xl bg-[#121215] border border-[#222226] flex flex-col">
          <span className="text-[10px] text-zinc-500 uppercase tracking-tight flex items-center gap-1.5">
            <Trash2 size={11} className="text-emerald-400" />
            Last Pruned
          </span>
          <div className="mt-1">
            <span className="text-xs font-bold text-zinc-200">
              {formatRelativeTime(stats?.last_pruned_at)}
            </span>
          </div>
          <span className="text-[10px] text-emerald-400 font-semibold mt-1">
            {stats?.last_pruned_count > 0 ? `Deleted ${stats.last_pruned_count} logs` : 'None pruned yet'}
          </span>
        </div>

        {/* Storage Footprint */}
        <div className="p-3.5 rounded-xl bg-[#121215] border border-[#222226] flex flex-col">
          <span className="text-[10px] text-zinc-500 uppercase tracking-tight flex items-center gap-1.5">
            <Layers size={11} className="text-cyan-400" />
            Storage Footprint
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-lg font-black text-cyan-300">
              {stats?.estimated_storage_kb ? (stats.estimated_storage_kb > 1024 ? `${(stats.estimated_storage_kb / 1024).toFixed(2)} MB` : `${stats.estimated_storage_kb} KB`) : '0 KB'}
            </span>
          </div>
          <span className="text-[10px] text-zinc-500 mt-1">
            {stats?.total_events || 0} event payloads
          </span>
        </div>

      </div>

      {/* ── PRUNING RESULT BANNER (AFTER MANUAL EXECUTION) ── */}
      {pruneResult && (
        <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs font-mono space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-300 flex items-center gap-2">
              <CheckCircle2 size={14} className="text-emerald-400" />
              Pruning Execution Succeeded
            </span>
            <span className="text-[10px] text-zinc-400">
              Cutoff applied: {pruneResult.cutoff_applied ? new Date(pruneResult.cutoff_applied).toLocaleString() : 'N/A'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-emerald-500/20 text-[11px]">
            <div>
              <span className="text-zinc-400">Deleted Logs: </span>
              <span className="font-bold text-rose-400">{pruneResult.deleted_logs}</span>
            </div>
            <div>
              <span className="text-zinc-400">Deleted Events: </span>
              <span className="font-bold text-amber-400">{pruneResult.deleted_events}</span>
            </div>
            <div>
              <span className="text-zinc-400">Active Remaining: </span>
              <span className="font-bold text-emerald-400">{pruneResult.remaining_logs}</span>
            </div>
          </div>
        </div>
      )}

      {/* ── RETENTION STRATEGY SELECTOR ── */}
      <div className="space-y-3">
        <label className="block text-xs font-bold font-mono text-zinc-300 uppercase tracking-wider">
          Select Retention Strategy Mode
        </label>
        
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          
          {/* Option 1: Rolling Time Window */}
          <div 
            onClick={() => setMode('rolling_time')}
            className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
              mode === 'rolling_time'
                ? 'border-emerald-500/60 bg-emerald-500/10 shadow-lg'
                : 'border-[#222226] bg-[#121215] hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold font-mono text-white flex items-center gap-2">
                <Clock size={13} className={mode === 'rolling_time' ? 'text-emerald-400' : 'text-zinc-400'} />
                Rolling Time Window
              </span>
              <input 
                type="radio" 
                checked={mode === 'rolling_time'} 
                onChange={() => setMode('rolling_time')}
                className="accent-emerald-500" 
              />
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Continuously retain logs within a rolling window (Minutes, Hours, or Days) and discard older entries.
            </p>
          </div>

          {/* Option 2: Specific Date & Time */}
          <div 
            onClick={() => setMode('specific_date')}
            className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
              mode === 'specific_date'
                ? 'border-emerald-500/60 bg-emerald-500/10 shadow-lg'
                : 'border-[#222226] bg-[#121215] hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold font-mono text-white flex items-center gap-2">
                <Calendar size={13} className={mode === 'specific_date' ? 'text-emerald-400' : 'text-zinc-400'} />
                Specific Date & Time
              </span>
              <input 
                type="radio" 
                checked={mode === 'specific_date'} 
                onChange={() => setMode('specific_date')}
                className="accent-emerald-500" 
              />
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Target a calendar date & time of day. Any log recorded prior to this timestamp will be purged.
            </p>
          </div>

          {/* Option 3: Max Log Volume Cap */}
          <div 
            onClick={() => setMode('max_count')}
            className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
              mode === 'max_count'
                ? 'border-emerald-500/60 bg-emerald-500/10 shadow-lg'
                : 'border-[#222226] bg-[#121215] hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold font-mono text-white flex items-center gap-2">
                <Sliders size={13} className={mode === 'max_count' ? 'text-emerald-400' : 'text-zinc-400'} />
                Max Log Volume Cap
              </span>
              <input 
                type="radio" 
                checked={mode === 'max_count'} 
                onChange={() => setMode('max_count')}
                className="accent-emerald-500" 
              />
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Keep at most N latest logs (e.g. 10,000). Any historical overflow is automatically pruned.
            </p>
          </div>

        </div>
      </div>

      {/* ── DETAILED CONFIGURATION PANEL ── */}
      <div className="p-5 rounded-2xl border border-[#222226] bg-[#121215] space-y-5 text-xs font-mono">
        
        {/* MODE 1 CONTROLS: ROLLING TIME */}
        {mode === 'rolling_time' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="font-bold text-zinc-300 uppercase tracking-wider text-[11px]">
                Retention Window Value & Time Unit
              </label>
              
              {/* Quick Presets */}
              <div className="flex items-center gap-1.5 text-[10px]">
                <span className="text-zinc-500">Presets:</span>
                {[
                  { label: '30m', val: 30, u: 'minutes' },
                  { label: '1h', val: 1, u: 'hours' },
                  { label: '6h', val: 6, u: 'hours' },
                  { label: '24h', val: 24, u: 'hours' },
                  { label: '7d', val: 7, u: 'days' },
                  { label: '30d', val: 30, u: 'days' },
                  { label: '90d', val: 90, u: 'days' },
                ].map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => { setValue(p.val); setUnit(p.u); }}
                    className={`px-2 py-0.5 rounded transition ${
                      value === p.val && unit === p.u
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                        : 'bg-zinc-800/80 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] text-zinc-500 block mb-1">Time Amount:</span>
                <input
                  type="number"
                  min={1}
                  max={unit === 'minutes' ? 1440 : (unit === 'hours' ? 720 : 365)}
                  value={value}
                  onChange={(e) => setValue(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded-xl border border-[#27272a] bg-[#09090b] px-4 py-2.5 text-white outline-none focus:border-emerald-500 font-mono text-sm"
                />
              </div>

              <div>
                <span className="text-[10px] text-zinc-500 block mb-1">Unit of Measurement:</span>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full rounded-xl border border-[#27272a] bg-[#09090b] px-4 py-2.5 text-white outline-none focus:border-emerald-500 font-mono text-sm"
                >
                  <option value="minutes">Minutes (Testing & Short-Lived)</option>
                  <option value="hours">Hours (High-Throughput Streaming)</option>
                  <option value="days">Days (Standard Production)</option>
                </select>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#09090b] border border-[#1f1f23] text-[11px] text-zinc-400 flex items-center gap-2">
              <Info size={14} className="text-emerald-400 shrink-0" />
              <span>
                Policy: Webhook logs older than <strong className="text-white">{value} {unit}</strong> will be permanently pruned during automatic background cycles and manual executions.
              </span>
            </div>
          </div>
        )}

        {/* MODE 2 CONTROLS: SPECIFIC CALENDAR DATE & TIME */}
        {mode === 'specific_date' && (
          <div className="space-y-4">
            <label className="block font-bold text-zinc-300 uppercase tracking-wider text-[11px]">
              Target Purge Calendar Date & Execution Time (UTC)
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] text-zinc-500 block mb-1">Purge Logs Before Date:</span>
                <input
                  type="date"
                  value={deleteDate}
                  onChange={(e) => setDeleteDate(e.target.value)}
                  className="w-full rounded-xl border border-[#27272a] bg-[#09090b] px-4 py-2.5 text-white outline-none focus:border-emerald-500 font-mono text-sm"
                />
              </div>

              <div>
                <span className="text-[10px] text-zinc-500 block mb-1">Time of Day (HH:MM UTC):</span>
                <input
                  type="time"
                  value={deleteTime}
                  onChange={(e) => setDeleteTime(e.target.value)}
                  className="w-full rounded-xl border border-[#27272a] bg-[#09090b] px-4 py-2.5 text-white outline-none focus:border-emerald-500 font-mono text-sm"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#09090b] border border-[#1f1f23] text-[11px] text-zinc-400 flex items-center gap-2">
              <Calendar size={14} className="text-cyan-400 shrink-0" />
              <span>
                All historical logs and ingress events recorded prior to <strong className="text-white">{deleteDate || 'selected date'} at {deleteTime} UTC</strong> will be permanently wiped.
              </span>
            </div>
          </div>
        )}

        {/* MODE 3 CONTROLS: MAXIMUM LOG VOLUME CAP */}
        {mode === 'max_count' && (
          <div className="space-y-4">
            <label className="block font-bold text-zinc-300 uppercase tracking-wider text-[11px]">
              Maximum Log Records Threshold Cap
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <span className="text-[10px] text-zinc-500 block mb-1">Maximum Stored Records:</span>
                <input
                  type="number"
                  step={1000}
                  min={100}
                  max={500000}
                  value={maxCount}
                  onChange={(e) => setMaxCount(Math.max(100, Number(e.target.value)))}
                  className="w-full rounded-xl border border-[#27272a] bg-[#09090b] px-4 py-2.5 text-white outline-none focus:border-emerald-500 font-mono text-sm"
                />
              </div>

              <div className="flex items-center gap-1.5 pt-4">
                {[1000, 5000, 10000, 25000, 50000].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setMaxCount(c)}
                    className={`px-2 py-1 rounded text-[10px] transition ${
                      maxCount === c
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                        : 'bg-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {c.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#09090b] border border-[#1f1f23] text-[11px] text-zinc-400 flex items-center gap-2">
              <Sliders size={14} className="text-indigo-400 shrink-0" />
              <span>
                The database will retain the newest <strong className="text-white">{maxCount.toLocaleString()}</strong> records. Any excess older logs will be purged automatically.
              </span>
            </div>
          </div>
        )}

        {/* ── RETENTION FILTER TYPE (SELECTIVE DELETION) ── */}
        <div className="pt-3 border-t border-[#1f1f23] space-y-2">
          <label className="block font-bold text-zinc-300 uppercase tracking-wider text-[11px]">
            Target Logs Retention Filter
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div 
              onClick={() => setFilterType('all')}
              className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between transition ${
                filterType === 'all'
                  ? 'border-zinc-500 bg-[#161619]'
                  : 'border-[#1f1f23] bg-[#09090b] opacity-70 hover:opacity-100'
              }`}
            >
              <div>
                <span className="text-white font-bold block text-[11px]">Purge All Expired Logs</span>
                <span className="text-zinc-400 text-[10px]">Deletes both 2xx successful and 4xx/5xx error deliveries</span>
              </div>
              <input type="radio" checked={filterType === 'all'} onChange={() => setFilterType('all')} className="accent-emerald-500" />
            </div>

            <div 
              onClick={() => setFilterType('success_only')}
              className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between transition ${
                filterType === 'success_only'
                  ? 'border-emerald-500/50 bg-[#121915]'
                  : 'border-[#1f1f23] bg-[#09090b] opacity-70 hover:opacity-100'
              }`}
            >
              <div>
                <span className="text-emerald-300 font-bold block text-[11px]">Purge Only Success (2xx) Logs</span>
                <span className="text-zinc-400 text-[10px]">Keeps 4xx/5xx failure logs longer for debugging & audit</span>
              </div>
              <input type="radio" checked={filterType === 'success_only'} onChange={() => setFilterType('success_only')} className="accent-emerald-500" />
            </div>
          </div>
        </div>

        {/* Option to Prune Immediately Upon Save */}
        <div className="pt-2 flex items-center gap-2">
          <input
            type="checkbox"
            id="pruneNowCheckbox"
            checked={pruneNowOnSave}
            onChange={(e) => setPruneNowOnSave(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-emerald-500 focus:ring-0 accent-emerald-500 cursor-pointer"
          />
          <label htmlFor="pruneNowCheckbox" className="text-[11px] text-zinc-300 cursor-pointer select-none">
            Execute pruning immediately upon saving this retention schedule
          </label>
        </div>

      </div>

      {/* ── ACTION BUTTONS ── */}
      <div className="flex items-center justify-between flex-wrap gap-3 pt-2">
        
        {/* Manual Purge Now Button */}
        <button
          type="button"
          onClick={handleExecutePrune}
          disabled={pruning}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-4 py-2.5 text-xs font-mono font-bold text-rose-300 shadow-sm transition active:scale-95 disabled:opacity-50"
        >
          {pruning ? <RefreshCw size={13} className="animate-spin" /> : <Zap size={13} className="text-rose-400" />}
          <span>{pruning ? 'Executing Prune...' : '⚡ Purge Expired Logs Now'}</span>
        </button>

        {/* Save Retention Policy Button */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSavePolicy}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-xs font-mono font-bold text-white shadow-lg shadow-emerald-900/20 transition active:scale-95 disabled:opacity-50"
          >
            {saving ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
            <span>{saving ? 'Saving...' : 'Save Retention Schedule'}</span>
          </button>
        </div>

      </div>

      {/* ── CLEAN SLATE / DANGER ZONE BOX ── */}
      <div className="p-4 rounded-xl border border-amber-500/20 bg-amber-500/5 flex items-center justify-between flex-wrap gap-3 font-mono text-xs">
        <div>
          <span className="font-bold text-amber-400 flex items-center gap-1.5">
            <ShieldAlert size={14} />
            Clean Slate Wipe (Total Reset)
          </span>
          <span className="text-zinc-400 text-[11px] block mt-0.5">
            Need to clear all existing {stats?.total_logs?.toLocaleString() || 0} historical logs and events immediately regardless of age?
          </span>
        </div>
        <button
          type="button"
          onClick={handleFullPurge}
          disabled={pruning}
          className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[11px] font-bold transition active:scale-95 disabled:opacity-50"
        >
          Wipe All Historical Logs
        </button>
      </div>

    </div>
  );
}
