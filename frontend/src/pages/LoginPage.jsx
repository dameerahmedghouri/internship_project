import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Shield, Activity, Code2, Cpu, Sparkles, CheckCircle2, ArrowRight } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import { useAuth } from '../context/AuthContext';

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" className="shrink-0">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z" />
    </svg>
  );
}

const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '500426660681-vtl49clgglqs5ugajn82945u5etdpsiq.apps.googleusercontent.com';

export default function LoginPage() {
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const { login, googleAuth } = useAuth();
  const navigate = useNavigate();

  // Initialize Google Identity Services
  useEffect(() => {
    const initGoogle = () => {
      if (!window.google?.accounts?.id) return;
      try {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          auto_select: false,
          callback: async (response) => {
            if (response.credential) {
              setGoogleLoading(true);
              try {
                await googleAuth(response.credential);
                navigate('/dashboard');
              } catch (err) {
                setError(err?.response?.data?.detail || err.message || 'Google sign-in failed.');
              } finally {
                setGoogleLoading(false);
              }
            }
          },
        });
      } catch (err) {
        console.warn('Google Identity initialization error:', err);
      }
    };

    if (window.google?.accounts) {
      initGoogle();
    } else {
      const interval = setInterval(() => {
        if (window.google?.accounts) {
          clearInterval(interval);
          initGoogle();
        }
      }, 200);
      return () => clearInterval(interval);
    }
  }, []);

  const handleGoogleClick = () => {
    setError('');
    setGoogleLoading(true);

    // 1. Direct 1-Click Google OAuth2 Popup flow
    if (window.google?.accounts?.oauth2) {
      try {
        const tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: 'email profile openid',
          callback: async (tokenResponse) => {
            if (tokenResponse.error) {
              setError(tokenResponse.error_description || 'Google sign-in was cancelled.');
              setGoogleLoading(false);
              return;
            }

            try {
              // Fetch user's Google profile (name, email, Google avatar)
              const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
              });
              const profile = await res.json();
              if (!profile.email) {
                throw new Error('Could not retrieve email from Google profile.');
              }

              await googleAuth({
                email: profile.email,
                name: profile.name || profile.given_name || profile.email.split('@')[0],
                picture: profile.picture,
              });
              navigate('/dashboard');
            } catch (err) {
              setError(err?.response?.data?.detail || err.message || 'Google authentication failed.');
            } finally {
              setGoogleLoading(false);
            }
          },
        });

        tokenClient.requestAccessToken({ prompt: 'select_account' });
        return;
      } catch (err) {
        console.warn('OAuth2 Token client failed, trying prompt:', err);
      }
    }

    // 2. Direct fallback: Google ID Prompt
    if (window.google?.accounts?.id) {
      window.google.accounts.id.prompt((notification) => {
        if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
          setGoogleLoading(false);
        }
      });
      return;
    }

    setError('Google Identity service is connecting. Please try again in a moment.');
    setGoogleLoading(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!form.username.trim()) {
      setError('Please enter your email or username.');
      return;
    }

    if (form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      await login(form.username.trim(), form.password);
      navigate('/dashboard');
    } catch (err) {
      setError(err?.response?.data?.detail || err.message || 'Login failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  };

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  return (
    <div style={{ minHeight:'100vh', width:'100vw', overflow:'hidden', background:'#09090b', color:'#E4E4E7', display:'flex', alignItems:'center', justifyContent:'center', fontFamily:"'Inter',sans-serif", position:'relative' }}>
      {/* Main Container */}
      <div className="relative z-10 w-full max-w-4xl px-4 py-8 sm:px-6">
        <div className="grid w-full overflow-hidden rounded-2xl border border-[#27272a] bg-[#121214] shadow-2xl lg:grid-cols-[1.1fr_0.9fr]">
          
          {/* Left Panel: Enterprise Aesthetics & Brand Info */}
          <div className="relative flex flex-col justify-between overflow-hidden bg-[#0c0c0e] p-8 sm:p-10 border-r border-[#27272a]">
            <div>
              <div className="inline-flex items-center gap-2 rounded-md border border-[#27272a] bg-[#18181b] px-3 py-1 text-[11px] font-semibold text-zinc-300">
                <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                EDS Engine Console
              </div>
              
              <h1 className="mt-6 text-2xl font-bold tracking-tight text-white leading-snug sm:text-3xl">
                Enterprise Webhook Delivery Infrastructure.
              </h1>
              
              <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                A resilient control plane for high-throughput webhook ingestion, Celery queue workers, and Dead Letter Queue (DLQ) telemetry.
              </p>
            </div>

            {/* Feature Highlights */}
            <div className="mt-8 space-y-2.5">
              <div className="flex items-center gap-3 rounded-xl border border-[#27272a] bg-[#121214] p-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <Activity size={15} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-zinc-200">Real-Time Event Telemetry</div>
                  <div className="text-[11px] text-zinc-400">Redis Pub/Sub live log streaming with millisecond precision.</div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-[#27272a] bg-[#121214] p-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <Code2 size={15} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-zinc-200">Asynchronous Ingestion</div>
                  <div className="text-[11px] text-zinc-400">Instant 202 Accepted ingress backed by RabbitMQ durability.</div>
                </div>
              </div>
            </div>

            {/* Security Guarantee */}
            <div className="mt-8 flex items-center gap-2 text-[11px] font-medium text-zinc-500">
              <Shield size={13} className="text-emerald-500" />
              <span>TLS 1.3 Encrypted Session • OAuth2 &amp; HMAC-SHA256</span>
            </div>
          </div>

          {/* Right Panel: Clean Premium Login Form */}
          <div className="flex flex-col justify-center bg-[#09090b] p-8 sm:p-12">
            <div className="w-full max-w-sm mx-auto">
              
              {/* Header Branding */}
              <div className="flex items-center gap-3.5 mb-7">
                <div className="flex items-center justify-center p-1.5 rounded-2xl bg-[#121214] border border-[#1f1f23] shadow-inner">
                  <BrandLogo size={42} />
                </div>
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-zinc-100">Welcome Back</h2>
                  <p className="text-xs text-zinc-400 font-medium">Verify credentials to open workspace</p>
                </div>
              </div>

              {/* Email/Password Form (Top) */}
              <form className="space-y-3.5" onSubmit={handleSubmit}>
                <div className="relative">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5" htmlFor="username">
                    Email address
                  </label>
                  <input
                    id="username"
                    type="text"
                    required
                    placeholder="dameerahmedghouri05@gmail.com"
                    className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 text-xs text-zinc-100 outline-none transition focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/50"
                    value={form.username}
                    onChange={updateField('username')}
                    autoComplete="email"
                  />
                </div>

                <div className="relative">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5" htmlFor="password">
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    placeholder="••••••••"
                    className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 text-xs text-zinc-100 outline-none transition focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/50"
                    value={form.password}
                    onChange={updateField('password')}
                    autoComplete="current-password"
                  />
                </div>

                {error && (
                  <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-400 flex items-center gap-2">
                    <span>⚠️</span>
                    <span>{error}</span>
                  </div>
                )}

                <button
                  className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs tracking-wide shadow-[0_0_20px_rgba(16,185,129,0.25)] transition active:scale-[0.98] disabled:opacity-50 mt-2 cursor-pointer"
                  type="submit"
                  disabled={loading || googleLoading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="animate-spin" size={15} />
                      Authenticating...
                    </>
                  ) : (
                    <>
                      <span>Sign In to Console</span>
                      <ArrowRight size={14} />
                    </>
                  )}
                </button>
              </form>

              {/* Divider (Below Email/Password Form) */}
              <div className="flex items-center my-6">
                <div className="flex-1 border-t border-white/[0.08]" />
                <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Or continue with
                </span>
                <div className="flex-1 border-t border-white/[0.08]" />
              </div>

              {/* 🌟 GOOGLE SIGN-IN BUTTON */}
              <button
                type="button"
                onClick={handleGoogleClick}
                disabled={googleLoading || loading}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-white/[0.08] bg-[#121214] hover:bg-[#18181b] text-zinc-200 text-xs font-bold shadow-sm transition active:scale-[0.99] cursor-pointer disabled:opacity-50 hover:border-white/[0.15]"
              >
                {googleLoading ? (
                  <Loader2 size={16} className="animate-spin text-emerald-400" />
                ) : (
                  <GoogleIcon />
                )}
                <span>Continue with Google</span>
              </button>

              {/* Bottom Register Redirect */}
              <div className="mt-7 text-center text-xs font-medium text-zinc-400">
                New on the infrastructure?{' '}
                <Link className="font-bold text-emerald-400 transition hover:text-emerald-300" to="/register">
                  Create a new account
                </Link>
              </div>
            </div>
          </div>
          
        </div>
      </div>
    </div>
  );
}