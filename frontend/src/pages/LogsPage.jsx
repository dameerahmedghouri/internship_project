import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Search, 
  RefreshCw, 
  Copy, 
  Terminal, 
  Code2, 
  Clock, 
  Calendar, 
  BarChart2, 
  Download, 
  SlidersHorizontal,
  ChevronDown,
  X,
  Database,
  Check,
  Globe,
  FileText,
  Filter,
  Layers,
  ChevronRight,
  AlertTriangle
} from 'lucide-react';
import ProtectedLayout from '../components/ProtectedLayout';
import apiClient from '@/api/client';
import { useAuth } from '../context/AuthContext';
import { useParams } from 'react-router-dom';
import { WS_ENDPOINTS, withToken } from '@/utils/constants';
import LogTrafficAreaChart from '@/components/logs/LogTrafficAreaChart';
import RetentionManager from '@/components/project/RetentionManager';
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

const TIME_OPTIONS = [
  { value: '15M', label: 'Last 15 minutes (Live)' },
  { value: '1H', label: 'Last 1 hour' },
  { value: '24H', label: 'Last 24 hours' },
  { value: '7D', label: 'Last 7 days' },
  { value: 'ALL', label: 'All time' },
];

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Status: All' },
  { value: '200', label: '200 OK (Success)' },
  { value: 'FILTERED', label: 'Filtered (Ignored)' },
  { value: '304', label: '304 Cached' },
  { value: '400', label: '400 Bad Request' },
  { value: '500', label: '500 Server Error' },
  { value: 'PENDING', label: 'Pending / Processing' },
];

const PRODUCT_OPTIONS = [
  { value: 'ALL', label: 'Product: All' },
  { value: 'orders', label: 'Orders Webhooks' },
  { value: 'auth', label: 'Auth Events' },
  { value: 'storage', label: 'Storage API' },
  { value: 'system', label: 'System Health' },
];

const METHOD_OPTIONS = [
  { value: 'ALL', label: 'Method: All' },
  { value: 'GET', label: 'GET' },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
  { value: 'DELETE', label: 'DELETE' },
];

function FilterDropdown({ value, onChange, options, minWidth = '130px' }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('touchstart', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isOpen]);

  const selectedOption = options.find((o) => o.value === value) || options[0];

  return (
    <div className="relative shrink-0" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center justify-between gap-2 rounded-lg bg-zinc-900 dark:bg-[#161618] hover:bg-zinc-800 text-zinc-200 border border-zinc-700 dark:border-[#27272a] px-3 py-1.5 font-semibold text-xs focus:outline-none transition active:scale-95 cursor-pointer shadow-sm"
        style={{ minWidth }}
      >
        <span className="truncate">{selectedOption?.label}</span>
        <ChevronDown size={13} className={`text-zinc-400 shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div 
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute left-0 top-full mt-1.5 rounded-xl border border-zinc-700/80 bg-[#161618] p-1 shadow-2xl z-50 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100 max-h-64 overflow-y-auto custom-scrollbar"
          style={{ minWidth: '150px', width: 'max-content' }}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 rounded-lg text-xs font-medium text-left transition cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-500/15 text-emerald-400 font-semibold'
                    : 'text-zinc-300 hover:bg-zinc-800/90 hover:text-white'
                }`}
              >
                <span>{opt.label}</span>
                {isSelected && <Check size={12} className="text-emerald-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function LogsPage({ projectId, embedded = false }) {
  const { user } = useAuth();
  const params = useParams();
  const effectiveProjectId = projectId || params?.projectId || user?.current_project_id || 1;
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [logPage, setLogPage] = useState(1);
  const [hasOlderLogs, setHasOlderLogs] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [showRetentionModal, setShowRetentionModal] = useState(false);
  
  // Drawer state: ONLY open when a log is explicitly clicked by user!
  const [selectedLog, setSelectedLog] = useState(null);
  const isInteractingRef = useRef(false);
  
  // Toolbar state
  const [searchQuery, setSearchQuery] = useState('');
  const [timeFilter, setTimeFilter] = useState('ALL'); // 'ALL' | '15M' | '1H' | '24H' | '7D' | 'CUSTOM'
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [showChart, setShowChart] = useState(true);
  
  // Custom Date Modal state
  const [showCustomDateModal, setShowCustomDateModal] = useState(false);
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Inspector tab state
  const [inspectorTab, setInspectorTab] = useState('details'); // 'details' | 'raw'
  const [copiedPayload, setCopiedPayload] = useState(false);

  const normalizeLog = (log) => {
    const metadata = log?.metadata || {};
    const statusName = log?.status || metadata?.status || 'UNKNOWN';
    const rawCode = log?.response_code ?? log?.status_code ?? metadata?.response_code ?? metadata?.status_code;
    const responseCode = rawCode ?? (statusName === 'FAILED' ? 500 : (statusName === 'SUCCESS' ? 200 : (statusName === 'PENDING' ? 202 : 200)));
    const createdAt = log?.created_at || log?.timestamp || metadata?.created_at || '';
    const eventType = log?.event_type || metadata?.event_type || log?.delivery_packet?.event_type || '';
    const targetUrl = log?.target_url || log?.path || metadata?.target_url || log?.delivery_packet?.target_url || '';
    const httpMethod = log?.http_method || metadata?.http_method || log?.delivery_packet?.http_method || 'POST';
    const duration = log?.processing_duration_ms ?? metadata?.processing_duration_ms ?? log?.duration_ms ?? metadata?.duration_ms ?? null;
    const isDlq = Boolean(log?.is_dlq_retry ?? metadata?.is_dlq_retry ?? (log?.delivery_source === 'DLQ_RETRY') ?? (log?.source === 'DLQ Replay'));
    const attempt = Number(log?.attempt_number ?? log?.attempt ?? metadata?.attempt ?? 1);
    const errorMsg = log?.error_message || metadata?.error_message || '';
    const deliverySrc = log?.delivery_source || (isDlq ? 'DLQ_RETRY' : 'DIRECT');

    return {
      ...log,
      status: statusName,
      created_at: createdAt,
      response_code: responseCode,
      status_code: responseCode,
      event_type: eventType,
      target_url: targetUrl,
      path: targetUrl,
      http_method: httpMethod,
      processing_duration_ms: duration,
      duration_ms: duration,
      is_dlq_retry: isDlq,
      attempt_number: attempt,
      delivery_source: deliverySrc,
      error_message: errorMsg,
      payload: log?.payload || metadata?.request_payload || log?.delivery_packet?.payload || {},
      metadata,
    };
  };

  const fetchLogs = async (silent = false, signal, nextPage = 1, append = false) => {
    if (silent && isInteractingRef.current) {
      return; // Skip silent background polling if user is actively interacting with dropdowns
    }
    const token = user?.access_token || (localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user'))?.access_token : null);
    if (!token) {
      setLogs([]);
      setLoading(false);
      setLoadError('');
      return;
    }

    if (!silent) setLoading(true);
    try {
      const targetId = effectiveProjectId;
      const endpoint = targetId
        ? `/v1/projects/${targetId}/logs?limit=200`
        : '/v1/webhooks/logs?limit=200';
      const { data } = await apiClient.get(endpoint, { signal, params: { page: nextPage, limit: 200 } });
      const rawList = Array.isArray(data) ? data : (data?.logs || []);
      const normalized = rawList.map(normalizeLog);
      setLogs((current) => {
        if (!append) return normalized;
        const existingIds = new Set(current.map((item) => item.id || item.event_id));
        return [...current, ...normalized.filter((item) => !existingIds.has(item.id || item.event_id))];
      });
      setLogPage(nextPage);
      setHasOlderLogs(normalized.length === 200);
      setLoadError('');
    } catch (err) {
      if (err?.code !== 'ERR_CANCELED' && err?.name !== 'CanceledError') {
        setLoadError(err?.response?.data?.detail || err?.message || 'Failed to load logs.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Auto-Scroll & Virtualized Buffer State
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetchLogs(false, controller.signal);

    let socket = null;
    let eventSource = null;
    let reconnectTimer = null;
    let pollInterval = null;
    let retryCount = 0;
    let flushTimer = null;

    const token = user?.access_token || (localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user'))?.access_token : null);

    // ── High-Performance Log Ingestion Buffer (Prevents Frontend Lag/Freezing) ──
    const incomingQueueRef = { current: [] };
    const flushQueue = () => {
      flushTimer = null;
      if (incomingQueueRef.current.length === 0) return;

      // If user is actively interacting with dropdowns, postpone flush
      if (isInteractingRef.current) {
        flushTimer = setTimeout(flushQueue, 1000);
        return;
      }

      const incomingBatch = incomingQueueRef.current;
      incomingQueueRef.current = [];

      setLogs((prev) => {
        const idMap = new Map();
        // Index existing logs
        for (let i = 0; i < prev.length; i++) {
          const l = prev[i];
          const key = l.id || l.event_id;
          if (key) idMap.set(key, l);
        }
        // Merge incoming batch (updating existing or prepending new)
        for (let i = 0; i < incomingBatch.length; i++) {
          const item = incomingBatch[i];
          const key = item.id || item.event_id;
          if (key) {
            const existing = idMap.get(key);
            idMap.set(key, existing ? { ...existing, ...item } : item);
          }
        }
        // Retain max 500 logs sorted by created_at descending
        return Array.from(idMap.values())
          .sort((a, b) => {
            const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
            const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
            return tb - ta;
          })
          .slice(0, 500);
      });
    };

    const handleIncomingLog = (raw) => {
      if (!raw || raw.type === 'connected') return;
      if (Array.isArray(raw)) {
        for (let i = 0; i < raw.length; i++) {
          incomingQueueRef.current.push(normalizeLog(raw[i]));
        }
      } else {
        incomingQueueRef.current.push(normalizeLog(raw));
      }

      if (!flushTimer) {
        flushTimer = setTimeout(flushQueue, 80); // Lightning-fast real-time streaming
      }
    };

    if (effectiveProjectId && token) {
      // 1. Primary: Dedicated Zero-Latency WebSocket for Project Logs
      const connectWs = () => {
        try {
          const wsUrl = withToken(WS_ENDPOINTS.LOGS(effectiveProjectId), token);
          socket = new WebSocket(wsUrl);

          socket.onmessage = (event) => {
            try {
              const payload = JSON.parse(event.data);
              handleIncomingLog(payload);
            } catch (err) {
              console.warn('Log WS message parse error:', err);
            }
          };

          socket.onclose = () => {
            const delay = Math.min(1000 * Math.pow(2, retryCount), 10000);
            retryCount++;
            reconnectTimer = setTimeout(connectWs, delay);
          };

          socket.onerror = () => {
            try { socket.close(); } catch {}
          };
        } catch (err) {
          console.warn('Log WebSocket error:', err);
        }
      };

      connectWs();
    } else if (token) {
      // 2. Company-wide Live Stream via Server-Sent Events (SSE)
      const connectSSE = () => {
        try {
          const baseUrl = import.meta.env.VITE_API_URL ?? import.meta.env.VITE_API_BASE_URL ?? '';
          const sseUrl = `${baseUrl}/v1/logs/stream?token=${encodeURIComponent(token)}`;
          eventSource = new EventSource(sseUrl);

          eventSource.onmessage = (event) => {
            try {
              const payload = JSON.parse(event.data);
              handleIncomingLog(payload);
            } catch (err) {
              console.warn('SSE log parse error:', err);
            }
          };

          eventSource.onerror = () => {
            try { eventSource.close(); } catch {}
            const delay = Math.min(1000 * Math.pow(2, retryCount), 10000);
            retryCount++;
            reconnectTimer = setTimeout(connectSSE, delay);
          };
        } catch (err) {
          console.warn('SSE connection error:', err);
        }
      };

      connectSSE();
    }

    // 3. Resilient Fallback Polling (Every 15 seconds, silent background refresh)
    pollInterval = setInterval(() => {
      fetchLogs(true);
    }, 15000);

    return () => {
      if (flushTimer) clearTimeout(flushTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollInterval) clearInterval(pollInterval);
      if (socket) {
        socket.onclose = null;
        try { socket.close(); } catch {}
      }
      if (eventSource) {
        eventSource.onerror = null;
        try { eventSource.close(); } catch {}
      }
    };
  }, [effectiveProjectId, user?.access_token]);


  // 100% Working Multi-Filter Calculation
  const filteredLogs = useMemo(() => {
    const now = new Date().getTime();

    return logs.filter((log) => {
      const q = searchQuery.toLowerCase().trim();
      const code = log.response_code || log.status_code || 200;
      const path = (log.path || log.target_url || log.delivery_packet?.target_url || '').toLowerCase();
      const eventType = (log.event_type || log.delivery_packet?.event_type || '').toLowerCase();
      const method = (log.http_method || log.delivery_packet?.http_method || 'POST').toUpperCase();
      
      const parsedTime = log.created_at ? new Date(log.created_at).getTime() : now;
      const logTime = isNaN(parsedTime) ? now : parsedTime;


      // 1. Search Query Filter
      const matchesSearch =
        !q ||
        path.includes(q) ||
        eventType.includes(q) ||
        String(code).includes(q) ||
        method.includes(q);

      // 2. Status Filter
      let matchesStatus = true;
      if (statusFilter === '200') matchesStatus = (Number(code) >= 200 && Number(code) < 300) || log.status === 'SUCCESS';
      if (statusFilter === 'FILTERED') matchesStatus = log.status === 'FILTERED' || log.level === 'FILTERED';
      if (statusFilter === '304') matchesStatus = Number(code) === 304;
      if (statusFilter === '400') matchesStatus = Number(code) >= 400 && Number(code) < 500;
      if (statusFilter === '500') matchesStatus = Number(code) >= 500 || Number(code) === 0 || log.status === 'FAILED';
      if (statusFilter === 'PENDING') matchesStatus = log.status === 'PENDING' || Number(code) === 202;

      // 3. Product / Event Filter
      let matchesProduct = true;
      if (productFilter !== 'ALL') {
        if (productFilter === 'orders') matchesProduct = eventType.includes('order') || path.includes('order');
        if (productFilter === 'auth') matchesProduct = eventType.includes('auth') || path.includes('auth');
        if (productFilter === 'storage') matchesProduct = eventType.includes('storage') || path.includes('storage');
        if (productFilter === 'system') matchesProduct = eventType.includes('system') || path.includes('health');
      }

      // 4. Method Filter
      let matchesMethod = true;
      if (methodFilter !== 'ALL') matchesMethod = method === methodFilter;

      // 5. Time Range Filter
      let matchesTime = true;
      if (timeFilter === '15M') matchesTime = Math.abs(now - logTime) <= 15 * 60 * 1000;
      if (timeFilter === '1H') matchesTime = Math.abs(now - logTime) <= 60 * 60 * 1000;
      if (timeFilter === '24H') matchesTime = Math.abs(now - logTime) <= 24 * 60 * 60 * 1000;
      if (timeFilter === '7D') matchesTime = Math.abs(now - logTime) <= 7 * 24 * 60 * 60 * 1000;
      if (timeFilter === 'ALL') matchesTime = true;
      if (timeFilter === 'CUSTOM' && customStartDate && customEndDate) {
        const start = new Date(customStartDate).getTime();
        const end = new Date(customEndDate).getTime() + 24 * 60 * 60 * 1000;
        matchesTime = logTime >= start && logTime <= end;
      }

      return matchesSearch && matchesStatus && matchesProduct && matchesMethod && matchesTime;
    });
  }, [logs, searchQuery, statusFilter, productFilter, methodFilter, timeFilter, customStartDate, customEndDate]);

  const chartData = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, i) => ({ id: i, count: 0, hasError: false, hasWarn: false }));
    const now = Date.now();

    filteredLogs.forEach((log) => {
      const ts = log.created_at ? new Date(log.created_at).getTime() : now;
      const ageHours = Math.max(0, Math.min(23, (now - ts) / (1000 * 60 * 60)));
      const bucketIndex = Math.floor(ageHours);
      buckets[bucketIndex].count += 1;
      const code = Number(log.response_code || log.status_code || 200);
      if (code >= 400 || log.status === 'FAILED') {
        buckets[bucketIndex].hasError = true;
      } else if (code >= 300) {
        buckets[bucketIndex].hasWarn = true;
      }
    });

    return buckets;
  }, [filteredLogs]);

  const copyPayload = (content) => {
    if (!content) return;
    const str = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
    navigator.clipboard.writeText(str);
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 2000);
  };

  // Export Filtered Logs to downloadable JSON file
  const handleExportLogs = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(filteredLogs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `eds_logs_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const currentSelection = selectedLog || {};
  const currentStatus = currentSelection.response_code || currentSelection.status_code || 200;
  const currentMethod = currentSelection.http_method || currentSelection.delivery_packet?.http_method || 'POST';
  const currentTarget = currentSelection.target_url || currentSelection.path || currentSelection.delivery_packet?.target_url || '';
  const currentEvent = currentSelection.event_type || currentSelection.delivery_packet?.event_type || '';
  const currentPayload = currentSelection.payload || currentSelection.delivery_packet?.payload || {};
  const currentIsDlq = Boolean(currentSelection.is_dlq_retry || currentSelection.delivery_source === 'DLQ_RETRY' || (currentSelection.attempt_number && currentSelection.attempt_number > 5));
  const currentAttempt = currentSelection.attempt_number || currentSelection.attempt || 1;
  const currentError = currentSelection.error_message || currentSelection.metadata?.error_message || null;

  const content = (
    <div className="flex flex-col h-full w-full font-sans text-zinc-800 dark:text-zinc-200 pb-8">
      
      {/* 🚀 1. Supabase-Style Control Toolbar */}
      <div className="flex flex-col gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-3 mb-4">
        
        {!embedded && (
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-extrabold text-zinc-900 dark:text-white tracking-tight flex items-center gap-2">
              <Terminal className="h-5 w-5 text-emerald-500" />
              Logs & Real-time Telemetry Explorer
            </h1>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-zinc-400">source:</span>
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 flex items-center gap-1.5">
                <Database size={12} className="text-emerald-500" />
                Primary Ingress Database ({filteredLogs.length})
              </span>
            </div>
          </div>
        )}

        {/* Toolbar Controls Matching User Screenshot */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
          
          {/* Search Input & Refresh Button */}
          <div className="flex items-center gap-2 flex-1 min-w-[220px]">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search events..."
                className="w-full rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 focus:border-emerald-500 focus:outline-none transition"
              />
            </div>

            <button
              type="button"
              onClick={() => fetchLogs(false)}
              className="p-2 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition active:scale-95 shrink-0"
              title="Refresh logs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-emerald-500' : ''}`} />
            </button>

            {/* Auto-Scroll Toggle Button */}
            <button
              type="button"
              onClick={() => setAutoScroll(!autoScroll)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition shrink-0 ${
                autoScroll
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                  : 'border-zinc-700 bg-zinc-800/60 text-zinc-400 hover:text-zinc-200'
              }`}
              title={autoScroll ? 'Auto-Scroll Active (Click to Pause)' : 'Auto-Scroll Paused (Click to Resume)'}
            >
              <span className={`h-2 w-2 rounded-full ${autoScroll ? 'bg-emerald-400 animate-ping' : 'bg-zinc-500'}`} />
              <span>{autoScroll ? 'Auto-Scroll ON' : 'Auto-Scroll OFF'}</span>
            </button>
          </div>

          {/* Filter Options Matching Screenshot */}
          <div className="flex items-center gap-2 overflow-x-auto">
            
            {/* Time Range Selector */}
            <FilterDropdown
              value={timeFilter}
              onChange={setTimeFilter}
              options={TIME_OPTIONS}
              minWidth="145px"
            />

            {/* Custom Date Filter Button */}
            <button
              type="button"
              onClick={() => setShowCustomDateModal(true)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium shrink-0 transition ${
                timeFilter === 'CUSTOM'
                  ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold'
                  : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              <Calendar className="h-3.5 w-3.5 text-zinc-400" />
              <span>Custom</span>
            </button>

            {/* Status Filter */}
            <FilterDropdown
              value={statusFilter}
              onChange={setStatusFilter}
              options={STATUS_OPTIONS}
              minWidth="130px"
            />

            {/* Product / Domain Filter */}
            <FilterDropdown
              value={productFilter}
              onChange={setProductFilter}
              options={PRODUCT_OPTIONS}
              minWidth="135px"
            />

            {/* Method Filter */}
            <FilterDropdown
              value={methodFilter}
              onChange={setMethodFilter}
              options={METHOD_OPTIONS}
              minWidth="110px"
            />

            {/* Chart Toggle Button */}
            <button
              type="button"
              onClick={() => setShowChart(!showChart)}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium shrink-0 transition ${
                showChart
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300'
              }`}
            >
              <BarChart2 className="h-3.5 w-3.5" />
              <span>Chart</span>
            </button>

            {/* Retention & DB Pruning Button */}
            <button
              type="button"
              onClick={() => setShowRetentionModal(true)}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 px-2.5 py-1.5 font-medium text-xs shrink-0 transition active:scale-95"
              title="Manage Retention Window & Prune Expired Database Logs"
            >
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              <span>Retention & Prune</span>
            </button>

            {/* Export Download Button */}
            <button
              type="button"
              onClick={handleExportLogs}
              className="p-2 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:text-emerald-500 transition shrink-0"
              title="Export logs to JSON"
            >
              <Download className="h-3.5 w-3.5" />
            </button>

          </div>

        </div>
      </div>

      {loadError && (
        <div className="dashboard-alert mb-4" role="alert" aria-live="assertive">
          <span>{loadError}</span>
          <button type="button" onClick={() => fetchLogs(false)} disabled={loading}>Retry</button>
        </div>
      )}

      {/* 📈 2. Real-Time Analytics Traffic Area Chart (With Peak Badge & Wave) */}
      {showChart && (
        <div className="mb-3.5 w-full">
          <LogTrafficAreaChart 
            logs={logs} 
            timeFilter={timeFilter} 
            onSelectLog={(log) => setSelectedLog(log)}
          />
        </div>
      )}

      {/* 📊 3. DYNAMIC LAYOUT: Full Width (12 cols) by Default; Split (7 + 5 cols) ONLY when a row is clicked! */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start flex-1">
        
        {/* Stream Table: Spans full 12 cols if no row selected; spans 7 cols when row is clicked! */}
        {/* Stream Table: Spans full 12 cols if no row selected; spans 7 cols when row is clicked */}
        <div className={`${selectedLog ? 'lg:col-span-7' : 'lg:col-span-12'} flex flex-col border border-[#26262a] rounded-2xl overflow-hidden bg-[#161618] shadow-xl transition-all duration-200`}>
          
          {/* Clean, Uniform Table Header */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-[#121215] border-b border-[#222226] font-mono text-[11px] text-zinc-500 font-bold uppercase tracking-wider select-none">
            <div className="flex items-center gap-4 min-w-0 flex-1">
              <span className="w-28 shrink-0">Timestamp</span>
              <span className="w-14 shrink-0 text-center">Status</span>
              <span className="w-12 shrink-0">Method</span>
              <span className="flex-1 truncate">Endpoint / Event</span>
            </div>
            <span className="w-4 shrink-0"></span>
          </div>

          <div className="divide-y divide-[#26262a] font-mono text-xs max-h-[580px] overflow-y-auto custom-scrollbar">
            {loading && logs.length === 0 ? (
              <div className="flex items-center justify-center gap-2 p-8 text-xs text-zinc-400" role="status" aria-live="polite">
                <RefreshCw className="h-4 w-4 animate-spin text-emerald-400" /> Loading delivery logs...
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-400 font-sans">
                No matching log records found for the selected filters.
              </div>
            ) : (
              filteredLogs.map((log, idx) => {
                const code = log.response_code || log.status_code || 200;
                const method = log.http_method || log.delivery_packet?.http_method || 'POST';
                const path = log.path || log.target_url || log.delivery_packet?.target_url || '/v1/webhooks';
                const eventName = log.event_type || log.delivery_packet?.event_type;
                const isSelected = selectedLog?.id === log.id;

                const formattedTime = safeTime(log.created_at || log.timestamp);
                const formattedDate = safeDate(log.created_at || log.timestamp);

                return (
                  <div
                    key={log.id || idx}
                    onClick={() => setSelectedLog(isSelected ? null : log)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedLog(isSelected ? null : log);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${method} ${path}, status ${code}`}
                    className={`flex items-center justify-between px-4 py-3 cursor-pointer transition select-none ${
                      isSelected
                        ? 'bg-[#222226] text-white font-semibold border-l-4 border-emerald-500 shadow-sm'
                        : 'hover:bg-[#1a1a1e] text-zinc-300 border-l-4 border-transparent'
                    }`}
                  >
                    {/* Uniform Row: Kab (Timestamp) -> Kon sa (Status) -> Kahan aaya (Method & Target/Event) */}
                    <div className="flex items-center gap-4 min-w-0 flex-1 truncate">
                      {/* Kab: Date & Time */}
                      <span className="text-[11px] text-zinc-400 font-mono shrink-0 w-28">
                        {formattedDate} {formattedTime}
                      </span>

                      {/* Kon sa: Clean Status Code Badge */}
                      <span className={`inline-flex items-center justify-center min-w-[42px] px-2 py-0.5 rounded text-[10px] font-bold font-mono shrink-0 ${
                        log.status === 'FILTERED' || log.level === 'FILTERED'
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                          : code >= 200 && code < 300 
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20' 
                          : code === 304
                          ? 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
                          : 'bg-rose-500/15 text-rose-400 border border-rose-500/20'
                      }`}>
                        {log.status === 'FILTERED' || log.level === 'FILTERED' ? 'FILTERED' : code}
                      </span>

                      {/* Method */}
                      <span className="text-[11px] font-bold font-mono text-zinc-400 shrink-0 w-12">
                        {method}
                      </span>

                      {/* Kahan aaya: Endpoint Path & Event Name */}
                      <span className="text-[11px] truncate font-mono text-zinc-200 flex-1">
                        {eventName ? (
                          <>
                            <span className="text-zinc-400 font-medium">{eventName}</span>
                            <span className="text-zinc-600 mx-1.5">•</span>
                            <span className="text-zinc-200">{path}</span>
                          </>
                        ) : (
                          path
                        )}
                      </span>
                    </div>

                    {/* Chevron Indicator */}
                    <ChevronRight className={`h-4 w-4 text-zinc-500 transition-transform shrink-0 ml-2 ${isSelected ? 'rotate-90 text-emerald-400' : ''}`} />
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 border-t border-[#26262a] bg-[#141416] text-center">
            <button
              type="button"
              onClick={() => fetchLogs(false, undefined, logPage + 1, true)}
              disabled={!hasOlderLogs || loading}
              className="text-xs font-medium text-zinc-400 hover:text-zinc-200 transition"
            >
              {hasOlderLogs ? 'Load older log entries' : 'No older log entries'}
            </button>
          </div>
        </div>

        {/* Right Details Inspector Drawer: Simple, Clean, Understandable & Clear DLQ Details */}
        {selectedLog && (
          <div className="w-full lg:col-span-5 border border-[#26262a] rounded-2xl p-5 bg-[#161618] shadow-xl font-sans flex flex-col gap-4 sticky top-4">
            
            {/* Drawer Header: Status, Method & Close */}
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
              <div className="flex items-center gap-2.5">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-bold font-mono ${
                  selectedLog?.status === 'FILTERED' || selectedLog?.level === 'FILTERED'
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                    : currentStatus >= 200 && currentStatus < 300
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : currentStatus === 304
                    ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                    : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                }`}>
                  {selectedLog?.status === 'FILTERED' || selectedLog?.level === 'FILTERED' 
                    ? 'FILTERED (DROPPED)' 
                    : `${currentStatus} ${currentStatus >= 200 && currentStatus < 300 ? 'OK' : currentStatus >= 500 ? 'SERVER ERROR' : 'FAILED'}`}
                </span>
                <span className="font-mono text-xs font-bold text-zinc-300">
                  {currentMethod}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyPayload(inspectorTab === 'raw' ? currentSelection : currentPayload)}
                  className="flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-emerald-400 transition px-2 py-1 rounded hover:bg-zinc-800"
                  title="Copy JSON Payload"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedPayload ? 'Copied!' : 'Copy'}</span>
                </button>

                {/* Close Drawer Button 'X' */}
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="p-1 rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white transition"
                  title="Close Inspector"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Optional Filter Reason Banner */}
            {(selectedLog?.status === 'FILTERED' || selectedLog?.level === 'FILTERED' || selectedLog?.error_message?.includes('filter')) && (
              <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-3 text-xs text-purple-300">
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  <Filter className="h-3.5 w-3.5" />
                  Hookdeck Filter Rule Triggered
                </div>
                <div className="font-mono text-[11px] text-purple-200/90">
                  {selectedLog.error_message || 'Payload did not match configured filter rules. Event was safely logged and not forwarded to downstream target.'}
                </div>
              </div>
            )}

            {/* Navigation Tabs: Details vs Payload vs Raw JSON */}
            <div className="flex items-center gap-4 text-xs font-semibold border-b border-zinc-800/60 pb-2">
              <button
                type="button"
                onClick={() => setInspectorTab('details')}
                className={`pb-1 transition border-b-2 ${
                  inspectorTab === 'details'
                    ? 'border-emerald-500 text-white font-bold'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Details
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('payload')}
                className={`pb-1 transition border-b-2 ${
                  inspectorTab === 'payload'
                    ? 'border-emerald-500 text-white font-bold'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Payload
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('raw')}
                className={`pb-1 transition border-b-2 ${
                  inspectorTab === 'raw'
                    ? 'border-emerald-500 text-white font-bold'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Raw Log
              </button>
            </div>

            {/* TAB 1: DETAILS (Simple, Clean, Understandable + Clear DLQ Notice) */}
            {inspectorTab === 'details' && (
              <div className="space-y-3.5 text-xs font-sans">
                
                {/* ⚡ DLQ REPLAY NOTICE: Prominent if replayed from DLQ */}
                {currentIsDlq ? (
                  <div className="p-3.5 rounded-xl border border-purple-500/40 bg-purple-500/10 flex items-start gap-3">
                    <div className="p-1.5 rounded-lg bg-purple-500/20 text-purple-300 mt-0.5 shrink-0">
                      <RefreshCw className="h-4 w-4 text-purple-400" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-purple-300">⚡ Dead Letter Queue (DLQ) Replay</span>
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-purple-500/25 text-purple-200 border border-purple-500/40">
                          Attempt #{currentAttempt}
                        </span>
                      </div>
                      <p className="text-[11px] text-purple-200/90 leading-relaxed">
                        Ye event Dead Letter Queue se retry hua hai. Initial delivery fail hone ke baad system ne isko DLQ pipeline se replay kiya.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="px-3 py-2 rounded-lg border border-zinc-800 bg-[#121214] flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400 font-medium">Delivery Mode</span>
                    <span className="text-zinc-200 font-mono font-semibold">Direct Webhook Ingress (Normal)</span>
                  </div>
                )}

                {/* ❌ FAILURE REASON: Prominent alert if delivery failed or error exists */}
                {(currentStatus >= 400 || currentError) && (
                  <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 flex items-start gap-3">
                    <div className="p-1.5 rounded-lg bg-rose-500/20 text-rose-400 mt-0.5 shrink-0">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                    <div className="space-y-1 min-w-0 flex-1">
                      <span className="text-xs font-bold text-rose-400">Delivery Failure Reason</span>
                      <p className="text-[11px] text-rose-200 font-mono break-words leading-relaxed">
                        {currentError || `Destination server returned HTTP ${currentStatus} Error`}
                      </p>
                    </div>
                  </div>
                )}

                {/* Key Details Card */}
                <div className="rounded-xl border border-zinc-800 bg-[#121214] p-3.5 divide-y divide-zinc-800/60 space-y-2.5 font-sans">
                  
                  {/* Event Type */}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-zinc-400 font-medium">Event Type</span>
                    <span className="font-mono font-bold text-emerald-400">
                      {currentEvent || 'webhook.event'}
                    </span>
                  </div>

                  {/* Target URL */}
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-zinc-400 font-medium shrink-0">Target URL</span>
                    <span className="font-mono text-[11px] text-zinc-200 truncate max-w-[220px] text-right" title={currentTarget}>
                      {currentTarget || '—'}
                    </span>
                  </div>

                  {/* Timestamp */}
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-zinc-400 font-medium">Timestamp</span>
                    <span className="font-mono text-[11px] text-zinc-300">
                      {safeIso(currentSelection.created_at || currentSelection.timestamp)}
                    </span>
                  </div>

                  {/* Delivery Attempt */}
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-zinc-400 font-medium">Delivery Attempt</span>
                    <span className="font-mono font-bold text-zinc-200">
                      Attempt #{currentAttempt} {currentIsDlq ? '(via DLQ)' : ''}
                    </span>
                  </div>

                  {/* Latency / Processing Duration */}
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-zinc-400 font-medium">Response Latency</span>
                    <span className="font-mono text-zinc-300">
                      {currentSelection.processing_duration_ms != null 
                        ? `${currentSelection.processing_duration_ms} ms` 
                        : currentSelection.metadata?.processing_duration_ms != null 
                        ? `${currentSelection.metadata.processing_duration_ms} ms` 
                        : '—'}
                    </span>
                  </div>

                </div>

                {/* Quick Payload Preview */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-mono flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-emerald-400" />
                      Payload Data
                    </span>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('payload')}
                      className="text-[11px] text-emerald-400 hover:underline font-medium"
                    >
                      Expand View &rarr;
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-xl border border-zinc-800 bg-[#101012] text-emerald-400 font-mono text-[11px] overflow-x-auto max-h-48 leading-relaxed shadow-inner">
                    {JSON.stringify(currentPayload, null, 2)}
                  </pre>
                </div>

              </div>
            )}

            {/* TAB 2: REQUEST PAYLOAD FULL VIEW */}
            {inspectorTab === 'payload' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-mono">
                  <span className="flex items-center gap-1.5 text-emerald-400">
                    <FileText className="h-4 w-4" />
                    Full Request Payload JSON
                  </span>
                  <span className="text-[10px] bg-zinc-800 px-2 py-0.5 rounded text-zinc-400">JSON</span>
                </div>
                <pre className="p-4 rounded-xl border border-zinc-800 bg-[#101012] text-emerald-400 font-mono text-[11px] overflow-x-auto max-h-[460px] leading-relaxed shadow-inner">
                  {JSON.stringify(currentPayload, null, 2)}
                </pre>
              </div>
            )}

            {/* TAB 3: COMPLETE RAW LOG RECORD */}
            {inspectorTab === 'raw' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-400 font-mono">
                  <span className="flex items-center gap-1.5 text-indigo-400">
                    <Code2 className="h-4 w-4" />
                    Raw Database Log Record
                  </span>
                  <span className="text-[10px] bg-zinc-800 px-2 py-0.5 rounded text-zinc-400">JSON</span>
                </div>
                <pre className="p-4 rounded-xl border border-zinc-800 bg-[#101012] text-zinc-200 font-mono text-[11px] overflow-x-auto max-h-[460px] leading-relaxed shadow-inner">
                  {JSON.stringify(currentSelection, null, 2)}
                </pre>
              </div>
            )}

          </div>
        )}

      </div>

      {/* Custom Date Range Modal */}
      {showCustomDateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#121214] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-white mb-4">Custom Date Range</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1.5">Start Date</label>
                <input
                  type="datetime-local"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-400 mb-1.5">End Date</label>
                <input
                  type="datetime-local"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCustomDateModal(false)}
                className="rounded-xl border border-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (customStartDate && customEndDate) {
                    setTimeFilter('CUSTOM');
                  }
                  setShowCustomDateModal(false);
                }}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2 font-bold text-white shadow-md transition"
              >
                Apply Date Filter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ⏱️ RETENTION & DATABASE PRUNING MODAL */}
      {showRetentionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto custom-scrollbar rounded-2xl border border-[#26262a] bg-[#0c0c0e] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#1f1f23] pb-3">
              <span className="text-xs font-mono font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                <Database size={14} className="text-amber-400" />
                Live Database Retention & Pruning Console
              </span>
              <button
                type="button"
                onClick={() => setShowRetentionModal(false)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-zinc-800 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <RetentionManager
              projectId={effectiveProjectId}
              onUpdateSuccess={() => {
                fetchLogs(false);
              }}
            />
          </div>
        </div>
      )}

    </div>
  );

  if (embedded) return content;

  return (
    <ProtectedLayout>
      {content}
    </ProtectedLayout>
  );
}
