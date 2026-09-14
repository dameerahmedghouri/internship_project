import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Terminal, Copy, Check, Activity, ShieldCheck, Zap, Layers, RefreshCw, Globe, Play } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { useAuth } from '../context/AuthContext';

export default function LandingPage() {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [simulated, setSimulated] = useState(false);
  const [simulating, setSimulating] = useState(false);

  const curlCommand = `curl -X POST https://api.eds-engine.com/v1/hooks/prod_node_81 \\
  -H "Content-Type: application/json" \\
  -H "X-Hub-Signature-256: sha256=38d9c1f..." \\
  -d '{"event":"github.push","repo":"acme/core","branch":"main"}'`;

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curlCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleTriggerSimulation = () => {
    setSimulating(true);
    setSimulated(false);
    setTimeout(() => {
      setSimulating(false);
      setSimulated(true);
    }, 600);
  };

  return (
    <div className="min-h-screen w-screen overflow-x-hidden bg-[#09090b] text-zinc-100 font-sans selection:bg-emerald-500/20 selection:text-emerald-300">
      
      {/* ── High-End Glassmorphic Navigation Bar ── */}
      <header className="sticky top-0 z-50 w-full border-b border-white/[0.06] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandLogo size={32} />
            <div className="flex items-center gap-2">
              <span className="text-sm font-black tracking-tight text-white uppercase">EDS Engine</span>
              <span className="hidden sm:inline-block font-mono text-[10px] uppercase font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                v2.0 LTS
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <Link
              to="/login"
              className="text-xs font-semibold text-zinc-400 hover:text-white transition px-3 py-1.5"
            >
              Sign In
            </Link>
            <Link
              to={user ? '/dashboard' : '/login'}
              className="inline-flex items-center gap-2 text-xs font-bold bg-white text-zinc-950 hover:bg-zinc-200 px-4 py-2 rounded-lg transition active:scale-95 shadow-sm"
            >
              <span>Launch Console</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </header>

      {/* ── Main Hero Section ── */}
      <main className="max-w-7xl mx-auto px-6 pt-16 pb-24">
        
        {/* Top Eyebrow Badge */}
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/[0.08] bg-[#121214] px-4 py-1.5 text-xs font-medium text-zinc-300 shadow-xl backdrop-blur-md">
            <span className="flex h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            <span className="font-mono text-[11px] uppercase tracking-wider text-emerald-400 font-bold">Mission-Critical Control Plane</span>
            <span className="text-zinc-600">•</span>
            <span className="text-zinc-400 text-[11px]">99.999% Webhook Durability</span>
          </div>
        </div>

        {/* Hero Headlines */}
        <div className="mt-8 text-center max-w-4xl mx-auto space-y-5">
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white leading-[1.08]">
            The Resilient Webhook Infrastructure for High-Scale Systems.
          </h1>
          <p className="text-base sm:text-lg text-zinc-400 max-w-2xl mx-auto leading-relaxed">
            Eliminate thread blocking and downstream cascading timeouts. Ingest at scale with instant <span className="text-zinc-200 font-semibold font-mono">202 Accepted</span>, queue durably with RabbitMQ, and recover failed deliveries with zero-loss Dead-Letter Queues.
          </p>
        </div>

        {/* CTA Buttons & Proof Bar */}
        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to={user ? '/dashboard' : '/login'}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-sm transition-all shadow-[0_0_24px_rgba(16,185,129,0.3)] active:scale-98"
          >
            <span>Open Developer Console</span>
            <ArrowRight size={15} />
          </Link>
          <Link
            to="/register"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border border-white/[0.1] bg-[#121214] hover:bg-[#18181b] text-zinc-200 font-bold text-sm transition"
          >
            <span>Create Production Workspace</span>
          </Link>
        </div>

        {/* ── Interactive Luxury Terminal & Live Pipeline Visualizer ── */}
        <div className="mt-16 max-w-5xl mx-auto rounded-2xl border border-white/[0.08] bg-[#0c0c0e]/95 p-6 sm:p-8 shadow-[0_20px_80px_-15px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
          
          {/* Terminal Top Window Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-red-500/80" />
                <span className="h-3 w-3 rounded-full bg-amber-500/80" />
                <span className="h-3 w-3 rounded-full bg-emerald-500/80" />
              </div>
              <span className="font-mono text-xs font-semibold text-zinc-400 flex items-center gap-2">
                <Terminal size={14} className="text-emerald-400" />
                <span>EDS Inbound Ingress Gateway • Live Demonstration</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCurl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#121214] hover:bg-[#18181b] text-xs font-semibold text-zinc-300 transition"
              >
                {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                <span>{copied ? 'Copied cURL' : 'Copy cURL'}</span>
              </button>

              <button
                type="button"
                onClick={handleTriggerSimulation}
                disabled={simulating}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs transition active:scale-95 shadow-sm"
              >
                {simulating ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} className="fill-current" />}
                <span>{simulating ? 'Ingesting…' : 'Simulate Live Webhook'}</span>
              </button>
            </div>
          </div>

          {/* Terminal Body: cURL Snippet & Pipeline Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-center">
            
            {/* Left: Code Snippet */}
            <div className="lg:col-span-7 rounded-xl border border-white/[0.06] bg-[#070709] p-4 font-mono text-xs text-zinc-300 space-y-2 overflow-x-auto custom-scrollbar">
              <div className="text-zinc-500 font-semibold text-[11px] uppercase tracking-wider pb-1 border-b border-white/[0.04]">
                Inbound Payload Request (FastAPI Ingress)
              </div>
              <p className="text-emerald-400 font-bold">$ curl -X POST https://api.eds-engine.com/v1/hooks/prod_01 \</p>
              <p className="text-zinc-400">  -H &quot;X-Hub-Signature-256: sha256=e92c4f...&quot; \</p>
              <p className="text-zinc-400">  -H &quot;Content-Type: application/json&quot; \</p>
              <p className="text-sky-300">  -d &#39;&#123;&quot;event&quot;:&quot;github.push&quot;,&quot;repo&quot;:&quot;acme/orders&quot;,&quot;commits&quot;:1&#125;&#39;</p>
              
              <div className="pt-2 border-t border-white/[0.04] text-[11px] flex items-center justify-between">
                <span className="text-emerald-400 font-bold">HTTP/1.1 202 Accepted</span>
                <span className="text-zinc-500 font-mono">latency: 4.2ms</span>
              </div>
            </div>

            {/* Right: Distributed Pipeline Flow State */}
            <div className="lg:col-span-5 space-y-3">
              <div className="rounded-xl border border-white/[0.06] bg-[#121214] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-white">
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${simulated ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                    <span>RabbitMQ Queue State</span>
                  </span>
                  <span className="font-mono text-[11px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                    {simulated ? 'ACKNOWLEDGED' : 'DURABLE IDLE'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Payload safely persisted to PostgreSQL &amp; buffered in disk-backed message broker.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-[#121214] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-white">
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${simulated ? 'bg-sky-400' : 'bg-zinc-600'}`} />
                    <span>Celery Worker Delivery</span>
                  </span>
                  <span className="font-mono text-[11px] text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded">
                    {simulated ? '200 OK DELIVERED' : 'WORKER READY'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Independent async worker dispatched payload with exponential backoff safety.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-[#121214] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-white">
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    <span>Dead Letter Quarantine</span>
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400 bg-zinc-800 px-2 py-0.5 rounded">
                    0 Trapped Errors
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Zero unmonitored drops. Exhausted retries are quarantined for 1-click replay.
                </p>
              </div>
            </div>
          </div>

          {/* Metric Pillars Footer */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8 pt-6 border-t border-white/[0.06]">
            <div>
              <div className="font-mono text-[10px] uppercase font-bold text-zinc-500 tracking-wider">Ingress Latency</div>
              <div className="text-xl font-black text-white mt-0.5">&lt; 8 ms</div>
              <div className="text-[11px] text-emerald-400 font-semibold">202 Accepted</div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase font-bold text-zinc-500 tracking-wider">Queue Broker</div>
              <div className="text-xl font-black text-white mt-0.5">RabbitMQ</div>
              <div className="text-[11px] text-zinc-400">Durable Disk-Backed</div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase font-bold text-zinc-500 tracking-wider">Async Workers</div>
              <div className="text-xl font-black text-white mt-0.5">Celery</div>
              <div className="text-[11px] text-sky-400 font-semibold">Decoupled Outbound</div>
            </div>

            <div>
              <div className="font-mono text-[10px] uppercase font-bold text-zinc-500 tracking-wider">Dead Letter Recovery</div>
              <div className="text-xl font-black text-white mt-0.5">1-Click</div>
              <div className="text-[11px] text-emerald-400 font-semibold">Zero Data Loss</div>
            </div>
          </div>
        </div>

      </main>

      {/* ── Minimalist Luxury Footer ── */}
      <footer className="border-t border-white/[0.06] py-8 text-center text-xs text-zinc-500 font-medium">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BrandLogo size={20} />
            <span className="font-bold text-zinc-400">EDS Engine (Unified Event Delivery System)</span>
          </div>
          <div>FastAPI • RabbitMQ • PostgreSQL • Redis Pub/Sub • React TypeScript</div>
        </div>
      </footer>
    </div>
  );
}
