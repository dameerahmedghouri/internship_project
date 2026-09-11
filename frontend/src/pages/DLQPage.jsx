import React, { useState, useEffect, useMemo } from 'react';
import { 
  AlertTriangle, 
  RefreshCw, 
  Play, 
  Trash2, 
  CheckSquare, 
  Square, 
  Copy, 
  Code2, 
  Search,
  CheckCircle2,
  Clock,
  X,
  ChevronRight,
  FileText,
  Download
} from 'lucide-react';
import ProtectedLayout from '../components/ProtectedLayout';
import apiClient from '@/api/client';
import { WS_ENDPOINTS, withToken } from '@/utils/constants';
import { useAuth } from '../context/AuthContext';

export default function DLQPage({ projectId, embedded = false }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Drawer state: ONLY open when a DLQ item is explicitly clicked by user!
  const [selectedItem, setSelectedItem] = useState(null);
  
  const [selectedIds, setSelectedIds] = useState([]);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [inspectorTab, setInspectorTab] = useState('details');

  const fetchDLQ = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const endpoint = projectId
        ? `/v1/dlq?project_id=${projectId}&limit=100`
        : '/v1/dlq?limit=100';
      const { data } = await apiClient.get(endpoint);
      const list = Array.isArray(data) ? data : [];
      setItems(list);
    } catch (err) {
      console.warn('Failed to fetch DLQ items:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchDLQ(false);

    let socket = null;
    let reconnectTimer = null;
    let retryCount = 0;

    const connectWs = () => {
      const token = user?.access_token || (localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user'))?.access_token : null);
      if (!token) return;

      const wsUrl = withToken(WS_ENDPOINTS.DLQ(), token);
      try {
        socket = new WebSocket(wsUrl);
        socket.onopen = () => { retryCount = 0; };
        socket.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (payload?.type === 'DLQ_UPDATE' || payload?.type === 'DLQ_CHANGE') {
              let nextItems = Array.isArray(payload.items) ? payload.items : [];
              if (projectId) {
                nextItems = nextItems.filter((item) => {
                  const id = item.project_id || item.projectId;
                  return id && Number(id) === Number(projectId);
                });
              }
              setItems(nextItems);
              setSelectedIds((prev) => prev.filter((id) => nextItems.some((item) => (item.id || item.event_id) === id)));
            }
          } catch (err) {
            console.warn('DLQ WS parse error:', err);
          }
        };
        socket.onclose = () => {
          const delay = Math.min(1000 * Math.pow(2, retryCount), 15000);
          retryCount += 1;
          reconnectTimer = setTimeout(connectWs, delay);
        };
        socket.onerror = () => {
          try { socket.close(); } catch {}
        };
      } catch (err) {
        console.warn('DLQ WS error:', err);
      }
    };

    connectWs();

    // FIX: Removed 15-second polling interval — the WebSocket pushes live updates.
    // Polling was redundant, wasteful, and caused ghost re-appearances after replay.

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [projectId, user]);

  const activeItems = items;

  const filteredItems = useMemo(() => {
    return activeItems.filter((item) => {
      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      const eventType = (item.event_type || item.delivery_packet?.event_type || '').toLowerCase();
      const reason = (item.failure_reason || item.error || '').toLowerCase();
      const target = (item.target_url || item.delivery_packet?.target_url || '').toLowerCase();
      return eventType.includes(q) || reason.includes(q) || target.includes(q);
    });
  }, [activeItems, searchQuery]);

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredItems.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredItems.map((i) => i.event_id || i.id));
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleReplay = async (eventIds) => {
    if (!eventIds || eventIds.length === 0) return;
    setActionLoading(true);
    setMessage(null);
    // FIX: Optimistic removal — remove from UI immediately before API resolves.
    // This prevents the "ghost re-appearance" where fetchDLQ would pull back in-flight items.
    // The WebSocket will push a fresh DLQ_UPDATE snapshot once the backend confirms removal.
    setItems((prev) => prev.filter((item) => !eventIds.includes(item.id || item.event_id)));
    setSelectedIds([]);
    if (selectedItem && eventIds.includes(selectedItem.id || selectedItem.event_id)) {
      setSelectedItem(null);
    }
    try {
      const endpoint = projectId ? `/v1/projects/${projectId}/dlq/replay` : '/v1/dlq/replay';
      const res = await apiClient.post(endpoint, { log_ids: eventIds, ids: eventIds });
      const replayedCount = res?.data?.replayed_count ?? eventIds.length;
      const remainingCount = res?.data?.remaining_count ?? 0;
      const isPartial = res?.data?.is_partial_batch ?? false;
      if (replayedCount > 0) {
        if (isPartial && remainingCount > 0) {
          setMessage({
            type: 'success',
            text: `Batch of ${replayedCount} events safely requeued with rate limiting (${remainingCount} remaining in DLQ). Click Replay again to continue.`
          });
        } else {
          setMessage({ type: 'success', text: `Successfully requeued ${replayedCount} failed event(s) to main delivery queue.` });
        }
      } else {
        setMessage({ type: 'error', text: 'No matching DLQ events could be replayed.' });
        fetchDLQ(false);
      }
    } catch (err) {
      // On error, restore items by refetching
      setMessage({ type: 'error', text: err.response?.data?.detail || 'Replay operation failed.' });
      fetchDLQ(false);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDiscard = async (eventIds) => {
    if (!eventIds || eventIds.length === 0) return;
    if (!window.confirm(`Discard ${eventIds.length} selected DLQ item(s)?`)) return;
    setActionLoading(true);
    setMessage(null);
    // FIX: Optimistic removal before API resolves
    setItems((prev) => prev.filter((item) => !eventIds.includes(item.id || item.event_id)));
    setSelectedIds([]);
    setSelectedItem(null);
    try {
      const endpoint = '/v1/dlq/discard';
      await apiClient.post(endpoint, { log_ids: eventIds, ids: eventIds });
      setMessage({ type: 'success', text: `Discarded ${eventIds.length} DLQ item(s).` });
      // FIX: Removed redundant fetchDLQ — WS syncs the list
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.detail || 'Discard operation failed.' });
      fetchDLQ(false);
    } finally {
      setActionLoading(false);
    }
  };

  const copyPayload = (payload) => {
    if (!payload) return;
    navigator.clipboard.writeText(
      typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2)
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportDLQ = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(filteredItems, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `dlq_events_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const currentSelection = selectedItem || {};

  const content = (
    <div style={{ display:'flex', flexDirection:'column', height:'100%', width:'100%', fontFamily:"'Inter',sans-serif", color:'#E4E4E7', userSelect:'none', paddingBottom:'32px' }}>

      {/* Top Header & Replay Controls Bar */}
      <div style={{ display:'flex', flexDirection:'column', gap:'10px', borderBottom:'1px solid #1f1f23', paddingBottom:'12px', marginBottom:'16px' }}>
        {!embedded && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
            <h1 style={{ fontSize:'18px', fontWeight:800, color:'#FFFFFF', margin:0, letterSpacing:'-0.01em', display:'flex', alignItems:'center', gap:'8px' }}>
              <AlertTriangle size={16} style={{ color:'#F43F5E' }} />
              Dead Letter Queue (DLQ)
            </h1>
            <div className="flex items-center gap-2">
              <span style={{ fontSize:'11px', fontWeight:700, padding:'3px 12px', borderRadius:'999px', background:'rgba(244,63,94,0.10)', color:'#F43F5E', border:'1px solid rgba(244,63,94,0.22)' }}>
                {filteredItems.length} Failed Events Pending Replay
              </span>
              <span className="hidden md:inline text-[11px] text-zinc-400 font-mono bg-[#09090b] px-2.5 py-1 rounded-lg border border-[#1f1f23]">
                Replays resume as Attempt 6+ with [DLQ RETRY]
              </span>
            </div>
          </div>
        )}

        {/* Feedback toast */}
        {message && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 14px', borderRadius:'10px', fontSize:'12px', fontWeight:600, background: message.type==='error' ? 'rgba(244,63,94,0.10)' : 'rgba(16,185,129,0.12)', color: message.type==='error' ? '#F43F5E' : '#10B981', border:`1px solid ${message.type==='error' ? 'rgba(244,63,94,0.22)' : 'rgba(16,185,129,0.25)'}` }}>
            <span>{message.text}</span>
            <button type="button" onClick={() => setMessage(null)} style={{ background:'transparent', border:'none', cursor:'pointer', color:'inherit', display:'flex' }}>
              <X size={14} />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Search */}
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by event type, reason, or URL..."
              className="w-full rounded-xl border border-[#1f1f23] bg-[#09090b] pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-[#10b981] focus:outline-none transition shadow-inner"
            />
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#1f1f23] bg-[#121214] hover:bg-[#18181b] px-3 py-1.5 font-medium text-zinc-300 transition shadow-sm"
            >
              {selectedIds.length === filteredItems.length && filteredItems.length > 0 ? (
                <CheckSquare className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Square className="h-3.5 w-3.5 text-zinc-400" />
              )}
              <span>Select All</span>
            </button>

            <button
              type="button"
              disabled={selectedIds.length === 0 || actionLoading}
              onClick={() => handleReplay(selectedIds)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#10b981] hover:bg-[#059669] text-zinc-950 px-3.5 py-1.5 font-bold shadow-md transition disabled:opacity-50 active:scale-95"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Replay Selected ({selectedIds.length})</span>
            </button>

            <button
              type="button"
              disabled={selectedIds.length === 0 || actionLoading}
              onClick={() => handleDiscard(selectedIds)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#1f1f23] bg-[#121214] hover:bg-[#18181b] px-3 py-1.5 font-medium text-zinc-300 transition disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-400" />
              <span>Discard Selected</span>
            </button>

            <button
              type="button"
              onClick={() => fetchDLQ(false)}
              className="p-2 rounded-xl border border-[#1f1f23] bg-[#121214] hover:bg-[#18181b] text-zinc-400 hover:text-white transition shadow-sm"
              title="Refresh DLQ"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleExportDLQ}
              className="p-2 rounded-xl border border-[#1f1f23] bg-[#121214] hover:bg-[#18181b] text-zinc-400 hover:text-white transition shadow-sm"
              title="Export DLQ JSON"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* DYNAMIC LAYOUT: Full Width (12 cols) by default; Split (7 + 5 cols) ONLY when a DLQ item is clicked! */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start flex-1">
        
        {/* Left DLQ Items Table */}
        <div className={`${selectedItem ? 'lg:col-span-7' : 'lg:col-span-12'} flex flex-col border border-[#1f1f23] rounded-2xl overflow-hidden bg-[#121214] shadow-lg transition-all duration-200`}>
          <div className="divide-y divide-[#1f1f23] text-xs font-mono max-h-[580px] overflow-y-auto">
            {filteredItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-400">
                No dead-letter queue records found. All webhooks delivering cleanly!
              </div>
            ) : (
              filteredItems.map((item, idx) => {
                const eventId = item.event_id || item.id || `evt_${idx}`;
                const eventType = item.event_type || item.delivery_packet?.event_type || 'webhook.failed';
                const reason = item.error_message || item.failure_reason || item.error || item.reason || 'Delivery Failed';
                const target = item.target_url || item.delivery_packet?.target_url || '/v1/gateway';
                const attempts = item.attempt_number || item.attempts_count || item.retry_count || '?';
                const isSelected = selectedItem?.id === item.id || selectedItem?.event_id === eventId;
                const isChecked = selectedIds.includes(eventId);

                return (
                  <div
                    key={eventId}
                    onClick={() => setSelectedItem(item)}
                    className={`flex items-center justify-between px-4 py-3 cursor-pointer transition select-none ${
                      isSelected
                        ? 'bg-[#1a1a1d] text-white font-semibold border-l-4 border-emerald-400 shadow-sm'
                        : 'hover:bg-[#18181b] text-zinc-300'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 truncate">
                      {/* Checkbox */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(eventId);
                        }}
                        className="text-zinc-500 hover:text-emerald-400 transition"
                      >
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Square className="h-4 w-4 text-zinc-500" />
                        )}
                      </button>

                      {/* Status Badge */}
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-400 border border-rose-500/20 shrink-0">
                        500 ERROR
                      </span>

                      {/* Event Type */}
                      <span className="text-[11px] font-bold text-white shrink-0 w-32 truncate">
                        {eventType}
                      </span>

                      {/* Target & Error Reason */}
                      <div className="flex flex-col truncate">
                        <span className="text-[11px] text-zinc-200 truncate font-mono">
                          {target}
                        </span>
                        <span className="text-[10px] text-rose-400 font-sans truncate">
                          {reason}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[10px] font-semibold bg-[#09090b] text-zinc-400 px-2 py-0.5 rounded-full border border-[#1f1f23] font-sans">
                        {attempts} retries
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleReplay([eventId]);
                        }}
                        className="p-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition"
                        title="Replay Event Now"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDiscard([eventId]);
                        }}
                        className="p-1.5 rounded-lg border border-[#1f1f23] bg-[#09090b] text-zinc-400 hover:text-white transition"
                        title="Discard Event"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>

                      <ChevronRight className={`h-4 w-4 text-zinc-500 transition-transform ${isSelected ? 'rotate-90 text-emerald-400' : ''}`} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Details Inspector Drawer */}
        {selectedItem && (
          <div className="lg:col-span-5 border border-[#1f1f23] rounded-2xl p-5 bg-[#121214] shadow-lg font-sans flex flex-col gap-4 sticky top-4 text-zinc-200">
            
            {/* Drawer Top Header with Close 'X' Button */}
            <div className="flex items-center justify-between border-b border-[#1f1f23] pb-3">
              <div className="flex items-center gap-4 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setInspectorTab('details')}
                  className={`pb-1 transition border-b-2 ${
                    inspectorTab === 'details'
                      ? 'border-emerald-400 text-white font-bold'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('raw')}
                  className={`pb-1 transition border-b-2 ${
                    inspectorTab === 'raw'
                      ? 'border-emerald-400 text-white font-bold'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Raw JSON
                </button>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => copyPayload(inspectorTab === 'raw' ? currentSelection : (currentSelection.payload || currentSelection))}
                  className="flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-emerald-400 transition"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copied ? 'Copied!' : 'Copy'}</span>
                </button>

                {/* Close Drawer Button 'X' */}
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="p-1 rounded-md text-zinc-400 hover:bg-[#1a1a1d] hover:text-white transition"
                  title="Close Inspector"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Inspector Content */}
            {inspectorTab === 'details' ? (
              <div className="space-y-4 text-xs font-sans">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400 font-medium">Event ID</span>
                  <span className="font-mono text-zinc-200 font-bold">
                    {currentSelection.event_id || currentSelection.id || 'N/A'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-400 font-medium">Event Type</span>
                  <span className="font-mono font-bold text-emerald-400">
                    {currentSelection.event_type || currentSelection.delivery_packet?.event_type || 'webhook.failed'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-400 font-medium">Target Destination URL</span>
                  <span className="font-mono text-[11px] text-zinc-200 truncate max-w-[200px]">
                    {currentSelection.target_url || currentSelection.delivery_packet?.target_url || '/v1/gateway'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-400 font-medium">Origin Source / IP</span>
                  <span className="font-mono text-[11px] text-zinc-200">
                    {currentSelection.source_ip || currentSelection.headers?.['Source-IP'] || currentSelection.headers?.['x-forwarded-for'] || '127.0.0.1 (Ingress)'}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-zinc-400 font-medium">Retry Attempt Count</span>
                  <span className="font-mono font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                    {currentSelection.attempt_number || currentSelection.attempts_count || currentSelection.retry_count || 5} attempts
                  </span>
                </div>

                <div className="flex flex-col gap-1 pt-1">
                  <span className="text-zinc-400 font-medium">Failure Error / Stack Trace</span>
                  <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 font-mono text-[11px] leading-relaxed max-h-32 overflow-y-auto">
                    {currentSelection.error_message || currentSelection.failure_reason || currentSelection.error || currentSelection.reason || 'Delivery Failed: Target endpoint returned HTTP 500 / Connection Refused'}
                  </div>
                </div>

                {currentSelection.headers && Object.keys(currentSelection.headers).length > 0 && (
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-[#1f1f23]">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-mono">
                      ORIGINAL INGRESS HEADERS
                    </span>
                    <pre className="p-3 rounded-xl border border-[#1f1f23] bg-[#09090b] text-indigo-400 font-mono text-[11px] overflow-x-auto max-h-36 leading-relaxed shadow-inner">
                      {JSON.stringify(currentSelection.headers, null, 2)}
                    </pre>
                  </div>
                )}

                <div className="flex flex-col gap-1.5 pt-2 border-t border-[#1f1f23]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-mono">
                    ORIGINAL PAYLOAD METADATA
                  </span>
                  <pre className="p-3.5 rounded-xl border border-[#1f1f23] bg-[#09090b] text-emerald-400 font-mono text-[11px] overflow-x-auto max-h-60 leading-relaxed shadow-inner">
                    {JSON.stringify(currentSelection.payload || currentSelection.data_payload || currentSelection.delivery_packet?.data_payload || currentSelection.delivery_packet?.payload || currentSelection.raw_content || currentSelection, null, 2)}
                  </pre>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => handleReplay([currentSelection.event_id || currentSelection.id])}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#10b981] hover:bg-[#059669] text-zinc-950 font-bold py-2.5 text-xs shadow-md transition active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Replay & Re-trigger Original Pipeline Now</span>
                  </button>
                </div>
              </div>
            ) : (

              <div className="space-y-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-mono">
                  <span>FULL RAW DLQ OBJECT</span>
                  <span className="text-[10px] bg-[#09090b] px-2 py-0.5 rounded text-zinc-400 border border-[#1f1f23]">JSON</span>
                </div>
                <pre className="p-4 rounded-xl border border-[#1f1f23] bg-[#09090b] text-zinc-100 font-mono text-[11px] overflow-x-auto max-h-[480px] leading-relaxed shadow-inner">
                  {JSON.stringify(currentSelection, null, 2)}
                </pre>
              </div>
            )}

          </div>
        )}

      </div>

    </div>
  );

  if (embedded) return content;

  return (
    <ProtectedLayout>
      {content}
    </ProtectedLayout>
  );
}
