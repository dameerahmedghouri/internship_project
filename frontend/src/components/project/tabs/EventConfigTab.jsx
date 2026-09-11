import React, { useState, useEffect } from 'react';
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
  ChevronUp
} from 'lucide-react';
import apiClient from '@/api/client';
import { API_ENDPOINTS } from '@/utils/constants';
import { normalizeEventConfigs } from '@/utils/eventConfigUtils';

export default function EventConfigTab({ project, onRefresh }) {
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  
  // Modal state for Add/Edit Event Rule
  const [showModal, setShowModal] = useState(false);
  const [editingConfigId, setEditingConfigId] = useState(null);

  // Filter Rule Live Tester State
  const [showFilterTester, setShowFilterTester] = useState(false);
  const [testPayloadStr, setTestPayloadStr] = useState('{\n  "order_id": "ord_1001",\n  "amount": 150,\n  "status": "paid"\n}');
  const [testHeadersStr, setTestHeadersStr] = useState('{\n  "x-source": "stripe",\n  "user-agent": "Hookdeck/1.0"\n}');
  const [testFilterResult, setTestFilterResult] = useState(null);
  const [evaluatingTest, setEvaluatingTest] = useState(false);

  // Project API Credentials State
  const [apiKey, setApiKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  // Dynamic Event Form State
  const [eventForm, setEventForm] = useState({
    event_type: '',
    target_urls: ['https://api.yourcompany.com/webhooks/orders'],
    payload_rules: [
      { key: 'order_id', type: 'string' },
      { key: 'amount', type: 'number' },
      { key: 'currency', type: 'string' }
    ],
    filters: [],
    filter_strategy: 'and',
    is_active: true,
  });

  const eventConfigs = normalizeEventConfigs(project?.event_configs || []);

  // Fetch project API credentials
  const fetchCredentials = async () => {
    if (!project?.id) return;
    try {
      const { data } = await apiClient.get(`/v1/projects/refresh_keys/${project.id}`);
      if (data?.api_key) setApiKey(data.api_key);
      if (data?.secret_key) setSecretKey(data.secret_key);
    } catch (err) {
      console.warn('Could not load project credentials:', err);
    }
  };

  useEffect(() => {
    fetchCredentials();
  }, [project?.id]);

  const handleRegenerateKeys = async () => {
    if (!project?.id) return;
    if (!window.confirm('Regenerate API Key and HMAC Secret Key for this project? Integrations using previous keys will stop working.')) return;

    setRegenerating(true);
    setFeedback({ type: '', message: '' });
    try {
      const { data } = await apiClient.get(`/v1/projects/refresh_keys/${project.id}?regenerate=true`);
      if (data?.api_key) setApiKey(data.api_key);
      if (data?.secret_key) setSecretKey(data.secret_key);
      setFeedback({ type: 'success', message: '✓ Project API Key & HMAC Secret Key regenerated successfully!' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to regenerate credentials.' });
    } finally {
      setRegenerating(false);
    }
  };

  const copyToClipboard = (text, type) => {
    navigator.clipboard.writeText(text);
    if (type === 'key') {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } else {
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    }
  };

  // Open modal for NEW Event Rule
  const handleOpenAddModal = () => {
    setEditingConfigId(null);
    setEventForm({
      event_type: '',
      target_urls: ['https://api.yourcompany.com/webhooks/events'],
      payload_rules: [
        { key: 'event_id', type: 'string' },
        { key: 'status', type: 'string' }
      ],
      filters: [],
      filter_strategy: 'and',
      is_active: true,
    });
    setTestFilterResult(null);
    setShowFilterTester(false);
    setShowModal(true);
  };

  // Open modal for EDITING / CONFIGURING specific Event Rule
  const handleOpenEditModal = (config) => {
    setEditingConfigId(config.id || config.event_type);
    
    const urls = Array.isArray(config.target_urls) && config.target_urls.length
      ? config.target_urls
      : (Array.isArray(config.metadata_json?.urls) && config.metadata_json.urls.length
        ? config.metadata_json.urls
        : [config.target_url || '']);

    const keys = config.payload_keys || config.metadata_json?.payload_keys || ['order_id'];
    const types = config.payload_types || config.metadata_json?.payload_types || ['string'];

    const rules = keys.map((k, i) => ({
      key: k,
      type: types[i] || 'string',
    }));

    const existingFilters = Array.isArray(config.filters) 
      ? config.filters 
      : (config.filters?.rules || (Array.isArray(config.metadata_json?.filters) ? config.metadata_json.filters : []));
    const existingStrategy = (config.filters && !Array.isArray(config.filters) && config.filters.strategy) || 'and';

    const normalizedFilters = (Array.isArray(existingFilters) ? existingFilters : []).map(f => ({
      scope: f.scope || (f.property?.toLowerCase().startsWith('headers.') ? 'headers' : (f.property?.toLowerCase().startsWith('query.') ? 'query' : 'body')),
      property: f.property || '',
      operator: f.operator || 'equals',
      value: f.value ?? '',
    }));

    setEventForm({
      event_type: config.event_type,
      target_urls: urls,
      payload_rules: rules.length ? rules : [{ key: 'order_id', type: 'string' }],
      filters: normalizedFilters,
      filter_strategy: existingStrategy,
      is_active: config.is_active ?? true,
    });
    setTestFilterResult(null);
    setShowFilterTester(false);
    setShowModal(true);
  };

  // Dynamic URL Input handlers
  const handleAddUrl = () => {
    setEventForm(prev => ({
      ...prev,
      target_urls: [...prev.target_urls, 'https://api.yourcompany.com/webhooks/endpoint'],
    }));
  };

  const handleUpdateUrl = (index, value) => {
    setEventForm(prev => {
      const next = [...prev.target_urls];
      next[index] = value;
      return { ...prev, target_urls: next };
    });
  };

  const handleRemoveUrl = (index) => {
    if (eventForm.target_urls.length <= 1) return;
    setEventForm(prev => ({
      ...prev,
      target_urls: prev.target_urls.filter((_, i) => i !== index),
    }));
  };

  // Dynamic Payload Key Rule handlers
  const handleAddPayloadRule = () => {
    setEventForm(prev => ({
      ...prev,
      payload_rules: [...prev.payload_rules, { key: '', type: 'string' }],
    }));
  };

  const handleUpdatePayloadRule = (index, field, value) => {
    setEventForm(prev => {
      const next = [...prev.payload_rules];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, payload_rules: next };
    });
  };

  // Dynamic Filter Rule handlers
  const handleAddFilter = () => {
    const firstKey = eventForm.payload_rules?.[0]?.key || '';
    setEventForm(prev => ({
      ...prev,
      filters: [
        ...(prev.filters || []),
        { scope: 'body', property: firstKey, operator: 'equals', value: '', isCustom: !firstKey }
      ],
    }));
  };

  const handleUpdateFilter = (index, field, value) => {
    setEventForm(prev => {
      const next = [...(prev.filters || [])];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, filters: next };
    });
  };

  const handleRemoveFilter = (index) => {
    setEventForm(prev => ({
      ...prev,
      filters: (prev.filters || []).filter((_, i) => i !== index),
    }));
  };

  // Run in-modal Live Filter Test against Backend Engine
  const handleRunFilterTest = async () => {
    let payload = {};
    let headers = {};
    try {
      payload = JSON.parse(testPayloadStr);
    } catch {
      alert('Invalid JSON in Sample Payload');
      return;
    }
    try {
      headers = JSON.parse(testHeadersStr || '{}');
    } catch {
      alert('Invalid JSON in Sample Headers');
      return;
    }

    setEvaluatingTest(true);
    setTestFilterResult(null);

    const cleanFilters = (eventForm.filters || [])
      .filter(f => f.property && f.property.trim())
      .map(f => ({
        scope: f.scope || 'body',
        property: f.property.trim(),
        operator: f.operator || 'equals',
        value: f.value ?? '',
      }));

    const filtersPayload = cleanFilters.length
      ? (eventForm.filter_strategy === 'or' ? { strategy: 'or', rules: cleanFilters } : cleanFilters)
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

  // Save Event Rule (Add or Edit)
  const handleSaveEventConfig = async (e) => {
    e.preventDefault();
    if (!eventForm.event_type.trim()) return;

    setSaving(true);
    setFeedback({ type: '', message: '' });

    try {
      const cleanUrls = eventForm.target_urls.map(u => u.trim()).filter(Boolean);
      const safeUrls = cleanUrls.length ? cleanUrls : [];
      
      const cleanKeys = eventForm.payload_rules.map(r => r.key.trim()).filter(Boolean);
      const cleanTypes = eventForm.payload_rules.map(r => r.type);

      const cleanFilters = (eventForm.filters || [])
        .filter(f => f.property && f.property.trim())
        .map(f => ({
          scope: f.scope || 'body',
          property: f.property.trim(),
          operator: f.operator || 'equals',
          value: f.value ?? '',
        }));

      const filtersPayload = cleanFilters.length
        ? (eventForm.filter_strategy === 'or' ? { strategy: 'or', rules: cleanFilters } : cleanFilters)
        : null;

      let updatedConfigs = [];

      if (editingConfigId) {
        // Update existing rule
        updatedConfigs = eventConfigs.map((ec) => {
          if (ec.id === editingConfigId || ec.event_type === editingConfigId) {
            return {
              event_type: eventForm.event_type.trim(),
              target_urls: safeUrls,
              payload_keys: cleanKeys,
              payload_types: cleanTypes,
              filters: filtersPayload,
              is_active: eventForm.is_active,
            };
          }
          return {
            event_type: ec.event_type,
            target_urls: Array.isArray(ec.target_urls) && ec.target_urls.length ? ec.target_urls : (Array.isArray(ec.metadata_json?.urls) && ec.metadata_json.urls.length ? ec.metadata_json.urls : [ec.target_url]),
            payload_keys: ec.payload_keys || ec.metadata_json?.payload_keys || ['event.id'],
            payload_types: ec.payload_types || ec.metadata_json?.payload_types || ['string'],
            filters: ec.filters || ec.metadata_json?.filters || null,
            is_active: ec.is_active ?? true,
          };
        });
      } else {
        // Append new rule
        const existingList = eventConfigs.map((ec) => ({
          event_type: ec.event_type,
          target_urls: Array.isArray(ec.target_urls) && ec.target_urls.length ? ec.target_urls : (Array.isArray(ec.metadata_json?.urls) && ec.metadata_json.urls.length ? ec.metadata_json.urls : [ec.target_url]),
          payload_keys: ec.payload_keys || ec.metadata_json?.payload_keys || ['event.id'],
          payload_types: ec.payload_types || ec.metadata_json?.payload_types || ['string'],
          filters: ec.filters || ec.metadata_json?.filters || null,
          is_active: ec.is_active ?? true,
        }));

        updatedConfigs = [
          ...existingList,
          {
            event_type: eventForm.event_type.trim(),
            target_urls: safeUrls,
            payload_keys: cleanKeys,
            payload_types: cleanTypes,
            filters: filtersPayload,
            is_active: eventForm.is_active,
          },
        ];
      }

      await apiClient.patch(API_ENDPOINTS.PROJECTS.UPDATE(project.id), {
        event_configs: updatedConfigs,
      });

      setFeedback({ 
        type: 'success', 
        message: `✓ Event routing rule "${eventForm.event_type}" ${editingConfigId ? 'updated' : 'configured'} successfully!` 
      });
      setShowModal(false);
      if (onRefresh) onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to save event rule.' });
    } finally {
      setSaving(false);
    }
  };

  // Test Webhook Dispatch for this specific event rule
  const handleTestDispatch = async (eventType, targetUrl) => {
    if (!project?.id) return;
    setTestingId(eventType);
    setFeedback({ type: '', message: '' });
    try {
      await apiClient.post(API_ENDPOINTS.WEBHOOKS.INGEST, {
        project_id: project.id,
        event_type: eventType,
        target_url: targetUrl || 'https://api.yourcompany.com/webhooks/test',
        payload: {
          test: true,
          timestamp: new Date().toISOString(),
          message: `Simulated webhook test dispatch for ${eventType}`
        }
      });
      setFeedback({
        type: 'success',
        message: `✓ Test webhook dispatched successfully for event "${eventType}"!`
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to dispatch test webhook.' });
    } finally {
      setTestingId(null);
    }
  };

  const handleToggleEvent = async (e, eventConfig) => {
    e.stopPropagation();
    setTogglingId(eventConfig.id || eventConfig.event_type);
    setFeedback({ type: '', message: '' });

    try {
      const nextActive = !eventConfig.is_active;
      await apiClient.patch(
        API_ENDPOINTS.PROJECTS.EVENT_UPDATE(project.id, eventConfig.id || eventConfig.event_type),
        { is_active: nextActive }
      );
      setFeedback({
        type: 'success',
        message: `✓ Event "${eventConfig.event_type}" ${nextActive ? 'activated' : 'disabled'}.`,
      });
      if (onRefresh) onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update event state.' });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteEventConfig = async (e, eventConfigId, eventType) => {
    e.stopPropagation();
    if (!window.confirm(`Delete event routing rule "${eventType}"?`)) return;

    setSaving(true);
    try {
      const remainingConfigs = eventConfigs
        .filter((ec) => ec.id !== eventConfigId && ec.event_type !== eventType)
        .map((ec) => ({
          event_type: ec.event_type,
          target_urls: Array.isArray(ec.target_urls) && ec.target_urls.length ? ec.target_urls : (Array.isArray(ec.metadata_json?.urls) && ec.metadata_json.urls.length ? ec.metadata_json.urls : [ec.target_url]),
          payload_keys: ec.payload_keys || ec.metadata_json?.payload_keys || ['event.id'],
          payload_types: ec.payload_types || ec.metadata_json?.payload_types || ['string'],
          is_active: ec.is_active ?? true,
        }));

      await apiClient.patch(API_ENDPOINTS.PROJECTS.UPDATE(project.id), {
        event_configs: remainingConfigs,
      });

      setFeedback({ type: 'success', message: `✓ Event rule "${eventType}" deleted.` });
      if (onRefresh) onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to delete event rule.' });
    } finally {
      setSaving(false);
    }
  };

  // Generate Sample Pretty JSON string for payload preview
  const generateSampleJson = () => {
    const sample = {};
    eventForm.payload_rules.forEach((r) => {
      if (!r.key) return;
      if (r.type === 'number') sample[r.key] = 149.99;
      else if (r.type === 'boolean') sample[r.key] = true;
      else if (r.type === 'object') sample[r.key] = { id: 'obj_1' };
      else if (r.type === 'array') sample[r.key] = ['item_1', 'item_2'];
      else sample[r.key] = `val_${r.key}_sample`;
    });
    return JSON.stringify(sample, null, 2);
  };

  return (
    <div className="flex flex-col gap-6 font-sans select-none">
      {/* Toast Alert */}
      {feedback.message && (
        <div
          className={`rounded-2xl p-4 text-xs font-semibold flex items-center justify-between border ${
            feedback.type === 'error'
              ? 'bg-rose-500/10 text-rose-500 border-rose-500/30'
              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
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

      {/* Header Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[#1f1f23] bg-[#121214] p-6 shadow-xl">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
            <Sliders className="h-5 w-5 text-emerald-400" />
            Configured Webhook Events Directory ({eventConfigs.length})
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Click any event row below to open its dedicated configuration page & payload schema inspector
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-medium text-white shadow-sm transition active:scale-95 shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add New Event Rule</span>
        </button>
      </div>

      {/* 🚀 Clean Line-by-Line Stacked Event List (Clickable row to open event detail page!) */}
      <div className="rounded-2xl border border-[#1f1f23] bg-[#121214] p-6 shadow-xl">
        {eventConfigs.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center text-center text-xs text-zinc-400">
            <Sliders className="h-8 w-8 text-zinc-400 mb-2" />
            <p className="font-semibold text-zinc-300">No webhook events configured yet</p>
            <p className="text-zinc-500 mt-1">Click 'Add New Event Rule' above to create your first event hook.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {eventConfigs.map((config) => {
              const urls = Array.isArray(config.target_urls) && config.target_urls.length
                ? config.target_urls
                : (Array.isArray(config.metadata_json?.urls) && config.metadata_json.urls.length
                  ? config.metadata_json.urls
                  : [config.target_url || 'https://api.yourcompany.com/webhooks']);

              const keys = config.payload_keys || config.metadata_json?.payload_keys || ['order_id'];
              const primaryUrl = urls[0] || 'https://api.yourcompany.com/webhooks';

              return (
                <div
                  key={config.id || config.event_type}
                  onClick={() => handleOpenEditModal(config)}
                  className="group relative flex items-center justify-between gap-4 rounded-xl border border-[#1f1f23] bg-[#09090b] p-4 shadow-sm hover:border-zinc-700 hover:bg-[#18181b] transition-all duration-150 cursor-pointer"
                >
                  {/* Left: Event Type Name & Active Status ONLY */}
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-400 font-extrabold text-xs shrink-0">
                      ⚡
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm font-semibold text-white group-hover:text-emerald-400 transition">
                        {config.event_type}
                      </span>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-medium ${
                        config.is_active ?? true
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}>
                        {config.is_active ?? true ? 'Active' : 'Disabled'}
                      </span>
                      {/* Filter Rules Badge if present */}
                      {(() => {
                        const fCount = Array.isArray(config.filters) ? config.filters.length : (config.filters?.rules?.length || config.metadata_json?.filters?.length || 0);
                        if (fCount > 0) {
                          return (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/15 text-purple-400 border border-purple-500/30">
                              <Filter className="h-2.5 w-2.5" />
                              {fCount} {fCount === 1 ? 'Filter' : 'Filters'} Active
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex items-center justify-end gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleToggleEvent(e, config)}
                      className={`inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        config.is_active ?? true
                          ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                      }`}
                    >
                      {config.is_active ?? true ? 'Disable' : 'Enable'}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleDeleteEventConfig(e, config.id, config.event_type)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition"
                      title="Delete Event Rule"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>

                    <div className="flex items-center gap-1 text-xs font-bold text-indigo-500 group-hover:translate-x-1 transition-transform pl-1">
                      <span>Configure</span>
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 🛠️ DEDICATED EVENT CONFIGURATION & SCHEMA PAGE / MODAL */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 custom-scrollbar">
            <div className="sticky top-0 z-10 -mx-5 mb-4 flex items-center justify-between border-b border-zinc-100 bg-white/95 px-5 py-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
              <div>
                <h3 className="text-base font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
                  <Sliders className="h-5 w-5 text-emerald-500" />
                  {editingConfigId ? `Event Configuration Page: "${eventForm.event_type}"` : 'Configure New Webhook Event Rule'}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">Configure target URLs, custom payload keys, and sample schema JSON</p>
              </div>

              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEventConfig} className="space-y-6 text-xs font-sans">
              {/* Event Type Name */}
              <div>
                <label className="block font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider mb-1">
                  Event Type Name * (e.g. order.created, user.signup, payment.succeeded)
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. order.created"
                  value={eventForm.event_type}
                  onChange={(e) => setEventForm((prev) => ({ ...prev, event_type: e.target.value }))}
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-white font-mono font-bold"
                />
              </div>

              {/* 🌐 MULTIPLE TARGET ENDPOINT URLS */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Globe className="h-4 w-4 text-emerald-500" />
                    Target Destination Endpoint URLs ({eventForm.target_urls.length})
                  </label>

                  <button
                    type="button"
                    onClick={handleAddUrl}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Target URL</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {eventForm.target_urls.map((url, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="url"
                        required
                        placeholder="https://api.yourcompany.com/webhooks"
                        value={url}
                        onChange={(e) => handleUpdateUrl(idx, e.target.value)}
                        className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 font-mono text-emerald-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-emerald-400 outline-none focus:border-emerald-500"
                      />
                      {eventForm.target_urls.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveUrl(idx)}
                          className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-xl transition"
                          title="Remove URL"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* 💻 MULTIPLE PAYLOAD VALIDATION KEYS & TYPES */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Code2 className="h-4 w-4 text-indigo-400" />
                    Expected Payload Validation Keys ({eventForm.payload_rules.length})
                  </label>

                  <button
                    type="button"
                    onClick={handleAddPayloadRule}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Schema Field</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {eventForm.payload_rules.map((rule, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        required
                        placeholder="Key Name (e.g. order_id)"
                        value={rule.key}
                        onChange={(e) => handleUpdatePayloadRule(idx, 'key', e.target.value)}
                        className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 font-mono text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white"
                      />

                      <select
                        value={rule.type}
                        onChange={(e) => handleUpdatePayloadRule(idx, 'type', e.target.value)}
                        className="w-32 rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-zinc-900 outline-none focus:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white"
                      >
                        <option value="string">string</option>
                        <option value="number">number</option>
                        <option value="boolean">boolean</option>
                        <option value="object">object</option>
                        <option value="array">array</option>
                      </select>

                      {eventForm.payload_rules.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePayloadRule(idx)}
                          className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-xl transition"
                          title="Remove Key Field"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* 🎯 Dynamic Filter Rules (Hookdeck Enterprise Engine) */}
              <div className="rounded-2xl border border-purple-500/20 bg-purple-500/5 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <label className="font-bold text-purple-700 dark:text-purple-300 uppercase tracking-wider flex items-center gap-1.5 text-xs">
                      <Filter className="h-3.5 w-3.5" />
                      Dynamic Filter Rules (Hookdeck Engine)
                    </label>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Conditionally route or drop webhooks. Evaluate against Body, Headers, or Query params before forwarding.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Strategy toggle */}
                    <div className="flex items-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setEventForm(prev => ({ ...prev, filter_strategy: 'and' }))}
                        className={`px-2.5 py-1 rounded-md font-semibold transition ${eventForm.filter_strategy === 'and' ? 'bg-purple-600 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                      >
                        Match ALL (AND)
                      </button>
                      <button
                        type="button"
                        onClick={() => setEventForm(prev => ({ ...prev, filter_strategy: 'or' }))}
                        className={`px-2.5 py-1 rounded-md font-semibold transition ${eventForm.filter_strategy === 'or' ? 'bg-purple-600 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                      >
                        Match ANY (OR)
                      </button>
                    </div>

                    {/* Test Playground Toggle Button */}
                    <button
                      type="button"
                      onClick={() => setShowFilterTester(!showFilterTester)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-bold transition text-[11px] ${
                        showFilterTester
                          ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                          : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-purple-500'
                      }`}
                    >
                      <FlaskConical className="h-3.5 w-3.5 text-indigo-400" />
                      <span>{showFilterTester ? 'Hide Tester' : 'Live Filter Tester'}</span>
                      {showFilterTester ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>

                    <button
                      type="button"
                      onClick={handleAddFilter}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-1.5 font-bold text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 transition text-[11px]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add Filter Rule</span>
                    </button>
                  </div>
                </div>

                {/* Filter Rules List */}
                {(!eventForm.filters || eventForm.filters.length === 0) ? (
                  <div className="p-3 text-center rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500">
                    No active filter conditions. All incoming payloads for this event type will be delivered.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {eventForm.filters.map((filter, fIdx) => {
                      const configuredKeys = (eventForm.payload_rules || []).filter(r => r.key && r.key.trim());
                      const matchedRule = configuredKeys.find(r => r.key.trim() === (filter.property || '').trim());
                      const configuredType = matchedRule?.type || null;
                      const isUnary = ['exists', 'not_exists', 'is_null', 'is_not_null', 'is_empty', 'is_not_empty', 'is_true', 'is_false'].includes(filter.operator);

                      // Check for real-time type mismatches
                      let typeAlert = null;
                      if (configuredType && filter.property) {
                        const rawType = configuredType.toLowerCase();
                        const op = filter.operator || 'equals';
                        const val = String(filter.value ?? '').trim();

                        if (rawType.includes('str') && ['greater_than', 'less_than', 'gte', 'lte'].includes(op)) {
                          typeAlert = {
                            color: 'amber',
                            text: `Key "${filter.property}" is configured as String, but you selected a numeric operator (${op}). Non-numeric string data will fail evaluation.`
                          };
                        } else if ((rawType.includes('num') || rawType.includes('int') || rawType.includes('float')) && 
                                   val && isNaN(Number(val)) && !isUnary && !['is_type', 'in', 'not_in', 'regex'].includes(op)) {
                          typeAlert = {
                            color: 'rose',
                            text: `Key "${filter.property}" is configured as Number, but entered value "${val}" is not a valid number.`
                          };
                        } else if (rawType.includes('bool') && val && !['true', 'false', '1', '0'].includes(val.toLowerCase()) && !isUnary && op !== 'is_type') {
                          typeAlert = {
                            color: 'purple',
                            text: `Key "${filter.property}" is configured as Boolean. Enter "true" or "false", or use operator "is true / is false".`
                          };
                        }
                      }

                      return (
                        <div key={fIdx} className="space-y-1.5 bg-white dark:bg-zinc-900 p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                            {/* Scope Selector */}
                            <select
                              value={filter.scope || 'body'}
                              onChange={(e) => {
                                handleUpdateFilter(fIdx, 'scope', e.target.value);
                                if (e.target.value === 'body' && configuredKeys.length > 0) {
                                  handleUpdateFilter(fIdx, 'property', configuredKeys[0].key);
                                  handleUpdateFilter(fIdx, 'isCustom', false);
                                }
                              }}
                              className="w-28 rounded-lg border border-zinc-200 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5 font-sans font-bold text-xs text-purple-600 dark:text-purple-400 outline-none focus:border-purple-500 shrink-0"
                            >
                              <option value="body">📦 Body</option>
                              <option value="headers">🏷️ Headers</option>
                              <option value="query">🔍 Query</option>
                            </select>

                            {/* Property Selector: Dropdown from Schema Keys OR Custom dot-path input */}
                            {filter.scope === 'body' ? (
                              !filter.isCustom && configuredKeys.length > 0 ? (
                                <div className="flex-1 min-w-[180px] flex items-center gap-1.5">
                                  <select
                                    value={matchedRule ? filter.property : '__custom__'}
                                    onChange={(e) => {
                                      if (e.target.value === '__custom__') {
                                        handleUpdateFilter(fIdx, 'isCustom', true);
                                      } else {
                                        handleUpdateFilter(fIdx, 'property', e.target.value);
                                        handleUpdateFilter(fIdx, 'isCustom', false);
                                      }
                                    }}
                                    className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500"
                                  >
                                    <optgroup label="Configured Payload Keys">
                                      {configuredKeys.map((rule, rIdx) => (
                                        <option key={rIdx} value={rule.key}>
                                          {rule.key} ({rule.type})
                                        </option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Custom Dot-Path">
                                      <option value="__custom__">✏️ Custom property path...</option>
                                    </optgroup>
                                  </select>

                                  {configuredType && (
                                    <span className={`text-[10px] font-mono font-semibold px-2 py-1 rounded-md border shrink-0 ${
                                      configuredType.includes('num') || configuredType.includes('int') || configuredType.includes('float')
                                        ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                                        : configuredType.includes('bool')
                                        ? 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                                        : configuredType.includes('arr') || configuredType.includes('list')
                                        ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                                        : configuredType.includes('obj')
                                        ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'
                                        : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    }`}>
                                      {configuredType}
                                    </span>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => handleUpdateFilter(fIdx, 'isCustom', true)}
                                    title="Type custom dot-notation path"
                                    className="p-1 text-zinc-400 hover:text-purple-400 rounded transition shrink-0"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex-1 min-w-[180px] flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    required
                                    placeholder="key path (e.g. status, user.id)"
                                    value={filter.property}
                                    onChange={(e) => handleUpdateFilter(fIdx, 'property', e.target.value)}
                                    className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500"
                                  />
                                  {configuredKeys.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleUpdateFilter(fIdx, 'isCustom', false);
                                        if (!matchedRule && configuredKeys.length > 0) {
                                          handleUpdateFilter(fIdx, 'property', configuredKeys[0].key);
                                        }
                                      }}
                                      title="Pick from configured keys"
                                      className="text-[11px] font-sans font-semibold text-purple-500 dark:text-purple-400 hover:underline px-1.5 py-0.5 shrink-0"
                                    >
                                      Select Key
                                    </button>
                                  )}
                                </div>
                              )
                            ) : filter.scope === 'headers' ? (
                              <input
                                type="text"
                                required
                                placeholder="header (e.g. x-event, content-type)"
                                value={filter.property}
                                onChange={(e) => handleUpdateFilter(fIdx, 'property', e.target.value)}
                                className="flex-1 min-w-[150px] rounded-lg border border-zinc-200 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500"
                              />
                            ) : (
                              <input
                                type="text"
                                required
                                placeholder="param (e.g. source, env)"
                                value={filter.property}
                                onChange={(e) => handleUpdateFilter(fIdx, 'property', e.target.value)}
                                className="flex-1 min-w-[150px] rounded-lg border border-zinc-200 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500"
                              />
                            )}

                            {/* Operator Selector with Coding Optgroups */}
                            <select
                              value={filter.operator || 'equals'}
                              onChange={(e) => handleUpdateFilter(fIdx, 'operator', e.target.value)}
                              className="w-44 rounded-lg border border-zinc-200 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500 shrink-0"
                            >
                              <optgroup label="Coding Comparisons">
                                <option value="equals">== (equals)</option>
                                <option value="not_equals">!= (not equals)</option>
                                <option value="greater_than">&gt; (greater than)</option>
                                <option value="less_than">&lt; (less than)</option>
                                <option value="gte">&gt;= (greater or eq)</option>
                                <option value="lte">&lt;= (less or eq)</option>
                              </optgroup>
                              <optgroup label="Text & String Methods">
                                <option value="contains">contains</option>
                                <option value="not_contains">not contains</option>
                                <option value="starts_with">starts with</option>
                                <option value="ends_with">ends with</option>
                                <option value="regex">regex pattern</option>
                              </optgroup>
                              <optgroup label="Lists & Arrays">
                                <option value="in">is in (list)</option>
                                <option value="not_in">is not in (list)</option>
                              </optgroup>
                              <optgroup label="Null, Presence & Types">
                                <option value="exists">exists</option>
                                <option value="not_exists">not exists</option>
                                <option value="is_null">is null</option>
                                <option value="is_not_null">is not null</option>
                                <option value="is_empty">is empty</option>
                                <option value="is_not_empty">is not empty</option>
                                <option value="is_true">is true</option>
                                <option value="is_false">is false</option>
                                <option value="is_type">typeof (type check)</option>
                              </optgroup>
                            </select>

                            {/* Value Input */}
                            {isUnary ? (
                              <div className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/60 text-zinc-400 font-mono text-[11px] italic text-center">
                                no value needed
                              </div>
                            ) : filter.operator === 'is_type' ? (
                              <select
                                value={filter.value || 'string'}
                                onChange={(e) => handleUpdateFilter(fIdx, 'value', e.target.value)}
                                className="flex-1 min-w-[120px] rounded-lg border border-zinc-200 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500"
                              >
                                <option value="string">string</option>
                                <option value="number">number</option>
                                <option value="boolean">boolean</option>
                                <option value="array">array / list</option>
                                <option value="object">object / dict</option>
                              </select>
                            ) : (
                              <input
                                type="text"
                                placeholder={
                                  ['in', 'not_in'].includes(filter.operator)
                                    ? 'comma-separated (e.g. paid, active)'
                                    : filter.operator === 'regex'
                                    ? 'regex (e.g. ^ord_\\d+$)'
                                    : (configuredType && (configuredType.includes('num') || configuredType.includes('int') || configuredType.includes('float')))
                                    ? 'numeric (e.g. 100, 49.99)'
                                    : (configuredType && configuredType.includes('bool'))
                                    ? 'true or false'
                                    : 'value (e.g. active, 100)'
                                }
                                value={filter.value ?? ''}
                                onChange={(e) => handleUpdateFilter(fIdx, 'value', e.target.value)}
                                className="flex-1 min-w-[130px] rounded-lg border border-zinc-200 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 font-mono text-xs text-zinc-900 dark:text-white outline-none focus:border-purple-500"
                              />
                            )}

                            <button
                              type="button"
                              onClick={() => handleRemoveFilter(fIdx)}
                              className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg transition shrink-0"
                              title="Remove Filter Rule"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          {/* Real-time Type Mismatch Warning Alert */}
                          {typeAlert && (
                            <div className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-sans border ${
                              typeAlert.color === 'rose'
                                ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
                                : typeAlert.color === 'purple'
                                ? 'bg-purple-500/10 border-purple-500/30 text-purple-600 dark:text-purple-400'
                                : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
                            }`}>
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                <strong>Type Notice:</strong> {typeAlert.text}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 🧪 INTERACTIVE IN-MODAL LIVE FILTER TEST PLAYGROUND */}
                {showFilterTester && (
                  <div className="rounded-2xl border border-indigo-500/30 bg-[#0d0d12] p-4 space-y-3.5 shadow-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FlaskConical className="h-4 w-4 text-indigo-400" />
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                          Live Filter Test Playground
                        </h4>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setTestPayloadStr(generateSampleJson());
                          setTestHeadersStr('{\n  "x-source": "stripe",\n  "content-type": "application/json"\n}');
                        }}
                        className="text-[11px] font-semibold text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>Load Sample Schema Data</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                          Test Payload JSON (Body)
                        </label>
                        <textarea
                          rows={5}
                          value={testPayloadStr}
                          onChange={(e) => setTestPayloadStr(e.target.value)}
                          className="w-full p-2.5 rounded-xl border border-zinc-800 bg-[#09090b] font-mono text-xs text-zinc-200 outline-none focus:border-indigo-500 custom-scrollbar resize-y"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                          Test Headers JSON (Headers)
                        </label>
                        <textarea
                          rows={5}
                          value={testHeadersStr}
                          onChange={(e) => setTestHeadersStr(e.target.value)}
                          className="w-full p-2.5 rounded-xl border border-zinc-800 bg-[#09090b] font-mono text-xs text-zinc-200 outline-none focus:border-indigo-500 custom-scrollbar resize-y"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-zinc-500">
                        Tests current rule list against sample data with exact gateway filter logic
                      </span>

                      <button
                        type="button"
                        disabled={evaluatingTest}
                        onClick={handleRunFilterTest}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow transition active:scale-95 disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>{evaluatingTest ? 'Evaluating...' : 'Evaluate Filters'}</span>
                      </button>
                    </div>

                    {/* Test Result Evaluation Card */}
                    {testFilterResult && (
                      <div className={`p-3.5 rounded-xl border space-y-2.5 font-sans ${
                        testFilterResult.passed
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-purple-500/10 border-purple-500/30 text-purple-300'
                      }`}>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {testFilterResult.passed ? (
                              <CheckCircle className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <Filter className="h-4 w-4 text-purple-400" />
                            )}
                            <span className="text-xs font-bold">
                              {testFilterResult.passed ? '✓ PASSED (ACCEPTED)' : '⊘ FILTERED (DROPPED)'}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono opacity-80">
                            {testFilterResult.passed ? 'Webhook would be dispatched' : 'Webhook would be dropped without enqueueing'}
                          </span>
                        </div>

                        <p className="text-xs font-mono bg-black/30 p-2 rounded-lg break-all">
                          {testFilterResult.reason}
                        </p>

                        {/* Individual Rule Breakdown */}
                        {testFilterResult.evaluations && testFilterResult.evaluations.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-white/10">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                              Rule-by-Rule Breakdown:
                            </span>
                            {testFilterResult.evaluations.map((ev, eIdx) => (
                              <div key={eIdx} className="flex items-center justify-between text-[11px] font-mono bg-black/20 px-2.5 py-1.5 rounded-md">
                                <div className="flex items-center gap-2">
                                  {ev.passed ? (
                                    <span className="text-emerald-400 font-bold">✓</span>
                                  ) : (
                                    <span className="text-rose-400 font-bold">✗</span>
                                  )}
                                  <span className="text-zinc-300">
                                    [{ev.rule?.scope || 'body'}] {ev.rule?.property} {ev.rule?.operator} {ev.rule?.value ? `"${ev.rule.value}"` : ''}
                                  </span>
                                </div>
                                <span className={ev.passed ? 'text-emerald-400' : 'text-rose-400'}>
                                  {ev.reason}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Event Info Status Card */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 text-xs font-mono">
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-zinc-900 dark:text-white">{eventForm.event_type || 'order.done'}</span>
                  <span className="text-zinc-400">•</span>
                  <span className="text-indigo-600 dark:text-indigo-400 font-bold">Node #{project?.id || '10'}</span>
                </div>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Active
                </span>
              </div>

              {/* Action Buttons: Cancel & Save/Update */}
              <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 font-semibold text-zinc-600 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:text-white transition"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 font-bold text-white shadow-lg transition active:scale-95 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : (editingConfigId ? 'Update Event Configuration' : 'Save Event Rule')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
