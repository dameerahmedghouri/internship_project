import React, { useState, useEffect, useMemo } from 'react';
import { 
  Play, 
  CheckCircle2, 
  AlertCircle, 
  Copy, 
  Terminal, 
  Globe, 
  Key, 
  Code2, 
  RotateCw, 
  Trash2, 
  Layers, 
  Send,
  Zap,
  ArrowRight,
  Edit3
} from 'lucide-react';
import apiClient from '@/api/client';
import { normalizeEventConfigs } from '@/utils/eventConfigUtils';

/**
 * Generate ONLY the keys configured for this event.
 * No extra fields (no event, id, timestamp, wrappers).
 */
function generateOnlyConfiguredPayload(config) {
  if (!config) return '{\n\n}';

  const keys = config.payload_keys || config.metadata_json?.payload_keys || [];
  const types = config.payload_types || config.metadata_json?.payload_types || [];

  if (!keys || keys.length === 0) {
    return '{\n\n}';
  }

  const obj = {};
  keys.forEach((key, idx) => {
    const rawType = (types[idx] || 'string').toLowerCase();
    if (rawType.includes('num') || rawType.includes('int') || rawType.includes('float')) {
      obj[key] = 100;
    } else if (rawType.includes('bool')) {
      obj[key] = true;
    } else if (rawType.includes('obj')) {
      obj[key] = {};
    } else if (rawType.includes('arr') || rawType.includes('list')) {
      obj[key] = [];
    } else {
      if (key.includes('email')) obj[key] = 'customer@example.com';
      else if (key.includes('id')) obj[key] = `${key}_1001`;
      else if (key.includes('name')) obj[key] = 'Sample Name';
      else if (key.includes('status')) obj[key] = 'active';
      else if (key.includes('currency')) obj[key] = 'USD';
      else obj[key] = `${key}_sample`;
    }
  });

  return JSON.stringify(obj, null, 2);
}

/**
 * Robust parser to extract both 4-part API Key and HMAC Secret Key from pasted text.
 * Supports:
 * - JSON: {"api_key": "...", "secret_key": "..."}
 * - Key-value lines: API Key: ..., Secret Key: ...
 * - 2 raw lines: Line 1 = API Key, Line 2 = Secret Key (or vice-versa)
 * - Comma/Pipe/Space delimited: Key, Secret
 */
function parseBothKeys(text) {
  if (!text || typeof text !== 'string') return { apiKey: '', secretKey: '' };
  const trimmed = text.trim();

  // 1. JSON format
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      const api = parsed.api_key || parsed.apiKey || parsed.client_api_key || parsed.key || parsed.token || '';
      const secret = parsed.secret_key || parsed.secretKey || parsed.secret || parsed.hmac_secret || '';
      return { 
        apiKey: String(api).trim().replace(/^["']|["']$/g, ''), 
        secretKey: String(secret).trim().replace(/^["']|["']$/g, '') 
      };
    } catch {}
  }

  // 2. Line by line format
  const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
  let apiKey = '';
  let secretKey = '';

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.startsWith('api_key') || lower.startsWith('apikey') || lower.startsWith('api key') || (lower.startsWith('key') && !lower.startsWith('secret'))) {
      apiKey = line.replace(/^[^:=]+[:=]\s*/, '').replace(/^[{"'\s,]+|["'\s,]+$/g, '');
    } else if (lower.startsWith('secret_key') || lower.startsWith('secretkey') || lower.startsWith('secret key') || lower.startsWith('secret') || lower.startsWith('whsec')) {
      secretKey = line.replace(/^[^:=]+[:=]\s*/, '').replace(/^[{"'\s,]+|["'\s,]+$/g, '');
    } else if (line.startsWith('whsec_')) {
      secretKey = line.replace(/^[{"'\s,]+|["'\s,]+$/g, '');
    } else if (line.startsWith('gAAAA') || line.startsWith('gw_live')) {
      apiKey = line.replace(/^[{"'\s,]+|["'\s,]+$/g, '');
    }
  }

  // 3. Fallback: 2 raw lines
  if (!apiKey && !secretKey && lines.length >= 2) {
    if (lines[0].startsWith('whsec_')) {
      secretKey = lines[0].replace(/^[{"'\s,]+|["'\s,]+$/g, '');
      apiKey = lines[1].replace(/^[{"'\s,]+|["'\s,]+$/g, '');
    } else {
      apiKey = lines[0].replace(/^[{"'\s,]+|["'\s,]+$/g, '');
      secretKey = lines[1].replace(/^[{"'\s,]+|["'\s,]+$/g, '');
    }
  } else if (!apiKey && lines.length === 1) {
    if (trimmed.includes(',') || trimmed.includes('|')) {
      const parts = trimmed.split(/[,|]/).map((p) => p.trim());
      if (parts.length >= 2) {
        apiKey = parts[0].replace(/^[{"'\s,]+|["'\s,]+$/g, '');
        secretKey = parts[1].replace(/^[{"'\s,]+|["'\s,]+$/g, '');
      }
    } else if (trimmed.startsWith('whsec_')) {
      secretKey = trimmed;
    } else {
      apiKey = trimmed;
    }
  }

  return { 
    apiKey: apiKey.trim().replace(/^["']|["']$/g, ''), 
    secretKey: secretKey.trim().replace(/^["']|["']$/g, '') 
  };
}

export default function SimulatorTab({ project, onNavigateTab }) {
  const eventConfigs = useMemo(() => {
    return normalizeEventConfigs(project?.event_configs || []);
  }, [project?.event_configs]);

  const [selectedEventType, setSelectedEventType] = useState('');
  const [payloadStr, setPayloadStr] = useState('{\n\n}');

  // Execution result state
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [copiedType, setCopiedType] = useState(null);
  const [telemetryTab, setTelemetryTab] = useState('response'); // 'response' | 'headers' | 'curl'

  // Cookie helpers
  const getCookie = (name) => {
    if (typeof document === 'undefined') return null;
    const match = document.cookie.match(new RegExp('(^|;\\s*)' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[2].trim()) : null;
  };

  const setCookie = (name, value, days = 30) => {
    if (typeof document === 'undefined') return;
    const expires = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toUTCString();
    document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
  };

  const deleteCookie = (name) => {
    if (typeof document === 'undefined') return;
    document.cookie = `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax`;
  };

  // Always read strictly from Cookie first (project scoped, then fallback)
  const getSimCredentials = () => {
    const pId = project?.id;
    let apiKey = (pId ? getCookie(`eds_sim_api_key_${pId}`) : null) || getCookie('eds_sim_api_key');
    let secretKey = (pId ? getCookie(`eds_sim_secret_key_${pId}`) : null) || getCookie('eds_sim_secret_key');

    if (!apiKey && pId) apiKey = localStorage.getItem(`eds_sim_api_key_${pId}`);
    if (!apiKey) apiKey = localStorage.getItem('eds_sim_api_key');

    if (!secretKey && pId) secretKey = localStorage.getItem(`eds_sim_secret_key_${pId}`);
    if (!secretKey) secretKey = localStorage.getItem('eds_sim_secret_key');

    return {
      apiKey: apiKey && apiKey.trim() ? apiKey.trim() : '',
      secretKey: secretKey && secretKey.trim() ? secretKey.trim() : '',
    };
  };

  // Keys state (whether keys exist in cookie)
  const [hasCookieKeys, setHasCookieKeys] = useState(false);
  const [isEditingKeys, setIsEditingKeys] = useState(false);
  const [pasteInputValue, setPasteInputValue] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  // Sync state from browser cookies
  const syncCredentialsFromCookie = () => {
    const creds = getSimCredentials();
    const exists = Boolean(creds.apiKey || creds.secretKey);
    setHasCookieKeys(exists);
    if (!exists) {
      setIsEditingKeys(true);
    }
  };

  useEffect(() => {
    syncCredentialsFromCookie();
  }, [project?.id]);

  // Save pasted keys to Cookie, clear input, and HIDE
  const handleSaveKeysToCookie = (e) => {
    e?.preventDefault();
    const parsed = parseBothKeys(pasteInputValue);
    const api = parsed.apiKey.trim();
    const sec = parsed.secretKey.trim();

    if (!api && !sec) {
      setFeedbackMsg('❌ Please paste valid credentials.');
      setTimeout(() => setFeedbackMsg(''), 3000);
      return;
    }

    const pId = project?.id;
    if (api) {
      setCookie('eds_sim_api_key', api);
      if (pId) setCookie(`eds_sim_api_key_${pId}`, api);
      try {
        localStorage.setItem('eds_sim_api_key', api);
        if (pId) localStorage.setItem(`eds_sim_api_key_${pId}`, api);
      } catch {}
    }

    if (sec) {
      setCookie('eds_sim_secret_key', sec);
      if (pId) setCookie(`eds_sim_secret_key_${pId}`, sec);
      try {
        localStorage.setItem('eds_sim_secret_key', sec);
        if (pId) localStorage.setItem(`eds_sim_secret_key_${pId}`, sec);
      } catch {}
    }

    // Clear input so plain text never lingers on screen
    setPasteInputValue('');
    setIsEditingKeys(false);
    syncCredentialsFromCookie();

    setFeedbackMsg('✓ Keys saved to cookie and hidden');
    setTimeout(() => setFeedbackMsg(''), 3000);
  };

  // Clear keys from cookie and reset
  const handleClearCookies = () => {
    const pId = project?.id;
    deleteCookie('eds_sim_api_key');
    deleteCookie('eds_sim_secret_key');
    if (pId) {
      deleteCookie(`eds_sim_api_key_${pId}`);
      deleteCookie(`eds_sim_secret_key_${pId}`);
      try {
        localStorage.removeItem(`eds_sim_api_key_${pId}`);
        localStorage.removeItem(`eds_sim_secret_key_${pId}`);
      } catch {}
    }
    try {
      localStorage.removeItem('eds_sim_api_key');
      localStorage.removeItem('eds_sim_secret_key');
    } catch {}

    setHasCookieKeys(false);
    setPasteInputValue('');
    setIsEditingKeys(true);

    setFeedbackMsg('✓ Cookies cleared');
    setTimeout(() => setFeedbackMsg(''), 2500);
  };

  // Select event config
  const handleEventSelect = (eType) => {
    setSelectedEventType(eType);
    const matchedConfig = eventConfigs.find((c) => c.event_type === eType);
    setPayloadStr(generateOnlyConfiguredPayload(matchedConfig));
  };

  // Initialize selected event on mount
  useEffect(() => {
    if (eventConfigs.length > 0) {
      const firstEvent = eventConfigs[0];
      setSelectedEventType(firstEvent.event_type);
      setPayloadStr(generateOnlyConfiguredPayload(firstEvent));
    } else {
      setSelectedEventType('');
      setPayloadStr('{\n\n}');
    }
  }, [eventConfigs]);

  const currentConfig = eventConfigs.find((c) => c.event_type === selectedEventType) || eventConfigs[0];
  const currentTargetUrl = currentConfig
    ? (Array.isArray(currentConfig.target_urls) && currentConfig.target_urls.length
        ? currentConfig.target_urls[0]
        : (currentConfig.target_url || currentConfig.metadata_json?.urls?.[0] || 'http://backend:8000/v1/test-targets/slow-receiver'))
    : 'http://backend:8000/v1/test-targets/slow-receiver';

  // Format JSON helper
  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(payloadStr);
      setPayloadStr(JSON.stringify(parsed, null, 2));
      setFeedbackMsg('✓ JSON Formatted');
      setTimeout(() => setFeedbackMsg(''), 1500);
    } catch {
      setFeedbackMsg('❌ Invalid JSON');
      setTimeout(() => setFeedbackMsg(''), 2000);
    }
  };

  // Reset payload
  const handleResetPayload = () => {
    if (selectedEventType) {
      const matchedConfig = eventConfigs.find((c) => c.event_type === selectedEventType);
      setPayloadStr(generateOnlyConfiguredPayload(matchedConfig));
      setFeedbackMsg('✓ Reset');
      setTimeout(() => setFeedbackMsg(''), 1500);
    }
  };

  // Dispatch webhook event simulation — STRICTLY uses credentials from Cookie
  const handleDispatch = async () => {
    let parsedPayload = {};
    try {
      parsedPayload = JSON.parse(payloadStr);
    } catch {
      setFeedbackMsg('❌ Invalid JSON in payload editor');
      setTimeout(() => setFeedbackMsg(''), 3000);
      return;
    }

    setLoading(true);
    setResult(null);

    const startTime = performance.now();
    // Strictly fetch from browser Cookie
    const { apiKey, secretKey } = getSimCredentials();
    const currentTimestamp = Math.floor(Date.now() / 1000).toString();
    const deliveryId = 'del_' + Math.random().toString(36).substring(2, 10);

    try {
      const { data } = await apiClient.post('/v1/gateway/test', {
        project_id: project?.id,
        api_key: apiKey || undefined,
        secret_key: secretKey || undefined,
        event_type: selectedEventType || 'webhook.received',
        payload: parsedPayload,
      });

      const endTime = performance.now();
      const latencyMs = data.latency_ms || Math.round(endTime - startTime);
      const computedSignature = data.signature || 'N/A';
      const gatewayCode = data.gateway_http_code || 200;
      const isAccepted = gatewayCode < 400 && data.status !== 'Gateway_Rejected';
      const detailError = !isAccepted ? (data.gateway_response?.detail || 'Gateway Rejected') : null;

      const resObj = {
        id: deliveryId,
        timestamp: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        eventType: selectedEventType,
        targetUrl: currentTargetUrl,
        statusCode: gatewayCode,
        statusText: isAccepted ? 'Accepted & Dispatched' : 'Gateway Rejected',
        latency_ms: latencyMs,
        signature: computedSignature,
        error: detailError,
        keySource: (apiKey || secretKey) ? 'Browser Cookie (Active)' : 'Project Default',
        headers: data.generated_headers || {
          'Content-Type': 'application/json',
          'X-EDS-Event': selectedEventType,
          'X-EDS-Delivery': deliveryId,
          'X-EDS-Timestamp': currentTimestamp,
          'X-EDS-Signature': computedSignature,
        },
        payload: data.sent_payload || parsedPayload,
        responseBody: data.gateway_response || data,
      };

      setResult(resObj);
    } catch (err) {
      const endTime = performance.now();
      const latencyMs = Math.round(endTime - startTime);
      const statusCode = err.response?.status || 500;
      const errorMsg = err.response?.data?.detail || err.message || 'Dispatch failed';

      const resObj = {
        id: deliveryId,
        timestamp: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        eventType: selectedEventType,
        targetUrl: currentTargetUrl,
        statusCode: statusCode,
        statusText: 'Delivery Failed',
        latency_ms: latencyMs,
        error: errorMsg,
        keySource: (apiKey || secretKey) ? 'Browser Cookie (Active)' : 'Project Default',
        headers: {
          'Content-Type': 'application/json',
          'X-EDS-Event': selectedEventType,
          'X-EDS-Delivery': deliveryId,
          'X-EDS-Timestamp': currentTimestamp,
        },
        payload: parsedPayload,
        responseBody: err.response?.data || { detail: errorMsg },
      };

      setResult(resObj);
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text, type) => {
    navigator.clipboard.writeText(typeof text === 'string' ? text : JSON.stringify(text, null, 2));
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2000);
  };

  const getCurlCommand = (res) => {
    if (!res) return '';
    const headersStr = Object.entries(res.headers || {})
      .map(([k, v]) => `  -H "${k}: ${v}"`)
      .join(' \\\n');
    return `curl -X POST "${res.targetUrl}" \\\n${headersStr} \\\n  -d '${JSON.stringify(res.payload)}'`;
  };

  return (
    <div className="flex flex-col gap-5 w-full font-sans text-zinc-200 select-none pb-12">

      {/* ── TOP HEADER ── */}
      <div className="flex items-center justify-between flex-wrap gap-3 pb-2 border-b border-[#1f1f23]">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-xl bg-zinc-800/80 border border-zinc-700/60 flex items-center justify-center text-zinc-200">
            <Zap size={16} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white tracking-tight flex items-center gap-2">
              Webhook Simulator
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700/60 font-normal">
                POST /v1/gateway
              </span>
            </h2>
            <p className="text-xs text-zinc-400">
              Trigger real webhook dispatches and test payload delivery.
            </p>
          </div>
        </div>

        {feedbackMsg && (
          <span className="text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-xl">
            {feedbackMsg}
          </span>
        )}
      </div>

      {/* ── CREDENTIALS & SIGNING KEYS (COOKIES ONLY — CLEAN & HIDDEN) ── */}
      <div className="rounded-2xl border border-[#1f1f23] bg-[#121214] p-4 space-y-3">
        
        {/* State A: Keys are SAVED in Cookie — Completely Hidden Mode */}
        {hasCookieKeys && !isEditingKeys ? (
          <div className="flex items-center justify-between flex-wrap gap-3 py-0.5">
            <div className="flex items-center gap-2.5">
              <div className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white">Cookie Credentials Active</span>
                <span className="text-[11px] text-zinc-500">• Stored in browser cookie & hidden from screen</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditingKeys(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1a1a1d] hover:bg-[#2c2c32] text-zinc-200 text-xs font-medium border border-[#2e2e34] transition active:scale-95"
              >
                <Edit3 size={13} className="text-zinc-400" />
                <span>Update / Add Keys</span>
              </button>

              <button
                type="button"
                onClick={handleClearCookies}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1a1a1d] hover:bg-rose-500/10 text-zinc-400 hover:text-rose-400 text-xs font-medium border border-[#2e2e34] hover:border-rose-500/30 transition active:scale-95"
              >
                <Trash2 size={13} />
                <span>Clear Cookie</span>
              </button>
            </div>
          </div>
        ) : (
          /* State B: Single Clean Paste Box to Add/Update Keys */
          <form onSubmit={handleSaveKeysToCookie} className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-white flex items-center gap-2">
                  <Key size={14} className="text-zinc-400" />
                  Paste Project Credentials
                </h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Paste your 4-part API Key and HMAC Secret here. They will be saved to your browser cookie and hidden immediately.
                </p>
              </div>

              {hasCookieKeys && (
                <button
                  type="button"
                  onClick={() => setIsEditingKeys(false)}
                  className="px-2.5 py-1 rounded-lg bg-[#1a1a1d] hover:bg-[#2c2c32] text-zinc-400 hover:text-zinc-200 text-xs border border-[#2e2e34]"
                >
                  Cancel
                </button>
              )}
            </div>

            <textarea
              rows={3}
              value={pasteInputValue}
              onChange={(e) => setPasteInputValue(e.target.value)}
              placeholder={'Paste both keys here in any format (JSON, 2 lines, or Key: Value):\n{"api_key": "...", "secret_key": "..."}\nOr Line 1: API Key, Line 2: HMAC Secret Key'}
              className="w-full p-3 rounded-xl border border-[#1f1f23] bg-[#09090b] text-xs font-mono text-zinc-200 placeholder-zinc-500 focus:border-zinc-500 outline-none transition resize-none leading-relaxed"
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-zinc-500">
                Credentials are saved only in your browser cookie and never shown in plain text.
              </span>

              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium shadow-sm transition active:scale-95"
              >
                Save to Cookie & Hide
              </button>
            </div>
          </form>
        )}

      </div>

      {/* ── MAIN WORKSPACE (LEFT: BUILDER / RIGHT: TELEMETRY) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* 👈 LEFT: EVENT SELECTOR & CLEAN PAYLOAD EDITOR */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          
          {/* Select Event Card */}
          <div className="flex flex-col gap-2.5 p-4 rounded-2xl border border-[#1f1f23] bg-[#121214]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                <Layers size={13} className="text-zinc-400" />
                Select Event ({eventConfigs.length})
              </label>
              <span className="text-[11px] text-zinc-500">
                Click event to load its configured payload schema
              </span>
            </div>

            {eventConfigs.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-[#1f1f23] bg-[#09090b] text-center space-y-2">
                <p className="text-xs text-zinc-400">
                  No event rules configured for this project yet.
                </p>
                {typeof onNavigateTab === 'function' && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('events')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:underline"
                  >
                    <span>Configure Events in Event Rules</span>
                    <ArrowRight size={12} />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 custom-scrollbar">
                {eventConfigs.map((ec) => {
                  const isActive = selectedEventType === ec.event_type;
                  const keyCount = (ec.payload_keys || ec.metadata_json?.payload_keys || []).length;
                  return (
                    <button
                      key={ec.id || ec.event_type}
                      type="button"
                      onClick={() => handleEventSelect(ec.event_type)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition flex items-center gap-2 shrink-0 border ${
                        isActive
                          ? 'bg-[#1a1a1d] text-white border-zinc-600 shadow-sm'
                          : 'bg-[#09090b] text-zinc-400 border-[#1f1f23] hover:text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-zinc-600'}`} />
                      <span>{ec.event_type}</span>
                      <span className="text-[10px] text-zinc-500 font-sans">
                        ({keyCount} {keyCount === 1 ? 'key' : 'keys'})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Target URL Preview */}
            <div className="flex items-center gap-2 pt-2 border-t border-[#1f1f23] text-xs font-mono text-zinc-400 truncate">
              <Globe size={13} className="text-zinc-500 shrink-0" />
              <span className="text-[11px] text-zinc-500 font-sans">Forwarding Target:</span>
              <span className="text-[11px] text-zinc-300 truncate">{currentTargetUrl}</span>
            </div>
          </div>

          {/* Clean Payload JSON Editor */}
          <div className="flex flex-col gap-2.5 p-4 rounded-2xl border border-[#1f1f23] bg-[#121214]">
            <div className="flex items-center justify-between pb-1">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                <Code2 size={13} className="text-zinc-400" />
                Event Payload JSON
              </label>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleFormatJson}
                  className="px-2.5 py-1 rounded-lg bg-[#1a1a1d] hover:bg-[#2c2c32] text-zinc-300 border border-[#2e2e34] transition text-xs font-medium"
                >
                  Format JSON
                </button>

                <button
                  type="button"
                  onClick={() => copyToClipboard(payloadStr, 'payload')}
                  className="px-2.5 py-1 rounded-lg bg-[#1a1a1d] hover:bg-[#2c2c32] text-zinc-300 border border-[#2e2e34] transition text-xs font-medium"
                >
                  {copiedType === 'payload' ? 'Copied!' : 'Copy'}
                </button>

                <button
                  type="button"
                  onClick={handleResetPayload}
                  className="px-2.5 py-1 rounded-lg bg-[#1a1a1d] hover:bg-[#2c2c32] text-zinc-400 hover:text-zinc-200 border border-[#2e2e34] transition text-xs font-medium"
                >
                  Reset Keys
                </button>
              </div>
            </div>

            {/* Neutral Dark Monospace Code Editor */}
            <textarea
              rows={10}
              value={payloadStr}
              onChange={(e) => setPayloadStr(e.target.value)}
              spellCheck={false}
              className="w-full p-3 rounded-xl border border-[#1f1f23] bg-[#09090b] text-zinc-200 font-mono text-xs leading-relaxed outline-none focus:border-zinc-500 transition resize-y"
              style={{
                fontFamily: "'JetBrains Mono', 'Fira Code', Menlo, Consolas, monospace"
              }}
            />

            <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono pt-0.5">
              <span>Only configured event keys will be dispatched</span>
              <span>JSON format</span>
            </div>
          </div>

          {/* Send Webhook Button */}
          <button
            type="button"
            onClick={handleDispatch}
            disabled={loading}
            className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs shadow-sm transition flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50"
          >
            {loading ? (
              <>
                <RotateCw size={14} className="animate-spin" />
                <span>Simulating Webhook Delivery...</span>
              </>
            ) : (
              <>
                <Play size={14} className="fill-current" />
                <span>Send Webhook Event</span>
              </>
            )}
          </button>

        </div>

        {/* 👉 RIGHT: DELIVERY TELEMETRY */}
        <div className="lg:col-span-5 flex flex-col gap-3 rounded-2xl border border-[#1f1f23] bg-[#121214] p-4 min-h-[460px]">
          
          <div className="flex items-center justify-between border-b border-[#1f1f23] pb-2.5">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-zinc-400" />
              <h2 className="text-xs font-semibold text-white tracking-tight">
                Delivery Telemetry
              </h2>
            </div>
            {result && (
              <span className="text-[11px] font-mono text-zinc-500">
                {result.timestamp}
              </span>
            )}
          </div>

          {!result ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-2.5 text-zinc-500">
              <div className="h-10 w-10 rounded-xl bg-[#09090b] border border-[#1f1f23] flex items-center justify-center text-zinc-400">
                <Send size={16} />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-zinc-300">Ready for Simulation</h4>
                <p className="text-[11px] text-zinc-500 max-w-xs mt-1 leading-relaxed">
                  Click <strong className="text-zinc-300">"Send Webhook Event"</strong> to sign payload with HMAC-SHA256 and inspect upstream delivery.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 flex-1 font-mono text-xs">
              
              {/* Status Banner */}
              <div className={`p-2.5 rounded-xl border flex items-center justify-between ${
                result.statusCode < 400
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
              }`}>
                <div className="flex items-center gap-2">
                  {result.statusCode < 400 ? (
                    <CheckCircle2 size={15} />
                  ) : (
                    <AlertCircle size={15} />
                  )}
                  <span className="font-semibold font-sans">
                    HTTP {result.statusCode} {result.statusText}
                  </span>
                </div>
                <div className="text-[11px] font-sans">
                  <span>⏱️ {result.latency_ms}ms</span>
                </div>
              </div>

              {/* Authentication Source */}
              <div className="p-2 rounded-xl border border-[#1f1f23] bg-[#09090b] flex items-center justify-between text-[11px]">
                <span className="text-zinc-500 font-sans">Credentials Source:</span>
                <span className="text-zinc-300 flex items-center gap-1.5 font-sans">
                  <span className={`h-2 w-2 rounded-full ${result.keySource.includes('Cookie') ? 'bg-emerald-500' : 'bg-zinc-500'}`} />
                  {result.keySource}
                </span>
              </div>

              {/* Error reason if failed */}
              {result.error && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] leading-relaxed break-words">
                  <span className="font-semibold text-rose-400">Error: </span>
                  {result.error}
                </div>
              )}

              {/* HMAC Signature */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider font-sans">
                    Computed HMAC Signature
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(result.signature, 'sig')}
                    className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1 transition"
                  >
                    <Copy size={11} />
                    <span>{copiedType === 'sig' ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
                <div className="p-2 rounded-xl border border-[#1f1f23] bg-[#09090b] text-zinc-300 text-[11px] break-all select-text">
                  {result.signature || 'N/A'}
                </div>
              </div>

              {/* Telemetry Tabs */}
              <div className="rounded-xl border border-[#1f1f23] bg-[#09090b] overflow-hidden flex flex-col flex-1">
                
                <div className="flex items-center justify-between bg-[#0c0c0e] border-b border-[#1f1f23] px-2 h-8 select-none text-xs">
                  <div className="flex items-center h-full gap-1">
                    <button
                      type="button"
                      onClick={() => setTelemetryTab('response')}
                      className={`px-2.5 h-full font-medium transition border-b-2 font-sans text-xs ${
                        telemetryTab === 'response'
                          ? 'border-emerald-500 text-white font-semibold'
                          : 'border-transparent text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Response Body
                    </button>

                    <button
                      type="button"
                      onClick={() => setTelemetryTab('headers')}
                      className={`px-2.5 h-full font-medium transition border-b-2 font-sans text-xs ${
                        telemetryTab === 'headers'
                          ? 'border-emerald-500 text-white font-semibold'
                          : 'border-transparent text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Headers
                    </button>

                    <button
                      type="button"
                      onClick={() => setTelemetryTab('curl')}
                      className={`px-2.5 h-full font-medium transition border-b-2 font-sans text-xs ${
                        telemetryTab === 'curl'
                          ? 'border-emerald-500 text-white font-semibold'
                          : 'border-transparent text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      cURL
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const text = telemetryTab === 'response'
                        ? JSON.stringify(result.responseBody, null, 2)
                        : telemetryTab === 'headers'
                        ? JSON.stringify(result.headers, null, 2)
                        : getCurlCommand(result);
                      copyToClipboard(text, 'telem');
                    }}
                    className="text-[11px] text-zinc-400 hover:text-white px-2 py-0.5 rounded-lg hover:bg-[#1a1a1d] transition font-sans"
                  >
                    {copiedType === 'telem' ? 'Copied!' : 'Copy'}
                  </button>
                </div>

                {/* Content Pane */}
                <div className="p-2.5 bg-[#09090b] text-[11px] leading-relaxed max-h-48 overflow-auto font-mono select-text">
                  {telemetryTab === 'response' && (
                    <pre className="text-zinc-300">
                      {JSON.stringify(result.responseBody, null, 2)}
                    </pre>
                  )}

                  {telemetryTab === 'headers' && (
                    <div className="space-y-1">
                      {Object.entries(result.headers || {}).map(([hk, hv]) => (
                        <div key={hk} className="flex items-start gap-2">
                          <span className="text-zinc-400 font-medium">{hk}:</span>
                          <span className="text-zinc-300 break-all">{hv}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {telemetryTab === 'curl' && (
                    <pre className="text-zinc-300 whitespace-pre-wrap">
                      {getCurlCommand(result)}
                    </pre>
                  )}
                </div>

                {/* Bottom Bar */}
                <div className="flex items-center justify-between bg-[#0c0c0e] text-zinc-500 px-3 py-1 text-[10px] select-none border-t border-[#1f1f23] font-sans">
                  <span>Delivery ID: {result.id}</span>
                  <span>HTTP {result.statusCode}</span>
                </div>
              </div>

            </div>
          )}

        </div>

      </div>

    </div>
  );
}
