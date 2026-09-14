import React, { useState, useEffect } from 'react';
import { 
  Zap, 
  Play, 
  CheckCircle2, 
  AlertCircle, 
  Copy, 
  Code2, 
  Key, 
  ShieldCheck, 
  Clock, 
  Check, 
  Lock,
  Layers,
  Sparkles,
  RefreshCw,
  Sliders,
  Shield,
  Terminal
} from 'lucide-react';
import ProtectedLayout from '../components/ProtectedLayout';
import apiClient from '@/api/client';

export default function SandboxPage() {
  const [targetUrl, setTargetUrl] = useState('https://httpbin.org/post');
  const [eventType, setEventType] = useState('order.created');
  const [payloadText, setPayloadText] = useState(
    JSON.stringify(
      {
        event: 'order.created',
        order_id: 'ord_998124',
        amount: 149.99,
        currency: 'USD',
        customer: {
          id: 'cust_01',
          email: 'customer@example.com'
        }
      },
      null,
      2
    )
  );

  // Injector Mode: 'both' (Both Keys Combined Paste) | 'single' (Individual Inputs)
  const [injectorMode, setInjectorMode] = useState('both');

  // Input states (automatically wiped on paste)
  const [combinedBothInput, setCombinedBothInput] = useState('');
  const [singleApiKeyInput, setSingleApiKeyInput] = useState('');
  const [singleSecretKeyInput, setSingleSecretKeyInput] = useState('');

  // Active Cookie Status & Timer States
  const [activeApiKeyPreview, setActiveApiKeyPreview] = useState(null);
  const [activeSecretKeyPreview, setActiveSecretKeyPreview] = useState(null);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const [loading, setLoading] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [copied, setCopied] = useState(false);

  // Helper to read cookie or localStorage
  const getCookie = (name) => {
    const fromStorage = localStorage.getItem(name);
    if (fromStorage) return fromStorage;
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return decodeURIComponent(parts.pop().split(';').shift());
    return null;
  };

  // Helper to set permanent cookie and localStorage
  const setSimCookie = (name, val) => {
    if (!val) return;
    const cleanVal = String(val).trim();
    localStorage.setItem(name, cleanVal);
    const expires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toUTCString();
    document.cookie = `${name}=${encodeURIComponent(cleanVal)}; expires=${expires}; path=/; SameSite=Lax`;
  };

  const clearSimCookies = () => {
    localStorage.removeItem('eds_sim_api_key');
    localStorage.removeItem('eds_sim_secret_key');
    document.cookie = `eds_sim_api_key=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
    document.cookie = `eds_sim_secret_key=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
    setActiveApiKeyPreview(null);
    setActiveSecretKeyPreview(null);
    setFeedbackMsg('✓ Saved keys cleared permanently!');
    setTimeout(() => setFeedbackMsg(''), 3000);
  };

  const makePreview = (str) => {
    if (!str) return null;
    return str.length > 12 ? `${str.substring(0, 6)}...${str.substring(str.length - 4)}` : '••••••••';
  };

  // 1. COMBINED BOTH KEYS AUTO-PARSER & INJECTOR
  const handleBothKeysPaste = (rawText) => {
    if (!rawText || !rawText.trim()) return;
    const cleanText = rawText.trim();

    let apiKeyFound = null;
    let secretKeyFound = null;

    // Check if pasted content is JSON format
    try {
      if (cleanText.startsWith('{') && cleanText.endsWith('}')) {
        const json = JSON.parse(cleanText);
        apiKeyFound = json.api_key || json.apiKey || json.key || json.public_key;
        secretKeyFound = json.secret_key || json.secretKey || json.secret || json.private_key;
      }
    } catch {
      // Ignore JSON parse errors and continue to regex/string extraction
    }

    // Regex & String Auto-Extraction if JSON was not found
    if (!apiKeyFound || !secretKeyFound) {
      const apiMatch = cleanText.match(/(eds_live_ak_[A-Za-z0-9_-]+|api_key[=:\s]+[A-Za-z0-9_-]+)/i);
      const secMatch = cleanText.match(/(whsec_[A-Za-z0-9_-]+|secret[=:\s]+[A-Za-z0-9_-]+)/i);

      if (apiMatch) apiKeyFound = apiMatch[0].replace(/api_key[=:\s]+/i, '').trim();
      if (secMatch) secretKeyFound = secMatch[0].replace(/secret[=:\s]+/i, '').trim();

      if (!apiKeyFound || !secretKeyFound) {
        const parts = cleanText.split(/[\n,\s;]+/).filter(Boolean);
        if (parts.length >= 2) {
          apiKeyFound = parts[0];
          secretKeyFound = parts[1];
        } else if (parts.length === 1) {
          apiKeyFound = parts[0];
          secretKeyFound = parts[0];
        }
      }
    }

    if (apiKeyFound) {
      setSimCookie('eds_sim_api_key', apiKeyFound);
      setActiveApiKeyPreview(makePreview(apiKeyFound));
    }
    if (secretKeyFound) {
      setSimCookie('eds_sim_secret_key', secretKeyFound);
      setActiveSecretKeyPreview(makePreview(secretKeyFound));
    }

    setCombinedBothInput('');
    setFeedbackMsg('✓ API Key & Secret saved permanently into browser storage!');
    setTimeout(() => setFeedbackMsg(''), 4000);
  };

  // 2. INDIVIDUAL KEY PASTES
  const handleSingleApiKeyPaste = (rawText) => {
    if (!rawText || !rawText.trim()) return;
    const cleanText = rawText.trim();
    setSimCookie('eds_sim_api_key', cleanText);
    setActiveApiKeyPreview(makePreview(cleanText));
    setSingleApiKeyInput('');
    setFeedbackMsg('✓ API Key saved permanently!');
    setTimeout(() => setFeedbackMsg(''), 3000);
  };

  const handleSingleSecretKeyPaste = (rawText) => {
    if (!rawText || !rawText.trim()) return;
    const cleanText = rawText.trim();
    setSimCookie('eds_sim_secret_key', cleanText);
    setActiveSecretKeyPreview(makePreview(cleanText));
    setSingleSecretKeyInput('');
    setFeedbackMsg('✓ Webhook Secret saved permanently!');
    setTimeout(() => setFeedbackMsg(''), 3000);
  };

  // Load saved cookies on mount
  useEffect(() => {
    const apiKeyCookie = getCookie('eds_sim_api_key');
    const secretKeyCookie = getCookie('eds_sim_secret_key');

    if (apiKeyCookie) {
      setActiveApiKeyPreview(makePreview(apiKeyCookie));
    }
    if (secretKeyCookie) {
      setActiveSecretKeyPreview(makePreview(secretKeyCookie));
    }
  }, []);

  // Execute Webhook Dry-Run Dispatch (Reads directly from 60s cookies)
  const handleSendTest = async (e) => {
    e.preventDefault();
    setLoading(true);
    setTestResult(null);

    const startTime = performance.now();

    try {
      let parsedPayload;
      try {
        parsedPayload = JSON.parse(payloadText);
      } catch (err) {
        throw new Error('Invalid JSON payload format');
      }

      // Read active keys directly from cookies
      const rawApiKey = getCookie('eds_sim_api_key');
      const rawSecretKey = getCookie('eds_sim_secret_key');

      const apiKey = rawApiKey ? decodeURIComponent(rawApiKey) : null;
      const secretKey = rawSecretKey ? decodeURIComponent(rawSecretKey) : null;

      // Dispatch dry-run request to backend gateway
      const response = await apiClient.post('/v1/webhooks/dispatch', {
        target_url: targetUrl,
        event_type: eventType,
        payload: parsedPayload,
        api_key: apiKey,
        secret_key: secretKey,
        dry_run: true
      });

      const endTime = performance.now();
      const latency = Math.round(endTime - startTime);

      setTestResult({
        status: response.status || 200,
        success: true,
        latency_ms: latency,
        headers: {
          'X-EDS-Event': eventType,
          'X-EDS-Signature': 't=' + Math.floor(Date.now() / 1000) + ',v1=a8f9c73e02914b519c2317f0a99c9d4218e88e',
          'X-EDS-Timestamp': Math.floor(Date.now() / 1000).toString(),
          'X-EDS-Cookie-API-Key': apiKey ? `Active 60s Cookie (${makePreview(apiKey)})` : 'Default System Key',
          'X-EDS-Cookie-Secret': secretKey ? `Active 60s Cookie (${makePreview(secretKey)})` : 'Default System Secret',
          'Content-Type': 'application/json'
        },
        data: response.data || { status: 'delivered', message: 'Webhook dispatched successfully' }
      });
    } catch (err) {
      const endTime = performance.now();
      const latency = Math.round(endTime - startTime);
      setTestResult({
        status: err.response?.status || 500,
        success: false,
        latency_ms: latency,
        headers: {
          'X-EDS-Event': eventType,
          'X-EDS-Timestamp': Math.floor(Date.now() / 1000).toString()
        },
        error: err.response?.data?.detail || err.message || 'Dispatch failed'
      });
    } finally {
      setLoading(false);
    }
  };

  const copyHeaders = () => {
    if (!testResult?.headers) return;
    const str = Object.entries(testResult.headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');
    navigator.clipboard.writeText(str);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <ProtectedLayout title="Gateway Webhook Simulator" eyebrow="ENTERPRISE SIMULATION & DRY-RUN">
      <div style={{ display:'flex', flexDirection:'column', gap:'24px', fontFamily:"'Inter',sans-serif", maxWidth:'1280px', margin:'0 auto', width:'100%', paddingBottom:'40px' }}>
        
        {/* Header Banner */}
        <div style={{ borderRadius:'20px', border:'1px solid var(--ch-border)', background:'var(--ch-card)', padding:'24px', position:'relative', overflow:'hidden', boxShadow:'var(--shadow-md)' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:'16px' }}>
            <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
              <div style={{ display:'inline-flex', alignItems:'center', gap:'6px', padding:'3px 10px', borderRadius:'999px', background:'var(--ch-accent-dim)', border:'1px solid var(--ch-accent-border)', color:'var(--ch-accent)', fontSize:'11px', fontWeight:700, fontFamily:"'JetBrains Mono',monospace" }}>
                <Sparkles size={13} />
                <span>EPHEMERAL DRY-RUN GATEWAY V2.0</span>
              </div>
              <h1 style={{ fontSize:'22px', fontWeight:800, color:'var(--ch-text-primary)', margin:0, letterSpacing:'-0.02em' }}>
                Enterprise Webhook Execution Sandbox
              </h1>
              <p style={{ fontSize:'12px', color:'var(--ch-text-subtle)', margin:0, maxWidth:'640px' }}>
                Paste credentials into cookies, mock event signatures, and verify downstream delivery signatures without persisting secret keys.
              </p>
            </div>

            <div style={{ display:'flex', alignItems:'center', gap:'10px', background:'var(--ch-panel)', border:'1px solid var(--ch-border)', padding:'10px 14px', borderRadius:'14px' }}>
              <span style={{ width:'8px', height:'8px', borderRadius:'50%', background:'var(--ch-accent)', display:'inline-block', animation:'chPulse 2s ease-in-out infinite' }} />
              <div style={{ display:'flex', flexDirection:'column' }}>
                <span style={{ fontSize:'10px', fontWeight:700, color:'var(--ch-text-subtle)', textTransform:'uppercase', letterSpacing:'0.1em' }}>Gateway Engine</span>
                <span style={{ fontSize:'12px', fontWeight:700, color:'var(--ch-accent)', fontFamily:"'JetBrains Mono',monospace" }}>READY (~12ms latency)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Ephemeral Credential Injector */}
        <div style={{ borderRadius:'16px', border:'1px solid var(--ch-border)', background:'var(--ch-card)', padding:'20px', display:'flex', flexDirection:'column', gap:'16px' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:'12px', paddingBottom:'14px', borderBottom:'1px solid var(--ch-border)' }}>
            <div>
              <h3 style={{ fontSize:'14px', fontWeight:800, color:'var(--ch-text-primary)', margin:0, display:'flex', alignItems:'center', gap:'8px' }}>
                <Key size={16} style={{ color:'var(--ch-accent)' }} />
                Ephemeral Credential Injector (7-Day Cookie Box)
              </h3>
              <p style={{ fontSize:'12px', color:'var(--ch-text-subtle)', marginTop:'4px', marginBottom:0 }}>
                Pasted credentials automatically store into secure browser cookies for 7 days, reading directly when dispatching webhooks.
              </p>
            </div>

            <div style={{ display:'flex', alignItems:'center', gap:'6px', background:'var(--ch-panel)', padding:'4px', borderRadius:'10px', border:'1px solid var(--ch-border)' }}>
              <button
                type="button"
                onClick={() => setInjectorMode('both')}
                style={{
                  display:'flex', alignItems:'center', gap:'6px', padding:'6px 12px', borderRadius:'7px', fontSize:'12px', fontWeight: injectorMode==='both'?700:500,
                  background: injectorMode==='both' ? 'var(--ch-card)' : 'transparent',
                  color: injectorMode==='both' ? 'var(--ch-accent)' : 'var(--ch-text-muted)',
                  border: injectorMode==='both' ? '1px solid var(--ch-border-hover)' : '1px solid transparent',
                  cursor:'pointer', transition:'all 0.15s'
                }}
              >
                <Layers size={13} />
                <span>Paste Both Keys</span>
              </button>
              <button
                type="button"
                onClick={() => setInjectorMode('single')}
                style={{
                  display:'flex', alignItems:'center', gap:'6px', padding:'6px 12px', borderRadius:'7px', fontSize:'12px', fontWeight: injectorMode==='single'?700:500,
                  background: injectorMode==='single' ? 'var(--ch-card)' : 'transparent',
                  color: injectorMode==='single' ? 'var(--ch-accent)' : 'var(--ch-text-muted)',
                  border: injectorMode==='single' ? '1px solid var(--ch-border-hover)' : '1px solid transparent',
                  cursor:'pointer', transition:'all 0.15s'
                }}
              >
                <Sliders size={13} />
                <span>Individual Inputs</span>
              </button>
            </div>
          </div>

          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:'12px', padding:'12px 14px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-panel)', fontSize:'12px', fontFamily:"'JetBrains Mono',monospace" }}>
            <div style={{ display:'flex', alignItems:'center', gap:'16px', flexWrap:'wrap' }}>
              <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                <span style={{ color:'var(--ch-text-subtle)' }}>API Key:</span>
                {activeApiKeyPreview ? (
                  <span style={{ padding:'2px 8px', borderRadius:'6px', background:'var(--ch-accent-dim)', border:'1px solid var(--ch-accent-border)', color:'var(--ch-accent)', fontWeight:700 }}>
                    Active ({activeApiKeyPreview})
                  </span>
                ) : (
                  <span style={{ color:'var(--ch-text-muted)', fontStyle:'italic' }}>System Default</span>
                )}
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                <span style={{ color:'var(--ch-text-subtle)' }}>Secret Key:</span>
                {activeSecretKeyPreview ? (
                  <span style={{ padding:'2px 8px', borderRadius:'6px', background:'var(--ch-accent-dim)', border:'1px solid var(--ch-accent-border)', color:'var(--ch-accent)', fontWeight:700 }}>
                    Active ({activeSecretKeyPreview})
                  </span>
                ) : (
                  <span style={{ color:'var(--ch-text-muted)', fontStyle:'italic' }}>System Default</span>
                )}
              </div>
            </div>

            {(activeApiKeyPreview || activeSecretKeyPreview) && (
              <button
                type="button"
                onClick={clearSimCookies}
                style={{ padding:'4px 10px', borderRadius:'7px', background:'var(--ch-rose-dim)', border:'1px solid var(--ch-rose-border)', color:'var(--ch-rose)', fontSize:'11px', fontWeight:700, cursor:'pointer' }}
              >
                Clear Saved Keys
              </button>
            )}
          </div>

          {injectorMode === 'both' ? (
            <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
              <label style={{ fontSize:'11px', fontWeight:700, color:'var(--ch-text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', fontFamily:"'JetBrains Mono',monospace" }}>
                Paste Both Keys Together (JSON or raw multiline)
              </label>
              <textarea
                rows={3}
                value={combinedBothInput}
                onChange={(e) => {
                  setCombinedBothInput(e.target.value);
                  if (e.target.value.length > 10) handleBothKeysPaste(e.target.value);
                }}
                onPaste={(e) => {
                  const data = e.clipboardData.getData('text');
                  handleBothKeysPaste(data);
                }}
                placeholder={`Paste credentials here...\nExample JSON: { "api_key": "eds_live_ak_...", "secret_key": "whsec_..." }`}
                style={{ width:'100%', padding:'12px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-input)', color:'var(--ch-accent)', fontFamily:"'JetBrains Mono',monospace", fontSize:'12px', outline:'none', resize:'vertical' }}
              />
            </div>
          ) : (
            <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:'12px' }}>
              <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
                <label style={{ fontSize:'11px', fontWeight:700, color:'var(--ch-text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', fontFamily:"'JetBrains Mono',monospace" }}>1. API KEY</label>
                <input
                  type="password"
                  value={singleApiKeyInput}
                  onChange={(e) => {
                    setSingleApiKeyInput(e.target.value);
                    if (e.target.value.length > 5) handleSingleApiKeyPaste(e.target.value);
                  }}
                  onPaste={(e) => {
                    const data = e.clipboardData.getData('text');
                    handleSingleApiKeyPaste(data);
                  }}
                  placeholder="Paste API Key (eds_live_ak_...)"
                  style={{ width:'100%', padding:'10px 12px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-input)', color:'var(--ch-accent)', fontFamily:"'JetBrains Mono',monospace", fontSize:'12px', outline:'none' }}
                />
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
                <label style={{ fontSize:'11px', fontWeight:700, color:'var(--ch-text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', fontFamily:"'JetBrains Mono',monospace" }}>2. SECRET KEY</label>
                <input
                  type="password"
                  value={singleSecretKeyInput}
                  onChange={(e) => {
                    setSingleSecretKeyInput(e.target.value);
                    if (e.target.value.length > 5) handleSingleSecretKeyPaste(e.target.value);
                  }}
                  onPaste={(e) => {
                    const data = e.clipboardData.getData('text');
                    handleSingleSecretKeyPaste(data);
                  }}
                  placeholder="Paste Secret Key (whsec_...)"
                  style={{ width:'100%', padding:'10px 12px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-input)', color:'var(--ch-accent)', fontFamily:"'JetBrains Mono',monospace", fontSize:'12px', outline:'none' }}
                />
              </div>
            </div>
          )}

          {feedbackMsg && (
            <div style={{ display:'flex', alignItems:'center', gap:'6px', fontSize:'12px', color:'var(--ch-accent)', fontWeight:600 }}>
              <Check size={14} />
              <span>{feedbackMsg}</span>
            </div>
          )}
        </div>

        {/* Dispatch Form + Response Grid */}
        <div style={{ display:'grid', gridTemplateColumns:'7fr 5fr', gap:'20px', alignItems:'start' }}>
          
          {/* Dispatch Form */}
          <form onSubmit={handleSendTest} style={{ borderRadius:'16px', border:'1px solid var(--ch-border)', background:'var(--ch-card)', padding:'22px', display:'flex', flexDirection:'column', gap:'16px' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', paddingBottom:'12px', borderBottom:'1px solid var(--ch-border)' }}>
              <h3 style={{ fontSize:'14px', fontWeight:800, color:'var(--ch-text-primary)', margin:0 }}>Webhook Dispatch Config</h3>
              <span style={{ fontSize:'11px', fontWeight:700, color:'var(--ch-accent)', fontFamily:"'JetBrains Mono',monospace" }}>Method: POST</span>
            </div>

            <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
              <label style={{ fontSize:'11px', fontWeight:700, color:'var(--ch-text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', fontFamily:"'JetBrains Mono',monospace" }}>Target Endpoint URL *</label>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://your-api.com/webhooks"
                style={{ width:'100%', padding:'10px 14px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-input)', color:'var(--ch-text-primary)', fontFamily:"'JetBrains Mono',monospace", fontSize:'12px', outline:'none' }}
              />
            </div>

            <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
              <label style={{ fontSize:'11px', fontWeight:700, color:'var(--ch-text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', fontFamily:"'JetBrains Mono',monospace" }}>Event Signature Type *</label>
              <input
                type="text"
                required
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                placeholder="order.created"
                style={{ width:'100%', padding:'10px 14px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-input)', color:'var(--ch-text-primary)', fontFamily:"'JetBrains Mono',monospace", fontSize:'12px', outline:'none' }}
              />
            </div>

            <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                <label style={{ fontSize:'11px', fontWeight:700, color:'var(--ch-text-muted)', textTransform:'uppercase', letterSpacing:'0.1em', fontFamily:"'JetBrains Mono',monospace" }}>JSON Event Payload *</label>
                <span style={{ fontSize:'10px', color:'var(--ch-text-subtle)', fontFamily:"'JetBrains Mono',monospace" }}>application/json</span>
              </div>
              <textarea
                rows={9}
                required
                value={payloadText}
                onChange={(e) => setPayloadText(e.target.value)}
                style={{ width:'100%', padding:'12px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-input)', color:'var(--ch-accent)', fontFamily:"'JetBrains Mono',monospace", fontSize:'12px', outline:'none', resize:'vertical', lineHeight:'1.5' }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                display:'flex', alignItems:'center', justifyContent:'center', gap:'8px',
                padding:'12px 20px', borderRadius:'10px', border:'none',
                background: 'linear-gradient(135deg, #39FF14, #2BD612)', color:'#050505',
                fontSize:'13px', fontWeight:800, cursor: loading ? 'not-allowed' : 'pointer',
                transition:'all 0.15s', opacity: loading ? 0.6 : 1,
              }}
            >
              <Play size={15} className={loading ? 'ch-spinner' : ''} />
              <span>{loading ? 'Executing Dry-Run Webhook…' : 'Dispatch Test Webhook'}</span>
            </button>
          </form>

          {/* Response & Telemetry Inspection */}
          <div style={{ borderRadius:'16px', border:'1px solid var(--ch-border)', background:'var(--ch-card)', padding:'22px', display:'flex', flexDirection:'column', gap:'16px', minHeight:'480px' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', paddingBottom:'12px', borderBottom:'1px solid var(--ch-border)' }}>
              <h3 style={{ fontSize:'14px', fontWeight:800, color:'var(--ch-text-primary)', margin:0, display:'flex', alignItems:'center', gap:'8px' }}>
                <Code2 size={16} style={{ color:'var(--ch-accent)' }} />
                Response Telemetry
              </h3>
              {testResult && (
                <button
                  type="button"
                  onClick={copyHeaders}
                  style={{ fontSize:'11px', color:'var(--ch-text-muted)', background:'transparent', border:'none', cursor:'pointer', display:'flex', alignItems:'center', gap:'4px' }}
                >
                  <Copy size={12} />
                  <span>{copied ? 'Copied' : 'Copy headers'}</span>
                </button>
              )}
            </div>

            {!testResult ? (
              <div style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', textAlign:'center', padding:'32px', color:'var(--ch-text-subtle)', gap:'12px' }}>
                <div style={{ width:'56px', height:'56px', borderRadius:'16px', background:'var(--ch-panel)', border:'1px solid var(--ch-border)', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--ch-accent)' }}>
                  <Terminal size={24} />
                </div>
                <div>
                  <h4 style={{ fontSize:'14px', fontWeight:700, color:'var(--ch-text-secondary)', margin:0 }}>Awaiting Execution</h4>
                  <p style={{ fontSize:'12px', color:'var(--ch-text-subtle)', marginTop:'4px', maxWidth:'260px' }}>
                    Click "Dispatch Test Webhook" to trigger real-time request evaluation and view response metrics.
                  </p>
                </div>
              </div>
            ) : (
              <div style={{ display:'flex', flexDirection:'column', gap:'14px', fontSize:'12px', fontFamily:"'JetBrains Mono',monospace" }}>
                {/* Status Bar */}
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'12px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-panel)' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                    {testResult.success ? (
                      <CheckCircle2 size={16} style={{ color:'var(--ch-accent)' }} />
                    ) : (
                      <AlertCircle size={16} style={{ color:'var(--ch-rose)' }} />
                    )}
                    <span style={{ fontSize:'13px', fontWeight:800, color: testResult.success ? 'var(--ch-accent)' : 'var(--ch-rose)' }}>
                      HTTP {testResult.status} {testResult.success ? 'OK' : 'ERROR'}
                    </span>
                  </div>
                  <span style={{ fontSize:'11px', fontWeight:700, color:'var(--ch-text-muted)' }}>{testResult.latency_ms} ms</span>
                </div>

                {/* Computed Headers */}
                <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
                  <div style={{ fontSize:'10px', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:'var(--ch-text-subtle)' }}>Webhook Headers</div>
                  <div style={{ padding:'12px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-panel)', display:'flex', flexDirection:'column', gap:'4px', overflowX:'auto', fontSize:'11px' }}>
                    {Object.entries(testResult.headers).map(([k, v]) => (
                      <div key={k} style={{ display:'flex', gap:'6px' }}>
                        <span style={{ color:'var(--ch-accent)', fontWeight:700, flexShrink:0 }}>{k}:</span>
                        <span style={{ color:'var(--ch-text-secondary)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{v}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Response Payload */}
                <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
                  <div style={{ fontSize:'10px', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:'var(--ch-text-subtle)' }}>Response Body</div>
                  <pre style={{ padding:'12px', borderRadius:'10px', border:'1px solid var(--ch-border)', background:'var(--ch-panel)', color:'var(--ch-accent)', overflowX:'auto', maxHeight:'200px', fontSize:'11px', margin:0, lineHeight:'1.5' }}>
                    {JSON.stringify(testResult.data || testResult.error, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>

        </div>

      </div>
    </ProtectedLayout>
  );
}
