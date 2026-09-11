import { Link } from 'react-router-dom';
import { ArrowRight, BookOpenText } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { useAuth } from '../context/AuthContext';

const featureRows = [
  'Real-time gateway telemetry with clear delivery reasoning',
  'Secure project onboarding with masked credential handling',
  'Developer-grade log inspection for every webhook event',
];

export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen w-screen overflow-hidden bg-[#09090b] text-zinc-100 font-sans">
      <div className="relative flex min-h-screen items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.15),_transparent_34%),radial-gradient(circle_at_bottom_right,_rgba(99,102,241,0.12),_transparent_24%)]" />
        <div className="relative w-full max-w-7xl overflow-hidden rounded-[32px] border border-[#1f1f23] bg-[#121214] shadow-2xl backdrop-blur-xl">
          <div className="grid lg:grid-cols-[1.05fr_0.95fr]">
            <div className="p-8 sm:p-10 lg:p-14">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-sm font-medium text-emerald-400">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
                WEDS • Reliable routing engine
              </div>
              <div className="mt-6 flex items-center gap-3">
                <BrandLogo size={44} />
                <div>
                  <div className="text-sm font-semibold uppercase tracking-[0.3em] text-zinc-500">Webhook Event Delivery System</div>
                  <div className="text-lg font-semibold text-zinc-100">Low-latency, high-trust delivery</div>
                </div>
              </div>
              <h1 className="mt-8 max-w-3xl text-4xl font-extrabold leading-tight text-white sm:text-5xl">
                Reliable, Low-Latency Webhook Routing Engine.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-400">
                From ingestion to delivery inspection, WEDS gives product and platform teams a production-grade control plane grounded in real FastAPI backend architecture.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link className="inline-flex items-center gap-2 rounded-full bg-[#10b981] hover:bg-[#059669] px-5 py-2.5 font-bold text-zinc-950 shadow-md transition active:scale-95" to={user ? '/dashboard' : '/login'}>
                  Launch Console
                  <ArrowRight size={16} />
                </Link>
                <a className="inline-flex items-center gap-2 rounded-full border border-[#1f1f23] bg-[#09090b] hover:bg-[#18181b] px-5 py-2.5 font-semibold text-zinc-100 transition" href="https://fastapi.tiangolo.com/" target="_blank" rel="noreferrer">
                  <BookOpenText size={16} />
                  Documentation
                </a>
              </div>
              <ul className="mt-8 grid gap-3 sm:grid-cols-3">
                {featureRows.map((item) => (
                  <li key={item} className="rounded-2xl border border-[#1f1f23] bg-[#09090b] px-4 py-3 text-xs text-zinc-300 font-medium leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-t border-[#1f1f23] bg-[#09090b] p-8 sm:p-10 lg:border-l lg:border-t-0">
              <div className="rounded-[28px] border border-[#1f1f23] bg-[#121214] p-6 shadow-2xl">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-[0.28em] text-zinc-500">Live traffic</div>
                    <div className="mt-1 text-xl font-bold text-zinc-100">Packet path preview</div>
                  </div>
                  <div className="rounded-full bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-400">99.98% stable</div>
                </div>

                <svg viewBox="0 0 320 220" className="mt-6 h-56 w-full" role="img" aria-label="Packet flow visual">
                  <rect x="18" y="20" width="284" height="180" rx="24" fill="#09090b" stroke="#1f1f23" />
                  <path d="M72 112C104 76 146 58 188 78C214 90 232 118 252 136" stroke="#10b981" strokeWidth="3" strokeLinecap="round" fill="none" />
                  <path d="M67 112L88 96L78 124" fill="#10b981" />
                  <path d="M252 136L232 152L242 126" fill="#6366f1" />
                  <circle cx="110" cy="94" r="8" fill="#4ade80" />
                  <circle cx="188" cy="78" r="8" fill="#38bdf8" />
                  <circle cx="252" cy="136" r="8" fill="#818cf8" />
                  <path d="M100 146H240" stroke="#1f1f23" strokeWidth="2" strokeDasharray="6 6" />
                  <rect x="92" y="126" width="48" height="42" rx="12" fill="#121214" stroke="#10b981" />
                  <rect x="220" y="120" width="48" height="42" rx="12" fill="#121214" stroke="#818cf8" />
                  <circle cx="152" cy="158" r="6" fill="#fbbf24" />
                </svg>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#1f1f23] bg-[#09090b] p-4">
                    <div className="text-xs uppercase tracking-[0.28em] text-zinc-500 font-mono">Source ingress</div>
                    <div className="mt-2 font-mono text-sm text-zinc-200">POST /v1/gateway</div>
                  </div>
                  <div className="rounded-2xl border border-[#1f1f23] bg-[#09090b] p-4">
                    <div className="text-xs uppercase tracking-[0.28em] text-zinc-500 font-mono">Targets</div>
                    <div className="mt-2 font-mono text-sm text-zinc-200">3 active endpoints</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
