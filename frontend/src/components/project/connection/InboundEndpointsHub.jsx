import React, { useState } from 'react';
import { Globe, Copy, Check, ChevronDown, ChevronUp } from 'lucide-react';

export default function InboundEndpointsHub({ project }) {
  const [inboundHubOpen, setInboundHubOpen] = useState(false);
  const [copiedUrlKey, setCopiedUrlKey] = useState(null);

  const handleCopyUrl = (e, key, text) => {
    e.stopPropagation();
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedUrlKey(key);
    setTimeout(() => setCopiedUrlKey(null), 2000);
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const githubUrl = `${origin}/v1/github/webhook/${project?.id || ''}`;
  const genericUrl = `${origin}/v1/hooks/${project?.id || ''}`;

  return (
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

        {/* Quick Copy Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* GitHub Inbound */}
          <button
            type="button"
            onClick={(e) => handleCopyUrl(e, 'gh_url', githubUrl)}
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
            onClick={(e) => handleCopyUrl(e, 'gen_url', genericUrl)}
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
              {githubUrl}
            </code>
            <p className="text-[10px] text-zinc-400">Put this URL in GitHub repo settings. Secret: <span className="font-mono text-zinc-200">{project?.secret_key?.substring(0, 10)}...</span></p>
          </div>

          <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-purple-300">
              <span>⚡ Generic & Provider Endpoint</span>
              <span className="text-[10px] font-mono text-purple-200">Multi-Event Router</span>
            </div>
            <code className="block overflow-x-auto rounded-lg border border-purple-500/20 bg-[#09090b] px-2 py-1.5 font-mono text-[11px] text-purple-200">
              {genericUrl}
            </code>
            <p className="text-[10px] text-zinc-400">Accepts Stripe, Shopify, Twilio, and routes to matching connections automatically.</p>
          </div>
        </div>
      )}
    </div>
  );
}
