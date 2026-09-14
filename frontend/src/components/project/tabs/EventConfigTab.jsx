import React, { useState, useEffect, useMemo } from 'react';
import { 
  Sliders, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  AlertTriangle, 
  X, 
  RefreshCw, 
  Globe, 
  Code2, 
  Key, 
  Copy, 
  Check, 
  Eye, 
  EyeOff, 
  Edit3,
  ArrowRight,
  Send,
  FileJson,
  Filter,
  FlaskConical,
  Play,
  Sparkles,
  CheckCircle,
  XCircle,
  ChevronDown,
  ChevronUp,
  Layers,
  Search,
  Database,
  Tag,
  Radio,
  ExternalLink,
  Clock,
  RotateCcw,
  ShieldAlert,
  Code
} from 'lucide-react';
import apiClient from '@/api/client';
import { API_ENDPOINTS } from '@/utils/constants';
import { normalizeEventConfigs } from '@/utils/eventConfigUtils';

/**
 * Standard provider sample schemas for instant fallback discovery & autocomplete
 */
const PROVIDER_SAMPLE_KEYS = {
  GITHUB: [
    { key: 'ref', label: 'Branch / Ref (e.g. refs/heads/main)', type: 'string' },
    { key: 'repository.name', label: 'Repository Name', type: 'string' },
    { key: 'repository.full_name', label: 'Repository Full Name', type: 'string' },
    { key: 'pusher.name', label: 'Pusher Username', type: 'string' },
    { key: 'pusher.email', label: 'Pusher Email', type: 'string' },
    { key: 'head_commit.id', label: 'Head Commit SHA', type: 'string' },
    { key: 'head_commit.message', label: 'Commit Message', type: 'string' },
    { key: 'head_commit.author.name', label: 'Commit Author Name', type: 'string' },
    { key: 'head_commit.author.email', label: 'Commit Author Email', type: 'string' },
    { key: 'action', label: 'Action (e.g. opened, closed)', type: 'string' },
  ],
  STRIPE: [
    { key: 'type', label: 'Event Type (e.g. payment_intent.succeeded)', type: 'string' },
    { key: 'data.object.id', label: 'Object ID (e.g. pi_123)', type: 'string' },
    { key: 'data.object.amount', label: 'Amount (in cents)', type: 'number' },
    { key: 'data.object.currency', label: 'Currency (usd, eur)', type: 'string' },
    { key: 'data.object.status', label: 'Status (succeeded, failed)', type: 'string' },
    { key: 'data.object.customer', label: 'Customer ID', type: 'string' },
    { key: 'data.object.failure_code', label: 'Failure Code', type: 'string' },
  ],
  SHOPIFY: [
    { key: 'id', label: 'Order ID', type: 'number' },
    { key: 'email', label: 'Customer Email', type: 'string' },
    { key: 'total_price', label: 'Total Price', type: 'string' },
    { key: 'currency', label: 'Currency', type: 'string' },
    { key: 'financial_status', label: 'Financial Status (paid, pending)', type: 'string' },
    { key: 'line_items.0.title', label: 'First Item Title', type: 'string' },
  ],
  TWILIO: [
    { key: 'MessageSid', label: 'Message SID', type: 'string' },
    { key: 'From', label: 'Sender Phone Number', type: 'string' },
    { key: 'To', label: 'Recipient Phone Number', type: 'string' },
    { key: 'Body', label: 'SMS Body Text', type: 'string' },
    { key: 'AccountSid', label: 'Account SID', type: 'string' },
  ],
  SLACK: [
    { key: 'type', label: 'Interactive Block Type', type: 'string' },
    { key: 'user.id', label: 'User ID', type: 'string' },
    { key: 'user.username', label: 'Username', type: 'string' },
    { key: 'trigger_id', label: 'Trigger ID', type: 'string' },
    { key: 'response_url', label: 'Response URL', type: 'string' },
  ],
  GENERIC: [
    { key: 'event', label: 'Event Name', type: 'string' },
    { key: 'order_id', label: 'Order ID', type: 'string' },
    { key: 'amount', label: 'Amount', type: 'number' },
    { key: 'status', label: 'Status (active, completed)', type: 'string' },
    { key: 'customer.email', label: 'Customer Email', type: 'string' },
    { key: 'customer.id', label: 'Customer ID', type: 'string' },
  ]
};

const PROVIDER_EVENT_SUGGESTIONS = {
  GITHUB: ['push', 'pull_request', 'issues', 'release', 'ping', '*'],
  STRIPE: ['payment_intent.succeeded', 'charge.failed', 'customer.subscription.created', 'invoice.paid', '*'],
  SHOPIFY: ['orders/create', 'orders/paid', 'products/update', 'customers/create', '*'],
  TWILIO: ['sms.received', 'call.completed', '*'],
  SLACK: ['app_mention', 'message.channels', '*'],
  PADDLE: ['subscription.created', 'payment.succeeded', '*'],
  SENDGRID: ['delivered', 'opened', 'clicked', 'bounced', '*'],
  GENERIC: ['webhook.received', 'custom.event', '*'],
};

/**
 * Extract dot-notated paths from an arbitrary JSON object.
 */
function extractKeysFromObject(obj, prefix = '') {
  let keys = [];
  if (!obj || typeof obj !== 'object') return keys;

  for (const [k, v] of Object.entries(obj)) {
    const fullPath = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0) {
      keys = keys.concat(extractKeysFromObject(v, fullPath));
    } else {
      keys.push({
        key: fullPath,
        label: fullPath,
        type: Array.isArray(v) ? 'array' : typeof v
      });
    }
  }
  return keys;
}

export default function EventConfigTab({ project, onRefresh }) {
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [copiedUrlKey, setCopiedUrlKey] = useState(null);
  const [inboundHubOpen, setInboundHubOpen] = useState(false);

  const handleCopyUrl = async (e, key, url) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrlKey(key);
      setTimeout(() => setCopiedUrlKey(null), 2000);
    } catch (err) {
      console.error('Clipboard copy failed:', err);
    }
  };
  
  // Modal state for Add/Edit Event Connection
  const [showModal, setShowModal] = useState(false);
  const [editingConfigId, setEditingConfigId] = useState(null);

  // Filter Rule Live Tester State
  const [showFilterTester, setShowFilterTester] = useState(false);
  const [testPayloadStr, setTestPayloadStr] = useState('{\n  "ref": "refs/heads/main",\n  "repository": { "name": "core-backend" },\n  "head_commit": { "author": { "name": "Dameer" }, "message": "feat: release" }\n}');
  const [testHeadersStr, setTestHeadersStr] = useState('{\n  "X-GitHub-Event": "push",\n  "Content-Type": "application/json"\n}');
  const [testFilterResult, setTestFilterResult] = useState(null);
  const [evaluatingTest, setEvaluatingTest] = useState(false);

  // Connection metadata form state
  const [connectionName, setConnectionName] = useState('');
  const [eventTypeInput, setEventTypeInput] = useState('*');
  const [sourceName, setSourceName] = useState('');
  const [sourceType, setSourceType] = useState('GITHUB');
  const [sourceAuthType, setSourceAuthType] = useState('HMAC');
  const [sourceSignatureHeader, setSourceSignatureHeader] = useState('X-Hub-Signature-256');

  // Destination Settings State
  const [destinationName, setDestinationName] = useState('my-api');
  const [destinationType, setDestinationType] = useState('HTTP');
  const [destinationUrl, setDestinationUrl] = useState('https://webhook.site/65f4d90c-f062-4cb4-9f02-323ae8bbbd39');
  const [rateLimitEnabled, setRateLimitEnabled] = useState(true);
  const [rateLimitValue, setRateLimitValue] = useState(10);
  const [rateLimitPeriod, setRateLimitPeriod] = useState('second');
  const [destAuthType, setDestAuthType] = useState('EDS_SIGNATURE');
  const [destAuthToken, setDestAuthToken] = useState('');
  const [destAuthUsername, setDestAuthUsername] = useState('');
  const [destAuthPassword, setDestAuthPassword] = useState('');
  const [destAuthApiKey, setDestAuthApiKey] = useState('');
  const [destAuthSecret, setDestAuthSecret] = useState('');
  const [destAuthHeader, setDestAuthHeader] = useState('X-API-Key');

  // Rules Pipeline State
  const [transformEnabled, setTransformEnabled] = useState(false);
  const [transformMode, setTransformMode] = useState('visual'); // 'visual' | 'json'
  const [transformMappings, setTransformMappings] = useState([
    { targetKey: 'branch', sourceToken: '$body.ref' },
    { targetKey: 'repository', sourceToken: '$body.repository.name' },
    { targetKey: 'author', sourceToken: '$body.head_commit.author.name' },
    { targetKey: 'timestamp', sourceToken: '$timestamp' },
    { targetKey: 'gateway_id', sourceToken: '$event_id' },
  ]);
  const [transformTemplate, setTransformTemplate] = useState('{\n  "branch": "$body.ref",\n  "repository": "$body.repository.name",\n  "author": "$body.head_commit.author.name",\n  "timestamp": "$timestamp",\n  "gateway_id": "$event_id"\n}');

  // Visual Conditions / Filter Rules State
  const [filterEnabled, setFilterEnabled] = useState(true);
  const [filterStrategy, setFilterStrategy] = useState('and'); // 'and' | 'or'
  const [filterConditions, setFilterConditions] = useState([]);
  const [filterEditorMode, setFilterEditorMode] = useState('visual'); // 'visual' | 'code'
  const [filterCodeText, setFilterCodeText] = useState('[]');
  const [liveDiscoveredKeys, setLiveDiscoveredKeys] = useState([]);

  // Delay & Retry
  const [delayEnabled, setDelayEnabled] = useState(false);
  const [delaySeconds, setDelaySeconds] = useState(30);
  const [retryEnabled, setRetryEnabled] = useState(true);
  const [retryMaxAttempts, setRetryMaxAttempts] = useState(5);
  const [retryInterval, setRetryInterval] = useState(30);
  const [isActive, setIsActive] = useState(true);

  const eventConfigs = useMemo(() => {
    return normalizeEventConfigs(project?.event_configs || []);
  }, [project?.event_configs]);

  // Discovered keys pool: merges Live Captured Keys + Provider Default Templates
  const allDiscoveredKeys = useMemo(() => {
    const sType = (sourceType || 'GENERIC').toUpperCase();
    const base = PROVIDER_SAMPLE_KEYS[sType] || PROVIDER_SAMPLE_KEYS.GENERIC;
    
    const combined = [...liveDiscoveredKeys];
    base.forEach(b => {
      if (!combined.some(c => c.key === b.key)) {
        combined.push(b);
      }
    });

    // Also parse in-modal test payload
    try {
      const parsed = JSON.parse(testPayloadStr);
      const extracted = extractKeysFromObject(parsed);
      extracted.forEach(item => {
        if (!combined.some(c => c.key === item.key)) {
          combined.push(item);
        }
      });
    } catch {}

    return combined;
  }, [sourceType, liveDiscoveredKeys, testPayloadStr]);

  // Check if current eventTypeInput collides with an existing connection
  const isEventTypeTaken = useMemo(() => {
    if (!eventTypeInput.trim()) return false;
    return eventConfigs.some(
      ec => ec.id !== editingConfigId && ec.event_type.trim().toLowerCase() === eventTypeInput.trim().toLowerCase()
    );
  }, [eventConfigs, editingConfigId, eventTypeInput]);

  // Open modal for ADDING a new Event Connection Rule
  const handleOpenAddModal = () => {
    setEditingConfigId(null);
    setConnectionName(`connection-${eventConfigs.length + 1}`);
    const takenEvents = eventConfigs.map(ec => ec.event_type.toLowerCase());
    const candidates = ['push', 'pull_request', 'issues', 'release', 'payment_intent.succeeded', 'order.created', 'custom-event'];
    let defaultEvent = '*';
    if (takenEvents.includes('*')) {
      defaultEvent = candidates.find(c => !takenEvents.includes(c)) || `event-${eventConfigs.length + 1}`;
    }
    setEventTypeInput(defaultEvent);
    setSourceName('github-source');
    setSourceType('GITHUB');
    setSourceAuthType('HMAC');
    setSourceSignatureHeader('X-Hub-Signature-256');

    // Destination defaults
    setDestinationName('my-api');
    setDestinationType('HTTP');
    setDestinationUrl('https://webhook.site/65f4d90c-f062-4cb4-9f02-323ae8bbbd39');
    setRateLimitEnabled(true);
    setRateLimitValue(10);
    setRateLimitPeriod('second');
    setDestAuthType('EDS_SIGNATURE');
    setDestAuthToken('');
    setDestAuthUsername('');
    setDestAuthPassword('');
    setDestAuthApiKey('');
    setDestAuthSecret('');
    setDestAuthHeader('X-API-Key');

    // Rules defaults
    setTransformEnabled(true);
    setTransformMode('visual');
    setTransformMappings([
      { targetKey: 'branch', sourceToken: '$body.ref' },
      { targetKey: 'repository', sourceToken: '$body.repository.name' },
      { targetKey: 'author', sourceToken: '$body.head_commit.author.name' },
      { targetKey: 'commit_message', sourceToken: '$body.head_commit.message' },
      { targetKey: 'processed_at', sourceToken: '$timestamp' },
      { targetKey: 'event_id', sourceToken: '$event_id' },
    ]);
    setTransformTemplate('{\n  "branch": "$body.ref",\n  "repository": "$body.repository.name",\n  "author": "$body.head_commit.author.name",\n  "commit_message": "$body.head_commit.message",\n  "processed_at": "$timestamp",\n  "event_id": "$event_id"\n}');

    setFilterEnabled(false);
    setFilterStrategy('and');
    setFilterConditions([]);
    setFilterEditorMode('visual');
    setFilterCodeText('[]');
    setLiveDiscoveredKeys([]);
    setDelayEnabled(false);
    setDelaySeconds(30);
    setRetryEnabled(true);
    setRetryMaxAttempts(5);
    setRetryInterval(30);
    setIsActive(true);

    setTestFilterResult(null);
    setShowFilterTester(false);
    setShowModal(true);
  };

  // Open modal for EDITING an existing Connection Rule
  const handleOpenEditModal = (config) => {
    setEditingConfigId(config.id);
    const meta = config.metadata_json || {};

    setConnectionName(meta.connection_name || config.event_type || 'Connection');
    setEventTypeInput(config.event_type || '*');
    setSourceName(meta.source_name || 'Webhook Source');
    setSourceType(meta.source_type || 'GITHUB');
    setSourceAuthType(meta.source_auth_type || 'HMAC');
    setSourceSignatureHeader(meta.source_signature_header || (meta.source_type === 'GITHUB' ? 'X-Hub-Signature-256' : 'X-Webhook-Signature'));

    // Destination
    setDestinationName(meta.destination_name || 'my-api');
    setDestinationType(meta.destination_type || 'HTTP');
    const target = config.target_url || meta.urls?.[0] || 'https://webhook.site/...';
    setDestinationUrl(target);

    // Live discovered keys from DB hits
    const discoveredFromHits = Array.isArray(meta.discovered_keys) ? meta.discovered_keys : [];
    setLiveDiscoveredKeys(discoveredFromHits);

    // Rate Limit
    const rl = meta.rate_limit || {};
    setRateLimitEnabled(rl.enabled ?? true);
    setRateLimitValue(rl.rate || 10);
    setRateLimitPeriod(rl.period || 'second');

    // Auth
    const auth = meta.auth || {};
    setDestAuthType(auth.type || 'EDS_SIGNATURE');
    const authCfg = auth.config || {};
    setDestAuthToken(authCfg.token || '');
    setDestAuthUsername(authCfg.username || '');
    setDestAuthPassword(authCfg.password || '');
    setDestAuthApiKey(authCfg.api_key || '');
    setDestAuthSecret(authCfg.secret || '');
    setDestAuthHeader(authCfg.header_name || 'X-API-Key');

    // Transform
    const tr = meta.transform || {};
    setTransformEnabled(tr.enabled ?? false);
    if (tr.template && typeof tr.template === 'object') {
      const mappings = Object.entries(tr.template).map(([tk, sv]) => ({
        targetKey: tk,
        sourceToken: String(sv)
      }));
      setTransformMappings(mappings.length > 0 ? mappings : [{ targetKey: 'data', sourceToken: '$body' }]);
      setTransformTemplate(JSON.stringify(tr.template, null, 2));
    } else if (typeof tr.template === 'string') {
      setTransformTemplate(tr.template);
      try {
        const parsed = JSON.parse(tr.template);
        const mappings = Object.entries(parsed).map(([tk, sv]) => ({
          targetKey: tk,
          sourceToken: String(sv)
        }));
        setTransformMappings(mappings);
      } catch {}
    }

    // Filter Conditions
    const rawFilters = config.filters || meta.filters;
    let loadedConditions = [];
    let strat = 'and';

    if (Array.isArray(rawFilters)) {
      loadedConditions = rawFilters;
    } else if (rawFilters && typeof rawFilters === 'object') {
      if (Array.isArray(rawFilters.rules)) {
        loadedConditions = rawFilters.rules;
        strat = rawFilters.strategy || 'and';
      } else {
        const flatRules = [];
        const sourceDict = rawFilters.body || rawFilters;
        for (const [k, v] of Object.entries(sourceDict)) {
          if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
            flatRules.push({ scope: 'body', property: k, operator: 'equals', value: v });
          }
        }
        loadedConditions = flatRules;
      }
    }

    const finalConds = loadedConditions.map(c => ({
      scope: c.scope || 'body',
      property: c.property || c.key || '',
      operator: c.operator || 'equals',
      value: c.value ?? ''
    }));

    setFilterConditions(finalConds);
    setFilterCodeText(JSON.stringify(finalConds, null, 2));
    setFilterEditorMode('visual');
    setFilterStrategy(strat);
    setFilterEnabled(loadedConditions.length > 0);

    // Delay & Retry
    const dly = meta.delay || {};
    setDelayEnabled(dly.enabled ?? false);
    setDelaySeconds(dly.seconds || 30);

    const rtr = meta.retry_policy || {};
    setRetryEnabled(rtr.enabled ?? true);
    setRetryMaxAttempts(rtr.max_retries || 5);
    setRetryInterval(rtr.base_delay || 30);

    setIsActive(config.is_active ?? true);
    setTestFilterResult(null);
    setShowFilterTester(false);
    setShowModal(true);
  };

  // Switch between Visual No-Code and Developer JSON Rule Mode
  const handleSwitchFilterMode = (mode) => {
    if (mode === 'code') {
      setFilterCodeText(JSON.stringify(filterConditions, null, 2));
      setFilterEditorMode('code');
    } else {
      try {
        const parsed = JSON.parse(filterCodeText);
        if (Array.isArray(parsed)) {
          setFilterConditions(parsed.map(c => ({
            scope: c.scope || 'body',
            property: c.property || c.key || '',
            operator: c.operator || 'equals',
            value: c.value ?? ''
          })));
        }
        setFilterEditorMode('visual');
      } catch (err) {
        alert('Invalid JSON syntax in Developer Rule editor. Please fix syntax before switching to visual mode.');
      }
    }
  };

  // Add a new visual condition
  const handleAddCondition = (initialProp = '') => {
    const prop = initialProp || (allDiscoveredKeys[0]?.key || 'ref');
    setFilterConditions(prev => [
      ...prev,
      { scope: 'body', property: prop, operator: 'equals', value: '' }
    ]);
    setFilterEnabled(true);
  };

  // Update visual condition
  const handleUpdateCondition = (index, field, value) => {
    setFilterConditions(prev => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  // Remove visual condition
  const handleRemoveCondition = (index) => {
    setFilterConditions(prev => prev.filter((_, i) => i !== index));
  };

  // Add visual transform mapping
  const handleAddTransformMapping = (initialToken = '$body.ref') => {
    setTransformMappings(prev => [
      ...prev,
      { targetKey: `field_${prev.length + 1}`, sourceToken: initialToken }
    ]);
  };

  const handleUpdateTransformMapping = (index, field, value) => {
    setTransformMappings(prev => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const handleRemoveTransformMapping = (index) => {
    setTransformMappings(prev => prev.filter((_, i) => i !== index));
  };

  // Live in-modal filter test evaluator
  const handleRunFilterTest = async () => {
    let payload = {};
    let headers = {};
    try {
      payload = JSON.parse(testPayloadStr);
    } catch {
      alert('Invalid JSON in Test Payload Body');
      return;
    }
    try {
      headers = JSON.parse(testHeadersStr || '{}');
    } catch {
      alert('Invalid JSON in Test Headers');
      return;
    }

    setEvaluatingTest(true);
    setTestFilterResult(null);

    const cleanFilters = filterConditions
      .filter(f => f.property && f.property.trim())
      .map(f => ({
        scope: f.scope || 'body',
        property: f.property.trim(),
        operator: f.operator || 'equals',
        value: f.value ?? '',
      }));

    const filtersPayload = cleanFilters.length
      ? (filterStrategy === 'or' ? { strategy: 'or', rules: cleanFilters } : cleanFilters)
      : null;

    try {
      const { data } = await apiClient.post('/v1/projects/test-filter', {
        filters: filtersPayload || [],
        payload,
        headers,
      });
      setTestFilterResult(data);
    } catch (err) {
      setTestFilterResult({
        passed: false,
        reason: err.response?.data?.detail || err.message || 'Filter evaluation failed',
        evaluations: []
      });
    } finally {
      setEvaluatingTest(false);
    }
  };

  // Save Event Rule (Add or Edit) with FULL User Customization Persistence
  const handleSaveEventConfig = async (e) => {
    e?.preventDefault();
    if (!connectionName.trim()) {
      setFeedback({ type: 'error', message: 'Connection Name is required.' });
      return;
    }

    const finalEventType = eventTypeInput.trim() || '*';
    if (isEventTypeTaken) {
      setFeedback({
        type: 'error',
        message: `Event type "${finalEventType}" is already handled by another connection. Please specify a distinct event type (e.g. push, issues, pull_request) or edit the existing connection.`
      });
      return;
    }

    setSaving(true);
    setFeedback({ type: '', message: '' });

    try {
      const cleanUrl = destinationUrl.trim() || 'https://webhook.site/test';
      const finalEventType = eventTypeInput.trim() || '*';

      // Build filter payload (supports both Visual Builder and Developer Code Mode)
      let currentFilterList = filterConditions;
      if (filterEditorMode === 'code') {
        try {
          const parsed = JSON.parse(filterCodeText);
          if (Array.isArray(parsed)) {
            currentFilterList = parsed;
          }
        } catch {
          setFeedback({ type: 'error', message: 'Invalid JSON syntax in Developer Rule Editor. Please fix syntax.' });
          setSaving(false);
          return;
        }
      }

      let filtersPayload = null;
      if (filterEnabled && currentFilterList.length > 0) {
        const cleanFilters = currentFilterList
          .filter(f => (f.property || f.key) && (f.property || f.key).trim())
          .map(f => ({
            scope: f.scope || 'body',
            property: (f.property || f.key).trim(),
            operator: f.operator || 'equals',
            value: f.value ?? '',
          }));
        if (cleanFilters.length > 0) {
          filtersPayload = filterStrategy === 'or' 
            ? { strategy: 'or', rules: cleanFilters } 
            : cleanFilters;
        }
      }

      // Build transform payload
      let transformPayload = null;
      if (transformEnabled) {
        if (transformMode === 'visual') {
          const tMap = {};
          transformMappings.forEach(m => {
            if (m.targetKey && m.targetKey.trim()) {
              tMap[m.targetKey.trim()] = m.sourceToken || '$body';
            }
          });
          transformPayload = {
            enabled: true,
            template: tMap
          };
        } else {
          try {
            transformPayload = {
              enabled: true,
              template: JSON.parse(transformTemplate)
            };
          } catch {
            transformPayload = {
              enabled: true,
              template: transformTemplate
            };
          }
        }
      }

      const edsMetadata = {
        connection_name: connectionName.trim(),
        source_name: sourceName.trim() || connectionName.trim(),
        source_type: sourceType,
        source_auth_type: sourceAuthType,
        source_signature_header: sourceSignatureHeader.trim() || 'X-Webhook-Signature',
        destination_name: destinationName.trim() || 'my-api',
        destination_type: destinationType || 'HTTP',
        urls: [cleanUrl],
        rate_limit: {
          enabled: rateLimitEnabled,
          rate: Number(rateLimitValue) || 10,
          period: rateLimitPeriod,
        },
        auth: {
          type: destAuthType,
          config: {
            token: destAuthToken,
            username: destAuthUsername,
            password: destAuthPassword,
            api_key: destAuthApiKey,
            secret: destAuthSecret,
            header_name: destAuthHeader || 'X-API-Key',
          },
        },
        transform: transformPayload || { enabled: false, template: null },
        delay: {
          enabled: delayEnabled,
          seconds: Number(delaySeconds) || 0,
        },
        retry_policy: {
          enabled: retryEnabled,
          max_retries: Number(retryMaxAttempts) || 5,
          base_delay: Number(retryInterval) || 30,
          strategy: 'exponential_jitter',
        },
        filters: filtersPayload,
        discovered_keys: liveDiscoveredKeys
      };

      let updatedConfigs = [];

      if (editingConfigId) {
        // Update existing rule
        updatedConfigs = eventConfigs.map((ec) => {
          if (ec.id === editingConfigId) {
            return {
              id: ec.id,
              event_type: finalEventType,
              target_urls: [cleanUrl],
              target_url: cleanUrl,
              filters: filtersPayload,
              metadata_json: edsMetadata,
              is_active: isActive,
            };
          }
          return {
            id: ec.id,
            event_type: ec.event_type,
            target_urls: Array.isArray(ec.target_urls) && ec.target_urls.length ? ec.target_urls : [ec.target_url],
            target_url: ec.target_url,
            filters: ec.filters || ec.metadata_json?.filters || null,
            metadata_json: ec.metadata_json || {},
            is_active: ec.is_active ?? true,
          };
        });
      } else {
        // Append new rule
        const existingList = eventConfigs.map((ec) => ({
          id: ec.id,
          event_type: ec.event_type,
          target_urls: Array.isArray(ec.target_urls) && ec.target_urls.length ? ec.target_urls : [ec.target_url],
          target_url: ec.target_url,
          filters: ec.filters || ec.metadata_json?.filters || null,
          metadata_json: ec.metadata_json || {},
          is_active: ec.is_active ?? true,
        }));

        updatedConfigs = [
          ...existingList,
          {
            event_type: finalEventType,
            target_urls: [cleanUrl],
            target_url: cleanUrl,
            filters: filtersPayload,
            metadata_json: edsMetadata,
            is_active: isActive,
          },
        ];
      }

      await apiClient.patch(API_ENDPOINTS.PROJECTS.UPDATE(project.id), {
        event_configs: updatedConfigs,
      });

      setFeedback({ 
        type: 'success', 
        message: `✓ Connection "${connectionName}" (${finalEventType}) saved successfully!` 
      });
      setShowModal(false);
      if (onRefresh) onRefresh();
    } catch (err) {
      const detail = err.response?.data?.detail;
      const msg = typeof detail === 'string'
        ? detail
        : (Array.isArray(detail) ? detail.map(d => d.msg || d.message).join(', ') : err.message);
      setFeedback({ type: 'error', message: msg || 'Failed to save connection rule.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEvent = async (e, eventConfig) => {
    e.stopPropagation();
    setTogglingId(eventConfig.id);
    setFeedback({ type: '', message: '' });

    try {
      const nextActive = !eventConfig.is_active;
      await apiClient.patch(
        API_ENDPOINTS.PROJECTS.EVENT_UPDATE(project.id, eventConfig.id),
        { is_active: nextActive }
      );
      setFeedback({
        type: 'success',
        message: `✓ Connection "${eventConfig.metadata_json?.connection_name || eventConfig.event_type}" ${nextActive ? 'activated' : 'disabled'}.`,
      });
      if (onRefresh) onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update connection state.' });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteEventConfig = async (e, eventConfigId, eventType) => {
    e.stopPropagation();
    if (!window.confirm(`Delete connection "${eventType}"?`)) return;

    setSaving(true);
    try {
      const remainingConfigs = eventConfigs
        .filter((ec) => ec.id !== eventConfigId)
        .map((ec) => ({
          event_type: ec.event_type,
          target_urls: Array.isArray(ec.target_urls) && ec.target_urls.length ? ec.target_urls : [ec.target_url],
          target_url: ec.target_url,
          filters: ec.filters || ec.metadata_json?.filters || null,
          metadata_json: ec.metadata_json || {},
          is_active: ec.is_active ?? true,
        }));

      await apiClient.patch(API_ENDPOINTS.PROJECTS.UPDATE(project.id), {
        event_configs: remainingConfigs,
      });

      setFeedback({ type: 'success', message: `✓ Connection "${eventType}" deleted.` });
      if (onRefresh) onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to delete connection.' });
    } finally {
      setSaving(false);
    }
  };

  const getSourceBadge = (type) => {
    const s = (type || 'GENERIC').toUpperCase();
    if (s === 'GITHUB') return { icon: '🐙', text: 'GitHub' };
    if (s === 'STRIPE') return { icon: '⚡', text: 'Stripe' };
    if (s === 'SHOPIFY') return { icon: '🛍️', text: 'Shopify' };
    if (s === 'TWILIO') return { icon: '📱', text: 'Twilio' };
    if (s === 'SLACK') return { icon: '💬', text: 'Slack' };
    return { icon: '⚙️', text: 'Custom HTTP' };
  };

  return (
    <div className="flex flex-col gap-6 font-sans select-none pb-12">
      
      {/* Toast Alert */}
      {feedback.message && (
        <div
          className={`rounded-2xl p-4 text-xs font-semibold flex items-center justify-between border ${
            feedback.type === 'error'
              ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
              : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? <AlertTriangle className="h-4 w-4 text-rose-500" /> : <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
            <span>{feedback.message}</span>
          </div>
          <button type="button" onClick={() => setFeedback({ type: '', message: '' })} className="hover:opacity-75">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── INBOUND GATEWAY ENDPOINTS HUB (EDS Standard) ── */}
      <div className="rounded-xl border border-[#1f1f23] bg-[#121214] p-3 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-sky-500/10 text-sky-400">
              <Globe size={15} />
            </span>
            <div>
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                Inbound Webhook Gateway
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
                  Online
                </span>
              </span>
            </div>
          </div>

          {/* Quick Copy Pills */}
          <div className="flex flex-wrap items-center gap-2">
            
            {/* GitHub Inbound */}
            <button
              type="button"
              onClick={(e) => handleCopyUrl(e, 'gh_url', `${typeof window !== 'undefined' ? window.location.origin : ''}/v1/github/webhook/${project?.id || ''}`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1 text-[11px] font-bold text-sky-200 transition shadow-sm"
              title="Copy GitHub Webhook URL (Auto-HMAC)"
            >
              <span>🐙</span>
              <span>GitHub URL</span>
              {copiedUrlKey === 'gh_url' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} className="text-sky-300" />}
            </button>

            {/* Generic Inbound */}
            <button
              type="button"
              onClick={(e) => handleCopyUrl(e, 'gen_url', `${typeof window !== 'undefined' ? window.location.origin : ''}/v1/hooks/${project?.id || ''}`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 px-2.5 py-1 text-[11px] font-bold text-purple-200 transition shadow-sm"
              title="Copy Generic Multi-Event Webhook URL (Stripe/Shopify/Custom)"
            >
              <span>⚡</span>
              <span>Generic URL</span>
              {copiedUrlKey === 'gen_url' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} className="text-purple-300" />}
            </button>

            {/* Secret Key */}
            {project?.secret_key && (
              <button
                type="button"
                onClick={(e) => handleCopyUrl(e, 'gh_secret', project.secret_key)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 hover:bg-zinc-700 px-2.5 py-1 text-[11px] font-bold text-zinc-300 transition shadow-sm"
                title="Copy Project Webhook Secret"
              >
                <span>🔑</span>
                <span>Secret</span>
                {copiedUrlKey === 'gh_secret' ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} className="text-zinc-400" />}
              </button>
            )}

            {/* Toggle Details Accordion */}
            <button
              type="button"
              onClick={() => setInboundHubOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-400 hover:text-white transition ml-1"
            >
              <span>{inboundHubOpen ? 'Hide Info' : 'Details'}</span>
              {inboundHubOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>
        </div>

        {/* Collapsible Info Cards */}
        {inboundHubOpen && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mt-3 pt-3 border-t border-[#1f1f23]">
            <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-sky-300">
                <span>🐙 GitHub Webhook Endpoint</span>
                <span className="text-[10px] font-mono text-sky-200">Auto-HMAC SHA256</span>
              </div>
              <code className="block overflow-x-auto rounded-lg border border-sky-500/20 bg-[#09090b] px-2 py-1.5 font-mono text-[11px] text-sky-200">
                {typeof window !== 'undefined' ? `${window.location.origin}/v1/github/webhook/${project?.id || ''}` : ''}
              </code>
              <p className="text-[10px] text-zinc-400">Put this URL in GitHub repo settings. Secret: <span className="font-mono text-zinc-200">{project?.secret_key?.substring(0, 10)}...</span></p>
            </div>

            <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-purple-300">
                <span>⚡ Generic & Provider Endpoint</span>
                <span className="text-[10px] font-mono text-purple-200">Multi-Event Router</span>
              </div>
              <code className="block overflow-x-auto rounded-lg border border-purple-500/20 bg-[#09090b] px-2 py-1.5 font-mono text-[11px] text-purple-200">
                {typeof window !== 'undefined' ? `${window.location.origin}/v1/hooks/${project?.id || ''}` : ''}
              </code>
              <p className="text-[10px] text-zinc-400">Accepts Stripe, Shopify, Twilio, and routes to matching connections automatically.</p>
            </div>
          </div>
        )}
      </div>

      {/* Header Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[#1f1f23] bg-[#121214] p-6 shadow-xl">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
            <Sliders className="h-5 w-5 text-purple-400" />
            Connections & Event Routing Pipeline ({eventConfigs.length})
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Route any source to destinations with visual filters, automated key discovery, and payload transforms.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2.5 text-xs font-bold text-white shadow-lg transition active:scale-95 shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>+ Create New Connection</span>
        </button>
      </div>

      {/* Clean Stacked Connection List */}
      <div className="rounded-2xl border border-[#1f1f23] bg-[#121214] p-6 shadow-xl">
        {eventConfigs.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center text-center text-xs text-zinc-400 gap-2">
            <Sliders className="h-8 w-8 text-zinc-500" />
            <p className="font-semibold text-zinc-300">No routing connections configured yet</p>
            <p className="text-zinc-500">Click 'Create New Connection' above to configure your first webhook pipeline.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 max-h-[640px] overflow-y-auto pr-1.5 custom-scrollbar">
            {eventConfigs.map((config) => {
              const meta = config.metadata_json || {};
              const sBadge = getSourceBadge(meta.source_type);
              const target = config.target_url || meta.urls?.[0] || 'https://webhook.site/...';
              const hasTransform = meta.transform?.enabled;
              const filterCount = Array.isArray(meta.filters) 
                ? meta.filters.length 
                : (meta.filters?.rules ? meta.filters.rules.length : 0);
              const discoveredCount = Array.isArray(meta.discovered_keys) ? meta.discovered_keys.length : 0;
              const directUrl = typeof window !== 'undefined' ? `${window.location.origin}/v1/source/${config.id}` : '';
              const rateLimit = meta.rate_limit?.enabled ? meta.rate_limit : null;
              const retryPolicy = meta.retry_policy?.enabled !== false ? (meta.retry_policy || { max_retries: 5 }) : null;

              return (
                <div
                  key={config.id}
                  onClick={() => handleOpenEditModal(config)}
                  className="group relative flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-xl border border-[#222226] bg-[#0c0c0e] hover:border-purple-500/40 hover:bg-[#121216] px-4 py-3.5 shadow-sm transition-all duration-150 cursor-pointer"
                >
                  {/* Left: Identity (Source Icon + Name + Event Badge + Target URL) */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-[#16161a] text-lg shadow-inner">
                      {sBadge.icon}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-sm tracking-tight truncate">
                          {meta.connection_name || meta.source_name || `Connection #${config.id}`}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-zinc-800/80 text-zinc-300 border border-zinc-700/60">
                          {config.event_type}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          config.is_active ?? true
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-zinc-800 text-zinc-500 border border-zinc-700'
                        }`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${config.is_active ?? true ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'}`} />
                          {config.is_active ?? true ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-zinc-400 text-xs mt-0.5 truncate">
                        <Globe size={12} className="text-zinc-500 shrink-0" />
                        <span className="truncate font-mono text-[11px] text-zinc-400">{target}</span>
                      </div>
                    </div>
                  </div>

                  {/* Center: Sleek, Uniform Capability Pills */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {filterCount > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-500/10 text-purple-300 border border-purple-500/20" title={`${filterCount} filter conditions active`}>
                        <Filter size={12} className="text-purple-400" />
                        <span>{filterCount} {filterCount === 1 ? 'Filter' : 'Filters'}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-800/60 text-zinc-400 border border-zinc-700/40" title="Pass-all: No filters active">
                        <Filter size={11} className="text-zinc-500" />
                        <span>Pass-All</span>
                      </span>
                    )}

                    {hasTransform && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20" title="Payload transformation active">
                        <Sparkles size={12} className="text-indigo-400" />
                        <span>Transform</span>
                      </span>
                    )}

                    {rateLimit && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-500/10 text-blue-300 border border-blue-500/20" title={`Rate limited to ${rateLimit.rate} requests per ${rateLimit.period}`}>
                        <Clock size={12} className="text-blue-400" />
                        <span>{rateLimit.rate}/{rateLimit.period === 'minute' ? 'min' : 'sec'}</span>
                      </span>
                    )}

                    {retryPolicy && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20" title={`Automatic retry up to ${retryPolicy.max_retries || 5} attempts with Dead Letter Queue failover`}>
                        <RotateCcw size={12} className="text-emerald-400" />
                        <span>{retryPolicy.max_retries || 5}x DLQ</span>
                      </span>
                    )}

                    {discoveredCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono text-zinc-400 bg-zinc-800/60 border border-zinc-700/40" title={`${discoveredCount} payload keys auto-discovered from live hits`}>
                        <Database size={11} className="text-emerald-400" />
                        <span>{discoveredCount} keys</span>
                      </span>
                    )}
                  </div>

                  {/* Right: Quick Action Controls */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleCopyUrl(e, `dir_${config.id}`, directUrl)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/70 bg-zinc-800/80 hover:bg-zinc-700 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition shadow-sm"
                      title="Copy Direct Inbound URL for this single connection"
                    >
                      {copiedUrlKey === `dir_${config.id}` ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} className="text-zinc-400" />}
                      <span className="font-mono text-[11px]">
                        {copiedUrlKey === `dir_${config.id}` ? 'Copied' : `#${config.id}`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleToggleEvent(e, config)}
                      className={`inline-flex items-center px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                        config.is_active ?? true
                          ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                      }`}
                    >
                      {config.is_active ?? true ? 'Pause' : 'Activate'}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEditModal(config);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 px-2.5 py-1.5 text-xs font-bold text-purple-300 transition"
                      title="Configure Connection Rules"
                    >
                      <Edit3 size={13} />
                      <span>Configure</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleDeleteEventConfig(e, config.id, config.event_type)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Delete Connection"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 🛠️ VISUAL CONNECTION & NO-CODE FILTER/TRANSFORM BUILDER MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl border border-[#2e2e34] bg-[#121214] p-5 shadow-2xl text-zinc-200 custom-scrollbar">
            
            {/* Modal Header */}
            <div className="sticky top-0 z-10 -mx-5 mb-5 flex items-center justify-between border-b border-[#1f1f23] bg-[#121214]/95 px-5 py-4 backdrop-blur">
              <div>
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Sliders className="h-5 w-5 text-purple-400" />
                  {editingConfigId ? `Configure Connection: "${connectionName}"` : 'Create Webhook Connection'}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Visual No-Code filter conditions, auto key discovery from live hits, and payload transformations.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-zinc-800 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEventConfig} className="space-y-6 text-xs font-sans">
              
              {/* ── 1. GENERAL & SOURCE CONFIGURATION ── */}
              <div className="rounded-2xl border border-[#1f1f23] bg-[#0c0c0e] p-4 space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                  <Tag size={14} className="text-purple-400" />
                  1. Connection Details & Inbound Routing
                </span>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-zinc-300 uppercase tracking-wider mb-1">
                      Connection Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. github-production or stripe-payments"
                      value={connectionName}
                      onChange={(e) => setConnectionName(e.target.value)}
                      className="w-full rounded-xl border border-[#2e2e34] bg-[#09090b] px-3.5 py-2.5 text-white font-semibold outline-none focus:border-purple-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-zinc-300 uppercase tracking-wider mb-1">
                      Routing Event Type (* for wildcard) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. push, payment_intent.succeeded, or *"
                      value={eventTypeInput}
                      onChange={(e) => setEventTypeInput(e.target.value)}
                      className={`w-full rounded-xl border bg-[#09090b] px-3.5 py-2.5 font-mono font-semibold outline-none transition ${
                        isEventTypeTaken 
                          ? 'border-rose-500 text-rose-300 focus:border-rose-400' 
                          : 'border-[#2e2e34] text-emerald-400 focus:border-purple-500'
                      }`}
                    />

                    {isEventTypeTaken && (
                      <p className="mt-1 text-[11px] font-semibold text-rose-400 flex items-center gap-1">
                        <AlertTriangle size={12} className="shrink-0" />
                        <span>Event "{eventTypeInput}" is already routed by another connection. Each connection must route a distinct event type.</span>
                      </p>
                    )}

                    {/* Suggestion Chips */}
                    <div className="flex items-center gap-1 flex-wrap mt-1.5">
                      <span className="text-[10px] text-zinc-500 font-bold uppercase">Quick Events:</span>
                      {(PROVIDER_EVENT_SUGGESTIONS[sourceType] || ['push', 'pull_request', 'issues', 'release', '*']).map(ev => {
                        const isTaken = eventConfigs.some(ec => ec.id !== editingConfigId && ec.event_type.toLowerCase() === ev.toLowerCase());
                        return (
                          <button
                            key={ev}
                            type="button"
                            disabled={isTaken}
                            onClick={() => setEventTypeInput(ev)}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono transition ${
                              eventTypeInput === ev
                                ? 'bg-purple-600 text-white font-bold'
                                : isTaken
                                ? 'bg-zinc-900/60 text-zinc-600 line-through cursor-not-allowed border border-zinc-800'
                                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700'
                            }`}
                            title={isTaken ? `"${ev}" is already handled by another connection` : `Use "${ev}"`}
                          >
                            {ev} {isTaken && '(used)'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {editingConfigId && (
                  <div className="rounded-xl border border-zinc-700/60 bg-zinc-900/80 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                    <div>
                      <div className="flex items-center gap-1.5 text-zinc-300 font-bold">
                        <span className="h-2 w-2 rounded-full bg-purple-400" />
                        <span>Direct Inbound Endpoint:</span>
                      </div>
                      <code className="text-[11px] font-mono text-purple-300 mt-0.5 block">
                        {typeof window !== 'undefined' ? `${window.location.origin}/v1/source/${editingConfigId}` : ''}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleCopyUrl(e, 'modal_direct_url', `${typeof window !== 'undefined' ? window.location.origin : ''}/v1/source/${editingConfigId}`)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 px-3 py-1.5 text-xs font-bold text-purple-200 transition shrink-0"
                    >
                      {copiedUrlKey === 'modal_direct_url' ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                      <span>{copiedUrlKey === 'modal_direct_url' ? 'Copied!' : 'Copy Direct URL'}</span>
                    </button>
                  </div>
                )}

                {/* Scrollable Provider Source Card Selector */}
                <div className="space-y-1.5">
                  <label className="block font-bold text-zinc-300 uppercase tracking-wider text-[11px]">
                    Select Source Platform (Scroll to explore)
                  </label>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1.5 pt-0.5 custom-scrollbar">
                    {[
                      { id: 'GITHUB', name: 'GitHub', icon: '🐙', sig: 'X-Hub-Signature-256', auth: 'HMAC' },
                      { id: 'STRIPE', name: 'Stripe', icon: '⚡', sig: 'Stripe-Signature', auth: 'HMAC' },
                      { id: 'SHOPIFY', name: 'Shopify', icon: '🛍️', sig: 'X-Shopify-Hmac-SHA256', auth: 'HMAC' },
                      { id: 'TWILIO', name: 'Twilio', icon: '📱', sig: 'X-Twilio-Signature', auth: 'NONE' },
                      { id: 'SLACK', name: 'Slack', icon: '💬', sig: 'X-Slack-Signature', auth: 'NONE' },
                      { id: 'PADDLE', name: 'Paddle', icon: '💳', sig: 'Paddle-Signature', auth: 'HMAC' },
                      { id: 'SENDGRID', name: 'SendGrid', icon: '✉️', sig: 'X-Twilio-Email-Event-Webhook-Signature', auth: 'NONE' },
                      { id: 'GENERIC', name: 'Custom HTTP', icon: '🌐', sig: 'X-Webhook-Signature', auth: 'NONE' },
                    ].map((p) => {
                      const isSel = sourceType === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSourceType(p.id);
                            setSourceSignatureHeader(p.sig);
                            if (p.auth) setSourceAuthType(p.auth);
                          }}
                          className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all shrink-0 cursor-pointer ${
                            isSel
                              ? 'border-purple-500 bg-purple-500/20 text-white shadow-md shadow-purple-500/10'
                              : 'border-[#222226] bg-[#09090b] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                          }`}
                        >
                          <span className="text-base">{p.icon}</span>
                          <span>{p.name}</span>
                          {isSel && <Check size={12} className="text-purple-400" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-zinc-300 uppercase tracking-wider mb-1">Source Verification</label>
                    <select 
                      value={sourceAuthType} 
                      onChange={(e) => setSourceAuthType(e.target.value)}
                      className="w-full rounded-xl border border-[#2e2e34] bg-[#09090b] px-3.5 py-2.5 text-white font-medium outline-none focus:border-purple-500"
                    >
                      <option value="HMAC">🔒 HMAC-SHA256 Signature (GitHub / Stripe Standard)</option>
                      <option value="HMAC_API_KEY">🛡️ HMAC-SHA256 + Project API Key</option>
                      <option value="API_KEY">🔑 Project API Key Only</option>
                      <option value="NONE">🔓 No Verification</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-zinc-300 uppercase tracking-wider mb-1">Signature Header</label>
                    <input
                      type="text"
                      placeholder="e.g. X-Hub-Signature-256"
                      value={sourceSignatureHeader}
                      onChange={(e) => setSourceSignatureHeader(e.target.value)}
                      className="w-full rounded-xl border border-[#2e2e34] bg-[#09090b] px-3.5 py-2.5 font-mono text-zinc-200 outline-none focus:border-purple-500"
                    />
                  </div>
                </div>
              </div>

              {/* ── 2. DESTINATION SETTINGS ── */}
              <div className="rounded-2xl border border-blue-500/20 bg-blue-500/5 p-4 space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
                  <Globe size={14} className="text-blue-400" />
                  2. Forwarding Destination & Rate Limiting
                </span>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-zinc-300 uppercase tracking-wider text-[11px] mb-1">
                      Destination Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. backend-webhook-receiver"
                      value={destinationName}
                      onChange={(e) => setDestinationName(e.target.value)}
                      className="w-full rounded-xl border border-[#2e2e34] bg-[#09090b] px-3.5 py-2 text-white outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-zinc-300 uppercase tracking-wider text-[11px] mb-1">
                      Forwarding Target URL *
                    </label>
                    <input
                      type="url"
                      required
                      placeholder="https://webhook.site/..."
                      value={destinationUrl}
                      onChange={(e) => setDestinationUrl(e.target.value)}
                      className="w-full rounded-xl border border-[#2e2e34] bg-[#09090b] px-3.5 py-2 font-mono text-emerald-400 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Delivery Control: Rate Limiting & DLQ Retry Policy */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {/* Egress Rate Limiting */}
                  <div className="rounded-xl border border-[#1f1f23] bg-[#09090b] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Clock size={14} className="text-blue-400" />
                        <div>
                          <div className="text-xs font-bold text-white">Egress Rate Limiting</div>
                          <div className="text-[10px] text-zinc-400">Limit outbound request throughput</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRateLimitEnabled(!rateLimitEnabled)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                          rateLimitEnabled ? 'bg-blue-600' : 'bg-zinc-700'
                        }`}
                      >
                        <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${rateLimitEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    {rateLimitEnabled && (
                      <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/80">
                        <span className="text-[11px] text-zinc-400">Max rate:</span>
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          value={rateLimitValue}
                          onChange={(e) => setRateLimitValue(Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-16 rounded-lg border border-[#2e2e34] bg-zinc-900 px-2 py-1 text-center font-mono font-bold text-xs text-white"
                        />
                        <select
                          value={rateLimitPeriod}
                          onChange={(e) => setRateLimitPeriod(e.target.value)}
                          className="rounded-lg border border-[#2e2e34] bg-zinc-900 px-2 py-1 text-xs text-zinc-300"
                        >
                          <option value="second">/ second</option>
                          <option value="minute">/ minute</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* DLQ & Exponential Retry Policy */}
                  <div className="rounded-xl border border-[#1f1f23] bg-[#09090b] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <RotateCcw size={14} className="text-emerald-400" />
                        <div>
                          <div className="text-xs font-bold text-white">Automatic DLQ & Retry Policy</div>
                          <div className="text-[10px] text-zinc-400">Exponential backoff & DLQ failover</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRetryEnabled(!retryEnabled)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                          retryEnabled ? 'bg-emerald-600' : 'bg-zinc-700'
                        }`}
                      >
                        <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${retryEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    {retryEnabled && (
                      <div className="space-y-2 pt-1 border-t border-zinc-800/80">
                        <div className="flex items-center gap-3 text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-zinc-400">Retries:</span>
                            <select
                              value={retryMaxAttempts}
                              onChange={(e) => setRetryMaxAttempts(Number(e.target.value))}
                              className="rounded-lg border border-[#2e2e34] bg-zinc-900 px-2 py-1 font-mono text-xs text-emerald-300"
                            >
                              {[1, 2, 3, 5, 7, 10].map(n => (
                                <option key={n} value={n}>{n} attempts</option>
                              ))}
                            </select>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-zinc-400">Interval:</span>
                            <select
                              value={retryInterval}
                              onChange={(e) => setRetryInterval(Number(e.target.value))}
                              className="rounded-lg border border-[#2e2e34] bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-300"
                            >
                              <option value="5">5s initial</option>
                              <option value="15">15s initial</option>
                              <option value="30">30s initial</option>
                              <option value="60">60s initial</option>
                              <option value="120">120s initial</option>
                            </select>
                          </div>
                        </div>

                        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 text-[10px] text-emerald-300/90 flex items-center gap-1.5">
                          <ShieldAlert size={12} className="shrink-0 text-emerald-400" />
                          <span>Failing hits after {retryMaxAttempts} retries auto-route to Dead Letter Queue (DLQ).</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ── 3. DYNAMIC FILTER CONDITIONS (DUAL MODE: VISUAL BUILDER + DEVELOPER JSON CODE) ── */}
              <div className="rounded-2xl border border-purple-500/30 bg-purple-500/5 p-4 space-y-4">
                
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-500/20 pb-2.5">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                      <Filter size={14} className="text-purple-400" />
                      3. Dynamic Filter Conditions & Routing Rules
                    </span>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Deliver to destination only when incoming payload matches your condition logic.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Dual Mode Switch: Visual No-Code vs Developer JSON */}
                    <div className="flex items-center rounded-lg border border-[#2e2e34] bg-[#09090b] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleSwitchFilterMode('visual')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-bold transition ${filterEditorMode === 'visual' ? 'bg-purple-600 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                      >
                        <Sliders size={12} />
                        <span>Visual No-Code</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchFilterMode('code')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-bold transition ${filterEditorMode === 'code' ? 'bg-purple-600 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                      >
                        <Code size={12} />
                        <span>Developer / JSON</span>
                      </button>
                    </div>

                    {/* AND / OR toggle */}
                    <div className="flex items-center rounded-lg border border-[#2e2e34] bg-[#09090b] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setFilterStrategy('and')}
                        className={`px-2.5 py-1 rounded-md font-bold transition ${filterStrategy === 'and' ? 'bg-purple-600 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                      >
                        Match ALL
                      </button>
                      <button
                        type="button"
                        onClick={() => setFilterStrategy('or')}
                        className={`px-2.5 py-1 rounded-md font-bold transition ${filterStrategy === 'or' ? 'bg-purple-600 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                      >
                        Match ANY
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowFilterTester(!showFilterTester)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold hover:bg-indigo-500/30 transition"
                    >
                      <FlaskConical size={12} />
                      <span>{showFilterTester ? 'Hide Tester' : 'Live Tester'}</span>
                    </button>
                  </div>
                </div>

                {filterEditorMode === 'visual' ? (
                  <>
                    {/* 🔍 DISCOVERED KEYS SCROLLABLE CHIP BAR (FROM LIVE HITS) */}
                    <div className="space-y-1.5 bg-[#09090b] p-3 rounded-xl border border-[#1f1f23]">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span className="font-bold text-zinc-300 flex items-center gap-1">
                          <Database size={12} className="text-emerald-400" />
                          {liveDiscoveredKeys.length > 0 ? (
                            <span className="text-emerald-400">🟢 Captured from Live Webhook Hits ({liveDiscoveredKeys.length} keys captured):</span>
                          ) : (
                            <span>Auto-Discovered Schema Keys for {sourceType} (Click to add as condition):</span>
                          )}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          Auto-learn active
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
                        {allDiscoveredKeys.map((dk) => (
                          <button
                            key={dk.key}
                            type="button"
                            onClick={() => handleAddCondition(dk.key)}
                            className="px-2.5 py-1 rounded-lg bg-[#141417] hover:bg-purple-600/20 hover:text-purple-300 border border-[#222226] hover:border-purple-500/40 text-[11px] font-mono text-zinc-300 transition flex items-center gap-1 shrink-0"
                            title={dk.label}
                          >
                            <span className="text-purple-400 font-bold">+</span>
                            <span>{dk.key}</span>
                            <span className="text-[9px] opacity-60">({dk.type})</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* VISUAL CONDITION ROWS */}
                    {filterConditions.length === 0 ? (
                      <div className="p-4 rounded-xl border border-dashed border-[#2e2e34] bg-[#09090b] text-center space-y-2">
                        <p className="text-xs text-zinc-400">
                          No filter conditions added. Webhooks matching event type <strong>"{eventTypeInput}"</strong> will pass through unconditionally.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleAddCondition()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600/30 hover:bg-purple-600/50 text-purple-300 text-xs font-bold border border-purple-500/40 transition"
                        >
                          <Plus size={13} />
                          <span>+ Add First Condition Rule</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="max-h-72 overflow-y-auto space-y-2 pr-1.5 custom-scrollbar">
                          {filterConditions.map((cond, idx) => {
                            const isUnary = ['is_empty', 'is_not_empty', 'is_null', 'is_not_null', 'is_true', 'is_false'].includes(cond.operator);

                            return (
                              <div key={idx} className="p-2.5 rounded-xl border border-[#2e2e34] bg-[#09090b] flex flex-wrap md:flex-nowrap items-center gap-2">
                                
                                {/* Scope */}
                                <select
                                  value={cond.scope || 'body'}
                                  onChange={(e) => handleUpdateCondition(idx, 'scope', e.target.value)}
                                  className="w-24 rounded-lg border border-[#2e2e34] bg-zinc-900 px-2 py-1.5 text-xs text-purple-300 font-bold outline-none shrink-0"
                                >
                                  <option value="body">📦 Body</option>
                                  <option value="headers">🏷️ Header</option>
                                  <option value="query">🔍 Query</option>
                                </select>

                                {/* Property Selector / Autocomplete with DataList */}
                                <div className="flex-1 min-w-[180px] relative">
                                  <input
                                    type="text"
                                    required
                                    list="discovered-keys-datalist"
                                    placeholder="Key path (e.g. ref, user.id, order_id)"
                                    value={cond.property}
                                    onChange={(e) => handleUpdateCondition(idx, 'property', e.target.value)}
                                    className="w-full rounded-lg border border-[#2e2e34] bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-purple-500"
                                  />
                                  <datalist id="discovered-keys-datalist">
                                    {allDiscoveredKeys.map((dk) => (
                                      <option key={dk.key} value={dk.key}>{dk.label || dk.key} ({dk.type})</option>
                                    ))}
                                    <option value="X-GitHub-Event">Header: X-GitHub-Event</option>
                                    <option value="Content-Type">Header: Content-Type</option>
                                    <option value="User-Agent">Header: User-Agent</option>
                                    <option value="Authorization">Header: Authorization</option>
                                  </datalist>
                                </div>

                                {/* Complete A-to-Z Operators */}
                                <select
                                  value={cond.operator || 'equals'}
                                  onChange={(e) => handleUpdateCondition(idx, 'operator', e.target.value)}
                                  className="w-44 rounded-lg border border-[#2e2e34] bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-200 outline-none focus:border-purple-500 shrink-0"
                                >
                                  <optgroup label="── Equality & Comparisons ──">
                                    <option value="equals">== (equals)</option>
                                    <option value="not_equals">!= (not equals)</option>
                                    <option value="greater_than">&gt; (greater than)</option>
                                    <option value="greater_than_or_equal">&gt;= (greater or equal)</option>
                                    <option value="less_than">&lt; (less than)</option>
                                    <option value="less_than_or_equal">&lt;= (less or equal)</option>
                                  </optgroup>
                                  <optgroup label="── String & Patterns ──">
                                    <option value="contains">contains (substring/item)</option>
                                    <option value="not_contains">not contains</option>
                                    <option value="starts_with">starts with</option>
                                    <option value="ends_with">ends with</option>
                                    <option value="regex">regex pattern (e.g. ^v[0-9]+)</option>
                                  </optgroup>
                                  <optgroup label="── Set & List Membership ──">
                                    <option value="in">in list (a, b, c)</option>
                                    <option value="not_in">not in list</option>
                                  </optgroup>
                                  <optgroup label="── Existence & Types ──">
                                    <option value="exists">exists (is present)</option>
                                    <option value="not_exists">does not exist (missing)</option>
                                    <option value="is_not_empty">is not empty</option>
                                    <option value="is_empty">is empty</option>
                                    <option value="is_true">is true (boolean)</option>
                                    <option value="is_false">is false (boolean)</option>
                                  </optgroup>
                                </select>

                                {/* Value Input with operator-aware placeholder */}
                                {!isUnary ? (
                                  <div className="flex-1 min-w-[140px]">
                                    <input
                                      type="text"
                                      placeholder={
                                        cond.operator === 'in' || cond.operator === 'not_in'
                                          ? 'main, staging, dev'
                                          : cond.operator === 'regex'
                                          ? '^prod-[0-9]+'
                                          : 'value (e.g. refs/heads/main)'
                                      }
                                      value={cond.value}
                                      onChange={(e) => handleUpdateCondition(idx, 'value', e.target.value)}
                                      className="w-full rounded-lg border border-[#2e2e34] bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-emerald-400 outline-none focus:border-purple-500"
                                    />
                                  </div>
                                ) : (
                                  <div className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg bg-zinc-900 text-zinc-500 font-mono text-[11px] italic text-center">
                                    no value needed
                                  </div>
                                )}

                                {/* Remove button */}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCondition(idx)}
                                  className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={() => handleAddCondition()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 text-xs font-bold border border-purple-500/30 transition"
                          >
                            <Plus size={13} />
                            <span>Add Another Condition</span>
                          </button>

                          <span className="text-[11px] text-zinc-400 font-mono">
                            Logic: Deliver IF <strong>{filterStrategy.toUpperCase()}</strong> of the conditions above pass.
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  /* ── DEVELOPER / JSON CODE MODE ── */
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#09090b] p-2.5 rounded-xl border border-[#1f1f23]">
                      <div className="text-[11px] text-zinc-400">
                        <span className="font-bold text-purple-300">Developer Rule JSON:</span> Directly code dictionary rules with scopes & operators.
                      </div>

                      {/* Quick Insert Snippet Buttons */}
                      <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
                        <span className="text-[10px] text-zinc-500 uppercase font-bold">Presets:</span>
                        <button
                          type="button"
                          onClick={() => {
                            const rule = { scope: 'body', property: 'ref', operator: 'equals', value: 'refs/heads/main' };
                            try {
                              const current = JSON.parse(filterCodeText || '[]');
                              setFilterCodeText(JSON.stringify([...current, rule], null, 2));
                            } catch {
                              setFilterCodeText(JSON.stringify([rule], null, 2));
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-purple-300 border border-zinc-700"
                        >
                          + Git Branch
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const rule = { scope: 'body', property: 'data.object.amount', operator: 'greater_than', value: '5000' };
                            try {
                              const current = JSON.parse(filterCodeText || '[]');
                              setFilterCodeText(JSON.stringify([...current, rule], null, 2));
                            } catch {
                              setFilterCodeText(JSON.stringify([rule], null, 2));
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-emerald-300 border border-zinc-700"
                        >
                          + Amount &gt; 5000
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const rule = { scope: 'body', property: 'action', operator: 'in', value: 'opened, synchronize, reopened' };
                            try {
                              const current = JSON.parse(filterCodeText || '[]');
                              setFilterCodeText(JSON.stringify([...current, rule], null, 2));
                            } catch {
                              setFilterCodeText(JSON.stringify([rule], null, 2));
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-blue-300 border border-zinc-700"
                        >
                          + In List
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const rule = { scope: 'headers', property: 'X-GitHub-Event', operator: 'equals', value: 'push' };
                            try {
                              const current = JSON.parse(filterCodeText || '[]');
                              setFilterCodeText(JSON.stringify([...current, rule], null, 2));
                            } catch {
                              setFilterCodeText(JSON.stringify([rule], null, 2));
                            }
                          }}
                          className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono text-amber-300 border border-zinc-700"
                        >
                          + Header
                        </button>
                      </div>
                    </div>

                    <div className="relative">
                      <textarea
                        rows={8}
                        value={filterCodeText}
                        onChange={(e) => setFilterCodeText(e.target.value)}
                        placeholder={`[\n  {\n    "scope": "body",\n    "property": "ref",\n    "operator": "equals",\n    "value": "refs/heads/main"\n  }\n]`}
                        className="w-full p-3 rounded-xl border border-zinc-800 bg-[#070709] font-mono text-xs text-emerald-400 outline-none focus:border-purple-500 custom-scrollbar"
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <div>
                        {(() => {
                          try {
                            const parsed = JSON.parse(filterCodeText);
                            const count = Array.isArray(parsed) ? parsed.length : 1;
                            return (
                              <span className="text-emerald-400 font-mono flex items-center gap-1">
                                <CheckCircle2 size={12} />
                                <span>Valid JSON ({count} rule{count === 1 ? '' : 's'} defined)</span>
                              </span>
                            );
                          } catch {
                            return (
                              <span className="text-rose-400 font-mono flex items-center gap-1">
                                <AlertTriangle size={12} />
                                <span>Invalid JSON syntax</span>
                              </span>
                            );
                          }
                        })()}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          try {
                            const parsed = JSON.parse(filterCodeText);
                            setFilterCodeText(JSON.stringify(parsed, null, 2));
                          } catch {
                            alert('Cannot format invalid JSON.');
                          }
                        }}
                        className="text-purple-400 hover:text-purple-300 font-mono text-[11px] underline"
                      >
                        Format JSON
                      </button>
                    </div>
                  </div>
                )}

                {/* 🧪 IN-MODAL LIVE TEST PLAYGROUND */}
                {showFilterTester && (
                  <div className="rounded-2xl border border-indigo-500/30 bg-[#0d0d12] p-4 space-y-3 shadow-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FlaskConical className="h-4 w-4 text-indigo-400" />
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                          Live Condition Tester
                        </h4>
                      </div>
                      <span className="text-[11px] text-zinc-400">Evaluate conditions in real time</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                          Test Payload Body (JSON)
                        </label>
                        <textarea
                          rows={5}
                          value={testPayloadStr}
                          onChange={(e) => setTestPayloadStr(e.target.value)}
                          className="w-full p-2.5 rounded-xl border border-zinc-800 bg-[#09090b] font-mono text-xs text-zinc-200 outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                          Test Headers (JSON)
                        </label>
                        <textarea
                          rows={5}
                          value={testHeadersStr}
                          onChange={(e) => setTestHeadersStr(e.target.value)}
                          className="w-full p-2.5 rounded-xl border border-zinc-800 bg-[#09090b] font-mono text-xs text-zinc-200 outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-zinc-500">
                        Tests your conditions with the gateway engine
                      </span>
                      <button
                        type="button"
                        disabled={evaluatingTest}
                        onClick={handleRunFilterTest}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition"
                      >
                        <Play size={13} className="fill-current" />
                        <span>{evaluatingTest ? 'Testing...' : 'Test Conditions Now'}</span>
                      </button>
                    </div>

                    {testFilterResult && (
                      <div className={`p-3 rounded-xl border font-sans text-xs ${
                        testFilterResult.passed ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-purple-500/10 border-purple-500/30 text-purple-300'
                      }`}>
                        <div className="font-bold flex items-center gap-2">
                          {testFilterResult.passed ? '✓ PASSED: Webhook would be delivered' : '⊘ FILTERED: Webhook would be dropped'}
                        </div>
                        <p className="font-mono text-[11px] mt-1 break-words opacity-90">{testFilterResult.reason}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* ── 4. PAYLOAD TRANSFORMATION ENGINE ── */}
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-4">
                
                <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 block">
                        4. Payload Transformation (Format Mutation)
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Map incoming webhook fields into your destination's required JSON format.
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {transformEnabled && (
                      <div className="flex items-center rounded-lg border border-[#2e2e34] bg-[#09090b] p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setTransformMode('visual')}
                          className={`px-2.5 py-1 rounded-md font-bold transition ${transformMode === 'visual' ? 'bg-emerald-600 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                        >
                          Visual Field Mapper
                        </button>
                        <button
                          type="button"
                          onClick={() => setTransformMode('json')}
                          className={`px-2.5 py-1 rounded-md font-bold transition ${transformMode === 'json' ? 'bg-emerald-600 text-white shadow' : 'text-zinc-400 hover:text-white'}`}
                        >
                          Raw JSON
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setTransformEnabled(!transformEnabled)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        transformEnabled ? 'bg-emerald-600' : 'bg-zinc-700'
                      }`}
                    >
                      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${transformEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>

                {transformEnabled && (
                  transformMode === 'visual' ? (
                    <div className="space-y-2.5">
                      <div className="max-h-60 overflow-y-auto space-y-2 pr-1.5 custom-scrollbar">
                        {transformMappings.map((mapItem, idx) => (
                          <div key={idx} className="flex items-center gap-2 bg-[#09090b] p-2.5 rounded-xl border border-[#2e2e34]">
                            <div className="flex-1">
                              <label className="text-[10px] font-bold text-zinc-500 uppercase block mb-0.5">
                                Output JSON Key
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. branch"
                                value={mapItem.targetKey}
                                onChange={(e) => handleUpdateTransformMapping(idx, 'targetKey', e.target.value)}
                                className="w-full rounded-lg border border-[#2e2e34] bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-emerald-500"
                              />
                            </div>

                            <ArrowRight size={14} className="text-zinc-500 shrink-0 mt-3" />

                            <div className="flex-1">
                              <label className="text-[10px] font-bold text-zinc-500 uppercase block mb-0.5">
                                Source Token / Field
                              </label>
                              <input
                                type="text"
                                placeholder="$body.ref, $timestamp, etc."
                                value={mapItem.sourceToken}
                                onChange={(e) => handleUpdateTransformMapping(idx, 'sourceToken', e.target.value)}
                                className="w-full rounded-lg border border-[#2e2e34] bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-emerald-400 outline-none focus:border-emerald-500"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRemoveTransformMapping(idx)}
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition mt-3 shrink-0"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => handleAddTransformMapping()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-bold border border-emerald-500/30 transition"
                        >
                          <Plus size={13} />
                          <span>Add Field Mapping</span>
                        </button>

                        <span className="text-[11px] text-zinc-400 font-mono">
                          Supports <code>$body.path</code>, <code>$event_id</code>, <code>$timestamp</code>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <textarea
                        rows={6}
                        value={transformTemplate}
                        onChange={(e) => setTransformTemplate(e.target.value)}
                        className="w-full p-3 rounded-xl border border-[#2e2e34] bg-[#09090b] font-mono text-xs text-emerald-300 outline-none focus:border-emerald-500"
                      />
                    </div>
                  )
                )}
              </div>

              {/* Action Buttons: Cancel & Save */}
              <div className="pt-4 border-t border-[#1f1f23] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-[#2e2e34] bg-[#09090b] px-4 py-2.5 font-bold text-zinc-400 hover:text-white transition"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-purple-600 hover:bg-purple-500 px-5 py-2.5 font-bold text-white shadow-lg transition active:scale-95 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : (editingConfigId ? 'Update Connection' : 'Save Connection')}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
