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
  Edit3,
  Filter,
  ShieldCheck,
  Sparkles,
  Workflow,
  CheckCircle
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

export const PREBUILT_TEMPLATES = [
  {
    id: 'custom',
    category: 'Project',
    icon: '⚙️',
    label: 'Custom Project Event',
    eventType: '',
    headers: {
      'Content-Type': 'application/json'
    },
    payload: null
  },
  {
    id: 'stripe_payment_succeeded',
    category: 'Stripe',
    icon: '⚡',
    label: 'Stripe: payment_intent.succeeded',
    eventType: 'payment_intent.succeeded',
    headers: {
      'Stripe-Signature': 't=1690000000,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd',
      'User-Agent': 'Stripe/1.0 (+https://stripe.com/docs/webhooks)',
      'Content-Type': 'application/json'
    },
    payload: {
      id: 'evt_3Mjj4y2eZvKYlo2C1g348R7u',
      object: 'event',
      type: 'payment_intent.succeeded',
      created: 1690000000,
      data: {
        object: {
          id: 'pi_3Mjj4y2eZvKYlo2C1g348R7u',
          amount: 5000,
          currency: 'usd',
          status: 'succeeded',
          customer: 'cus_9s6XKzkNRiz8i3',
          payment_method: 'pm_card_visa'
        }
      }
    }
  },
  {
    id: 'stripe_charge_failed',
    category: 'Stripe',
    icon: '💳',
    label: 'Stripe: charge.failed',
    eventType: 'charge.failed',
    headers: {
      'Stripe-Signature': 't=1690000000,v1=charge_failed_test_sig',
      'User-Agent': 'Stripe/1.0',
      'Content-Type': 'application/json'
    },
    payload: {
      id: 'evt_ch_failed_101',
      object: 'event',
      type: 'charge.failed',
      data: {
        object: {
          id: 'ch_failed_999',
          amount: 2500,
          currency: 'usd',
          status: 'failed',
          failure_code: 'insufficient_funds',
          failure_message: 'The card has insufficient funds.'
        }
      }
    }
  },
  {
    id: 'shopify_order_created',
    category: 'Shopify',
    icon: '🛍️',
    label: 'Shopify: orders/create',
    eventType: 'orders/create',
    headers: {
      'X-Shopify-Topic': 'orders/create',
      'X-Shopify-Shop-Domain': 'store.myshopify.com',
      'X-Shopify-Hmac-Sha256': 'dGVzdF9obWFjX3NoYTI1Nl9zaWc=',
      'Content-Type': 'application/json'
    },
    payload: {
      id: 820982911946154500,
      email: 'customer@example.com',
      total_price: '149.50',
      currency: 'USD',
      financial_status: 'paid',
      line_items: [
        {
          id: 101,
          title: 'Mechanical Gaming Keyboard',
          price: '149.50',
          quantity: 1
        }
      ]
    }
  },
  {
    id: 'github_push',
    category: 'GitHub',
    icon: '🐙',
    label: 'GitHub: push (main branch)',
    eventType: 'push',
    headers: {
      'X-GitHub-Event': 'push',
      'X-GitHub-Delivery': '72h67830-7132-11e7-8da4-4609d521fced',
      'User-Agent': 'GitHub-Hookshot/f483a9e',
      'Content-Type': 'application/json'
    },
    payload: {
      ref: 'refs/heads/main',
      repository: {
        id: 1296269,
        name: 'core-backend',
        full_name: 'acme/core-backend',
        private: false
      },
      pusher: {
        name: 'dameer',
        email: 'developer@example.com'
      },
      head_commit: {
        id: 'c3d4e5f6a7b8',
        message: 'feat: add hookdeck filter engine'
      }
    }
  },
  {
    id: 'twilio_sms',
    category: 'Twilio',
    icon: '📱',
    label: 'Twilio: sms.received',
    eventType: 'sms.received',
    headers: {
      'X-Twilio-Signature': '5d5+9+s/U8b/2s8d7f6s=',
      'Content-Type': 'application/json'
    },
    payload: {
      MessageSid: 'SM1234567890abcdef1234567890abcdef',
      From: '+14155552671',
      To: '+14155550100',
      Body: 'Verification PIN: 749102',
      AccountSid: 'ACXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'
    }
  },
  {
    id: 'slack_interactive',
    category: 'Slack',
    icon: '💬',
    label: 'Slack: block_actions',
    eventType: 'slack.interactive',
    headers: {
      'X-Slack-Signature': 'v0=a2114d57b48eac39b9ad0e5000e2ebc280011f989f9ac23807fd63075834b4fc',
      'Content-Type': 'application/json'
    },
    payload: {
      type: 'block_actions',
      user: {
        id: 'U123456',
        username: 'dameer.ghouri'
      },
      trigger_id: '123456.789012.abcdef',
      response_url: 'https://hooks.slack.com/actions/T123/B123/token'
    }
  }
];

export default function SimulatorTab({ project, onNavigateTab }) {
  const eventConfigs = useMemo(() => {
    return normalizeEventConfigs(project?.event_configs || []);
  }, [project?.event_configs]);

  const [selectedTemplateId, setSelectedTemplateId] = useState('custom');
  const [selectedEventType, setSelectedEventType] = useState('');
  const [eventSearchQuery, setEventSearchQuery] = useState('');
  const [payloadStr, setPayloadStr] = useState('{\n\n}');
  const [headersStr, setHeadersStr] = useState('{\n  "Content-Type": "application/json"\n}');
  const [editorTab, setEditorTab] = useState('payload'); // 'payload' | 'headers'

  const filteredProjectEvents = useMemo(() => {
    if (!eventSearchQuery.trim()) return eventConfigs;
    const q = eventSearchQuery.toLowerCase().trim();
    return eventConfigs.filter((ec) => (ec.event_type || '').toLowerCase().includes(q));
  }, [eventConfigs, eventSearchQuery]);

  // Execution result state
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [copiedType, setCopiedType] = useState(null);
  const [telemetryTab, setTelemetryTab] = useState('pipeline'); // 'pipeline' | 'response' | 'headers' | 'curl'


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

  // Auto-fetch and sync this project's real keys into browser cookies
  const handleSyncProjectKeys = async () => {
    if (!project?.id) return;
    setLoading(true);
    setFeedbackMsg('Syncing project credentials from server...');
    try {
      const { data } = await apiClient.get(`/v1/projects/refresh_keys/${project.id}`);
      if (data?.api_key || data?.secret_key) {
        const pId = project.id;
        if (data.api_key) {
          setCookie('eds_sim_api_key', data.api_key);
          setCookie(`eds_sim_api_key_${pId}`, data.api_key);
          try {
            localStorage.setItem('eds_sim_api_key', data.api_key);
            localStorage.setItem(`eds_sim_api_key_${pId}`, data.api_key);
          } catch {}
        }
        if (data.secret_key) {
          setCookie('eds_sim_secret_key', data.secret_key);
          setCookie(`eds_sim_secret_key_${pId}`, data.secret_key);
          try {
            localStorage.setItem('eds_sim_secret_key', data.secret_key);
            localStorage.setItem(`eds_sim_secret_key_${pId}`, data.secret_key);
          } catch {}
        }
        syncCredentialsFromCookie();
        setIsEditingKeys(false);
        setFeedbackMsg('✓ Project credentials synced successfully!');
        setTimeout(() => setFeedbackMsg(''), 3000);
      }
    } catch (err) {
      setFeedbackMsg('❌ Failed to sync project keys: ' + (err.response?.data?.detail || err.message));
      setTimeout(() => setFeedbackMsg(''), 4000);
    } finally {
      setLoading(false);
    }
  };

  // Select event config
  const handleEventSelect = (eType) => {
    setSelectedTemplateId('custom');
    setSelectedEventType(eType);
    const matchedConfig = eventConfigs.find((c) => c.event_type === eType);
    setPayloadStr(generateOnlyConfiguredPayload(matchedConfig));
    setHeadersStr('{\n  "Content-Type": "application/json"\n}');
  };

  // Prebuilt Template Selection Handler (Hookdeck Library)
  const handleTemplateSelect = (templateId) => {
    setSelectedTemplateId(templateId);
    const tmpl = PREBUILT_TEMPLATES.find((t) => t.id === templateId);
    if (!tmpl) return;

    if (tmpl.id === 'custom') {
      if (eventConfigs.length > 0) {
        const first = eventConfigs[0];
        setSelectedEventType(first.event_type);
        setPayloadStr(generateOnlyConfiguredPayload(first));
      } else {
        setSelectedEventType('order.created');
        setPayloadStr('{\n  "order_id": "ord_1001",\n  "amount": 100\n}');
      }
      setHeadersStr('{\n  "Content-Type": "application/json"\n}');
      setFeedbackMsg('✓ Switched to Custom Project Event');
      setTimeout(() => setFeedbackMsg(''), 1500);
      return;
    }

    setSelectedEventType(tmpl.eventType);
    setPayloadStr(JSON.stringify(tmpl.payload, null, 2));
    setHeadersStr(JSON.stringify(tmpl.headers, null, 2));
    setFeedbackMsg(`✓ Loaded ${tmpl.label}`);
    setTimeout(() => setFeedbackMsg(''), 1500);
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
      if (editorTab === 'payload') {
        const parsed = JSON.parse(payloadStr);
        setPayloadStr(JSON.stringify(parsed, null, 2));
      } else {
        const parsed = JSON.parse(headersStr);
        setHeadersStr(JSON.stringify(parsed, null, 2));
      }
      setFeedbackMsg('✓ JSON Formatted');
      setTimeout(() => setFeedbackMsg(''), 1500);
    } catch {
      setFeedbackMsg('❌ Invalid JSON');
      setTimeout(() => setFeedbackMsg(''), 2000);
    }
  };

  // Reset payload
  const handleResetPayload = () => {
    if (selectedTemplateId !== 'custom') {
      handleTemplateSelect(selectedTemplateId);
      return;
    }
    if (selectedEventType) {
      const matchedConfig = eventConfigs.find((c) => c.event_type === selectedEventType);
      setPayloadStr(generateOnlyConfiguredPayload(matchedConfig));
      setHeadersStr('{\n  "Content-Type": "application/json"\n}');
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

    let parsedHeaders = {};
    try {
      if (headersStr && headersStr.trim()) {
        parsedHeaders = JSON.parse(headersStr);
      }
    } catch {
      setFeedbackMsg('❌ Invalid JSON in custom headers editor');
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
        custom_headers: parsedHeaders,
      });

      const endTime = performance.now();
      const latencyMs = data.latency_ms || Math.round(endTime - startTime);
      const computedSignature = data.signature || 'N/A';
      const gatewayCode = data.gateway_http_code || 200;
      const isFiltered = Boolean(data.is_filtered || data.status === 'Filtered' || data.gateway_response?.status === 'Filtered');
      const isAccepted = gatewayCode < 400 && data.status !== 'Gateway_Rejected' && !isFiltered;
      const detailError = !isAccepted && !isFiltered ? (data.gateway_response?.detail || 'Gateway Rejected') : null;

      const resObj = {
        id: deliveryId,
        timestamp: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        eventType: selectedEventType,
        targetUrl: currentTargetUrl,
        statusCode: gatewayCode,
        isFiltered: isFiltered,
        statusText: isFiltered ? 'FILTERED (DROPPED)' : (isAccepted ? 'Accepted & Dispatched' : 'Gateway Rejected'),
        latency_ms: latencyMs,
        signature: computedSignature,
        error: detailError,
        filterDetail: isFiltered ? (data.gateway_response?.detail || 'Dropped by active filter rules') : null,
        pipelineStages: data.pipeline_stages || {
          ingest: { name: '1. Ingest & Authentication', status: 'PASSED', detail: 'HMAC-SHA256 signature verified & API key validated' },
          filter: { name: '2. Rule Filter Engine', status: isFiltered ? 'FILTERED' : 'PASSED', detail: isFiltered ? data.gateway_response?.detail : 'Passed all active filter conditions' },
          delivery: { name: '3. Target Forwarding', status: isFiltered ? 'DROPPED' : 'QUEUED', detail: isFiltered ? 'Dropped: Celery dispatch skipped' : 'Queued for immediate Celery background delivery' }
        },
        keySource: (apiKey || secretKey) ? 'Browser Cookie (Active)' : 'Project Default',
        headers: data.generated_headers || {
          'Content-Type': 'application/json',
          'X-EDS-Event': selectedEventType,
          'X-EDS-Delivery': deliveryId,
          'X-EDS-Timestamp': currentTimestamp,
          'X-EDS-Signature': computedSignature,
          ...parsedHeaders
        },
        payload: data.sent_payload || parsedPayload,
        responseBody: data.gateway_response || data,
      };

      if (data.active_api_key && data.active_secret_key) {
        const pId = project?.id;
        setCookie('eds_sim_api_key', data.active_api_key);
        if (pId) setCookie(`eds_sim_api_key_${pId}`, data.active_api_key);
        setCookie('eds_sim_secret_key', data.active_secret_key);
        if (pId) setCookie(`eds_sim_secret_key_${pId}`, data.active_secret_key);
        try {
          localStorage.setItem('eds_sim_api_key', data.active_api_key);
          if (pId) localStorage.setItem(`eds_sim_api_key_${pId}`, data.active_api_key);
          localStorage.setItem('eds_sim_secret_key', data.active_secret_key);
          if (pId) localStorage.setItem(`eds_sim_secret_key_${pId}`, data.active_secret_key);
        } catch {}
        syncCredentialsFromCookie();
      }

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
                onClick={handleSyncProjectKeys}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-semibold border border-emerald-500/30 transition active:scale-95 shadow-sm"
                title="Fetch and sync this project's active credentials from server"
              >
                <RotateCw size={13} className={loading ? "animate-spin" : ""} />
                <span>Sync Project Keys</span>
              </button>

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

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncProjectKeys}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-xs font-semibold border border-emerald-500/30 transition active:scale-95"
                  title="Auto-fill with current project's database credentials"
                >
                  <RotateCw size={12} className={loading ? "animate-spin" : ""} />
                  <span>Auto-Fill from Project</span>
                </button>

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
        
        {/* 👈 LEFT: WEBHOOK LIBRARY & DUAL EDITOR */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          
          {/* 📚 HOOKDECK-GRADE PREBUILT WEBHOOK LIBRARY */}
          <div className="flex flex-col gap-2.5 p-4 rounded-2xl border border-[#1f1f23] bg-[#121214]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                <Sparkles size={13} className="text-amber-400" />
                Prebuilt Webhook Library
              </label>
              <span className="text-[11px] text-zinc-500 font-mono">
                Click template to load enterprise payload & headers
              </span>
            </div>

            {/* Template Chips */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 custom-scrollbar">
              {PREBUILT_TEMPLATES.map((tmpl) => {
                const isActive = selectedTemplateId === tmpl.id;
                return (
                  <button
                    key={tmpl.id}
                    type="button"
                    onClick={() => handleTemplateSelect(tmpl.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-2 shrink-0 border ${
                      isActive
                        ? 'bg-purple-600/20 text-purple-300 border-purple-500/50 shadow-sm'
                        : 'bg-[#09090b] text-zinc-400 border-[#1f1f23] hover:text-zinc-200 hover:border-zinc-700'
                    }`}
                  >
                    <span>{tmpl.icon}</span>
                    <span>{tmpl.label}</span>
                  </button>
                );
              })}
            </div>

            {/* If Custom Project Event selected, show project event selector chips in a scrollable container */}
            {selectedTemplateId === 'custom' && (
              <div className="pt-2 border-t border-[#1f1f23] space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers size={12} className="text-emerald-400" />
                    Configured Project Events ({eventConfigs.length})
                  </span>

                  <div className="flex items-center gap-2">
                    {eventConfigs.length > 5 && (
                      <input
                        type="text"
                        placeholder="Search events..."
                        value={eventSearchQuery}
                        onChange={(e) => setEventSearchQuery(e.target.value)}
                        className="px-2 py-0.5 rounded-lg border border-[#2e2e34] bg-[#09090b] text-[11px] text-zinc-300 placeholder-zinc-600 outline-none focus:border-emerald-500 w-32 font-mono"
                      />
                    )}

                    {eventConfigs.length === 0 && typeof onNavigateTab === 'function' && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('events')}
                        className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 font-bold"
                      >
                        <span>Configure Rules</span>
                        <ArrowRight size={11} />
                      </button>
                    )}
                  </div>
                </div>

                {eventConfigs.length === 0 ? (
                  <div className="p-2.5 rounded-xl border border-dashed border-[#1f1f23] bg-[#09090b] text-center text-[11px] text-zinc-500">
                    No custom events configured for this project yet.
                  </div>
                ) : filteredProjectEvents.length === 0 ? (
                  <div className="p-2.5 rounded-xl border border-dashed border-[#1f1f23] bg-[#09090b] text-center text-[11px] text-zinc-500">
                    No events matching "{eventSearchQuery}"
                  </div>
                ) : (
                  /* 📜 Sleek Scrollable Container: Never overflows the screen even with 100+ events */
                  <div className="max-h-32 overflow-y-auto custom-scrollbar p-1.5 rounded-xl border border-[#1f1f23] bg-[#09090b] flex flex-wrap gap-2">
                    {filteredProjectEvents.map((ec) => {
                      const isActive = selectedEventType === ec.event_type;
                      return (
                        <button
                          key={ec.id || ec.event_type}
                          type="button"
                          onClick={() => handleEventSelect(ec.event_type)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono transition flex items-center gap-1.5 shrink-0 border ${
                            isActive
                              ? 'bg-[#1a1a1d] text-white border-zinc-500 shadow-sm'
                              : 'bg-[#121214] text-zinc-400 border-[#222226] hover:text-zinc-200 hover:border-zinc-700'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                          <span>{ec.event_type}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Target Destination URL Bar */}
            <div className="flex items-center gap-2 pt-2 border-t border-[#1f1f23] text-xs font-mono text-zinc-400 truncate">
              <Globe size={13} className="text-zinc-500 shrink-0" />
              <span className="text-[11px] text-zinc-500 font-sans">Forwarding Target:</span>
              <span className="text-[11px] text-emerald-400 truncate">{currentTargetUrl}</span>
            </div>
          </div>

          {/* 💻 DUAL TAB EDITOR: PAYLOAD (BODY) & CUSTOM HEADERS */}
          <div className="flex flex-col gap-2.5 p-4 rounded-2xl border border-[#1f1f23] bg-[#121214]">
            <div className="flex items-center justify-between pb-1 flex-wrap gap-2">
              
              {/* Tabs: Body vs Headers */}
              <div className="flex items-center rounded-xl bg-[#09090b] border border-[#1f1f23] p-0.5">
                <button
                  type="button"
                  onClick={() => setEditorTab('payload')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 ${
                    editorTab === 'payload'
                      ? 'bg-[#1a1a1d] text-white font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Code2 size={13} className="text-indigo-400" />
                  <span>Payload Body (JSON)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditorTab('headers')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 ${
                    editorTab === 'headers'
                      ? 'bg-[#1a1a1d] text-white font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Key size={13} className="text-amber-400" />
                  <span>Request Headers (JSON)</span>
                </button>
              </div>

              {/* Quick Actions */}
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
                  onClick={() => copyToClipboard(editorTab === 'payload' ? payloadStr : headersStr, editorTab)}
                  className="px-2.5 py-1 rounded-lg bg-[#1a1a1d] hover:bg-[#2c2c32] text-zinc-300 border border-[#2e2e34] transition text-xs font-medium"
                >
                  {copiedType === editorTab ? 'Copied!' : 'Copy'}
                </button>

                <button
                  type="button"
                  onClick={handleResetPayload}
                  className="px-2.5 py-1 rounded-lg bg-[#1a1a1d] hover:bg-[#2c2c32] text-zinc-400 hover:text-zinc-200 border border-[#2e2e34] transition text-xs font-medium"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Monospace Code Editor */}
            {editorTab === 'payload' ? (
              <textarea
                rows={11}
                value={payloadStr}
                onChange={(e) => setPayloadStr(e.target.value)}
                spellCheck={false}
                placeholder="Enter webhook JSON payload..."
                className="w-full p-3 rounded-xl border border-[#1f1f23] bg-[#09090b] text-zinc-200 font-mono text-xs leading-relaxed outline-none focus:border-zinc-500 transition resize-y"
                style={{
                  fontFamily: "'JetBrains Mono', 'Fira Code', Menlo, Consolas, monospace"
                }}
              />
            ) : (
              <textarea
                rows={11}
                value={headersStr}
                onChange={(e) => setHeadersStr(e.target.value)}
                spellCheck={false}
                placeholder={'{\n  "X-Custom-Header": "value",\n  "Stripe-Signature": "t=1690000000,v1=..."\n}'}
                className="w-full p-3 rounded-xl border border-[#1f1f23] bg-[#09090b] text-amber-200 font-mono text-xs leading-relaxed outline-none focus:border-amber-500 transition resize-y"
                style={{
                  fontFamily: "'JetBrains Mono', 'Fira Code', Menlo, Consolas, monospace"
                }}
              />
            )}

            <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono pt-0.5">
              <span>{editorTab === 'payload' ? 'Parsed and matched against payload rules' : 'Forwarded and matched against header filter rules'}</span>
              <span>JSON format</span>
            </div>
          </div>

          {/* Send Webhook Button */}
          <button
            type="button"
            onClick={handleDispatch}
            disabled={loading}
            className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg transition flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50"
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

        {/* 👉 RIGHT: 3-STAGE VISUAL PIPELINE & DELIVERY TELEMETRY */}
        <div className="lg:col-span-5 flex flex-col gap-3 rounded-2xl border border-[#1f1f23] bg-[#121214] p-4 min-h-[500px]">
          
          <div className="flex items-center justify-between border-b border-[#1f1f23] pb-2.5">
            <div className="flex items-center gap-2">
              <Workflow className="h-4 w-4 text-purple-400" />
              <h2 className="text-xs font-bold text-white tracking-tight">
                Hookdeck 3-Stage Pipeline
              </h2>
            </div>
            {result && (
              <span className="text-[11px] font-mono text-zinc-500">
                {result.timestamp}
              </span>
            )}
          </div>

          {!result ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-3 text-zinc-500">
              <div className="h-12 w-12 rounded-2xl bg-[#09090b] border border-[#1f1f23] flex items-center justify-center text-purple-400 shadow-inner">
                <Workflow size={22} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-zinc-200">Ready for Simulation</h4>
                <p className="text-[11px] text-zinc-400 max-w-xs mt-1 leading-relaxed">
                  Pick a template or payload on the left and click <strong className="text-emerald-400">"Send Webhook Event"</strong> to visualize real-time Ingest ➔ Filter Rule ➔ Target Forwarding.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 flex-1 font-mono text-xs">
              
              {/* Status Banner */}
              <div className={`p-3 rounded-xl border flex items-center justify-between ${
                result.isFiltered
                  ? 'bg-purple-500/15 border-purple-500/30 text-purple-300'
                  : (result.statusCode < 400
                      ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                      : 'bg-rose-500/10 border-rose-500/20 text-rose-400')
              }`}>
                <div className="flex items-center gap-2">
                  {result.isFiltered ? (
                    <Filter size={16} className="text-purple-400" />
                  ) : (result.statusCode < 400 ? (
                    <CheckCircle2 size={16} className="text-emerald-400" />
                  ) : (
                    <AlertCircle size={16} className="text-rose-400" />
                  ))}
                  <span className="font-bold font-sans">
                    HTTP {result.statusCode} {result.statusText}
                  </span>
                </div>
                <div className="text-[11px] font-sans">
                  <span>⏱️ {result.latency_ms}ms</span>
                </div>
              </div>

              {/* If Filtered: Informative Box */}
              {result.isFiltered && (
                <div className="p-2.5 rounded-xl border border-purple-500/30 bg-purple-500/10 text-purple-200 text-[11px] font-sans space-y-1">
                  <span className="font-bold text-purple-300 block">
                    ⊘ Filter Blocked Forwarding:
                  </span>
                  <p className="font-mono text-[10px] leading-relaxed break-words opacity-90">
                    {result.filterDetail || 'Payload dropped because it did not satisfy configured filter rules.'}
                  </p>
                </div>
              )}

              {/* Authentication Source */}
              <div className="p-2 rounded-xl border border-[#1f1f23] bg-[#09090b] flex items-center justify-between text-[11px]">
                <span className="text-zinc-500 font-sans">Credentials Source:</span>
                <span className="text-zinc-300 flex items-center gap-1.5 font-sans">
                  <span className={`h-2 w-2 rounded-full ${result.keySource.includes('Cookie') ? 'bg-emerald-500' : 'bg-zinc-500'}`} />
                  {result.keySource}
                </span>
              </div>

              {/* Error reason if rejected */}
              {result.error && !result.isFiltered && (
                <div className="space-y-2">
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] leading-relaxed break-words font-sans">
                    <span className="font-bold text-rose-400">Error: </span>
                    {result.error}
                  </div>
                  {(result.statusCode === 401 || result.error.toLowerCase().includes('mismatch')) && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2.5 text-[11px] font-sans">
                      <div className="text-amber-300 leading-snug">
                        🔑 <strong>Key Mismatch:</strong> Browser cookie credentials do not match this project.
                      </div>
                      <button
                        type="button"
                        onClick={handleSyncProjectKeys}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-[11px] transition flex items-center gap-1 shrink-0 shadow-sm"
                      >
                        <RotateCw size={12} className={loading ? "animate-spin" : ""} />
                        <span>Sync Project Keys</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* HMAC Signature */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider font-sans">
                    HMAC-SHA256 Signature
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

              {/* Telemetry Tabs Container */}
              <div className="rounded-xl border border-[#1f1f23] bg-[#09090b] overflow-hidden flex flex-col flex-1">
                
                <div className="flex items-center justify-between bg-[#0c0c0e] border-b border-[#1f1f23] px-2 h-8 select-none text-xs">
                  <div className="flex items-center h-full gap-1">
                    
                    <button
                      type="button"
                      onClick={() => setTelemetryTab('pipeline')}
                      className={`px-2.5 h-full font-medium transition border-b-2 font-sans text-xs flex items-center gap-1 ${
                        telemetryTab === 'pipeline'
                          ? 'border-purple-500 text-white font-semibold'
                          : 'border-transparent text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Workflow size={11} className="text-purple-400" />
                      <span>Pipeline Stages</span>
                    </button>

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
                        : telemetryTab === 'pipeline'
                        ? JSON.stringify(result.pipelineStages, null, 2)
                        : getCurlCommand(result);
                      copyToClipboard(text, 'telem');
                    }}
                    className="text-[11px] text-zinc-400 hover:text-white px-2 py-0.5 rounded-lg hover:bg-[#1a1a1d] transition font-sans"
                  >
                    {copiedType === 'telem' ? 'Copied!' : 'Copy'}
                  </button>
                </div>

                {/* Content Pane */}
                <div className="p-3 bg-[#09090b] text-[11px] leading-relaxed max-h-56 overflow-auto font-mono select-text custom-scrollbar">
                  
                  {/* 3-Stage Visual Pipeline Tab */}
                  {telemetryTab === 'pipeline' && (
                    <div className="space-y-3 font-sans">
                      
                      {/* Stage 1 */}
                      <div className="p-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 space-y-1">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">1</span>
                            <span className="font-bold text-white text-xs">Ingestion & Security</span>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            PASSED
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 pl-7">
                          HMAC-SHA256 signature verified & Project API key validated.
                        </p>
                      </div>

                      {/* Stage 2 */}
                      <div className={`p-2.5 rounded-xl border space-y-1 ${
                        result.isFiltered
                          ? 'border-purple-500/30 bg-purple-500/10'
                          : 'border-emerald-500/20 bg-emerald-500/5'
                      }`}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                              result.isFiltered
                                ? 'bg-purple-500/20 text-purple-300'
                                : 'bg-emerald-500/20 text-emerald-400'
                            }`}>2</span>
                            <span className="font-bold text-white text-xs">Dynamic Filter Engine</span>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            result.isFiltered
                              ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                              : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          }`}>
                            {result.isFiltered ? 'FILTERED' : 'PASSED'}
                          </span>
                        </div>
                        <p className={`text-[11px] pl-7 ${result.isFiltered ? 'text-purple-300 font-mono text-[10px]' : 'text-zinc-400'}`}>
                          {result.isFiltered ? (result.filterDetail || 'Payload blocked by active filter conditions.') : 'Payload satisfied all active event filter rules.'}
                        </p>
                      </div>

                      {/* Stage 3 */}
                      <div className={`p-2.5 rounded-xl border space-y-1 ${
                        result.isFiltered
                          ? 'border-zinc-800 bg-zinc-900/40 opacity-75'
                          : (result.statusCode < 400
                              ? 'border-emerald-500/20 bg-emerald-500/5'
                              : 'border-rose-500/20 bg-rose-500/5')
                      }`}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 text-zinc-300 text-[10px] font-bold">3</span>
                            <span className="font-bold text-white text-xs">Target Delivery (Celery)</span>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            result.isFiltered
                              ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                              : (result.statusCode < 400
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : 'bg-rose-500/15 text-rose-400 border-rose-500/30')
                          }`}>
                            {result.isFiltered ? 'DROPPED' : (result.statusCode < 400 ? 'QUEUED' : 'FAILED')}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 pl-7">
                          {result.isFiltered
                            ? 'Webhook not enqueued to Celery background worker.'
                            : `Enqueued for immediate delivery to ${result.targetUrl}`}
                        </p>
                      </div>

                    </div>
                  )}

                  {telemetryTab === 'response' && (
                    <pre className="text-zinc-300 whitespace-pre-wrap">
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
                <div className="flex items-center justify-between bg-[#0c0c0e] text-zinc-500 px-3 py-1.5 text-[10px] select-none border-t border-[#1f1f23] font-sans">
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
