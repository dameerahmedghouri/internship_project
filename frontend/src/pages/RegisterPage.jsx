import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, ArrowRight } from 'lucide-react';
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

export default function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const { register, googleAuth } = useAuth();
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
                setError(err?.response?.data?.detail || err.message || 'Google sign-up failed.');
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
              setError(tokenResponse.error_description || 'Google sign-up was cancelled.');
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
    setSuccess('');

    if (!form.name.trim() || !form.email.trim() || form.password.length < 6) {
      setError('Please enter a company name, a valid email, and a password with at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      await register(form.name.trim(), form.email.trim(), form.password);
      setSuccess('Account created successfully! Redirecting to sign in…');
      setTimeout(() => navigate('/login'), 800);
    } catch (err) {
      setError(err?.response?.data?.detail || err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  return (
    <div className="min-h-screen w-screen overflow-hidden bg-[#070709] text-zinc-100 font-sans flex items-center justify-center relative">
      {/* Background Mesh Grid */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#1f2430_1px,transparent_1px),linear-gradient(to_bottom,#1f2430_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] opacity-[0.14] pointer-events-none" />

      {/* Ambient Cosmic Orbs */}
      <div className="absolute top-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full blur-[140px] opacity-[0.09] bg-[#10b981] pointer-events-none" />
      <div className="absolute bottom-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full blur-[140px] opacity-[0.08] bg-indigo-500 pointer-events-none" />

      <div className="relative z-10 w-full max-w-5xl px-4 py-8 sm:px-6">
        <div className="grid w-full overflow-hidden rounded-3xl border border-[#1f1f23] bg-[#101012] shadow-2xl lg:grid-cols-[1.05fr_0.95fr]">
          
          {/* Left Hero Panel */}
          <div className="relative overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.18),_transparent_35%),linear-gradient(135deg,_#09090b_0%,_#121214_100%)] p-8 sm:p-12 border-r border-[#1f1f23] flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                New Ingress Workspace
              </div>
              <h1 className="mt-7 text-3xl font-extrabold tracking-tight text-white leading-tight sm:text-4xl">
                Deploy production-grade webhook infrastructure.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-zinc-400">
                Sign up with your Google account or email to configure projects, dead letter recovery, and low-latency delivery policies.
              </p>
            </div>

            <div className="mt-8 text-xs text-zinc-500 font-medium">
              Backed by FastAPI, RabbitMQ, PostgreSQL &amp; Redis.
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="flex items-center justify-center bg-[#09090b] p-8 sm:p-12">
            <div className="w-full max-w-sm">
              {/* Header Branding */}
              <div className="flex items-center gap-3.5 mb-7">
                <div className="flex items-center justify-center p-1.5 rounded-2xl bg-[#121214] border border-[#1f1f23] shadow-inner">
                  <BrandLogo size={42} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-zinc-100">Create Account</h2>
                  <p className="text-xs text-zinc-400">Set up your workspace</p>
                </div>
              </div>

              {/* Registration Form (Top) */}
              <form className="space-y-3.5" onSubmit={handleSubmit}>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1" htmlFor="name">
                    Company / Workspace name
                  </label>
                  <input
                    id="name"
                    required
                    placeholder="Acme Corp"
                    className="h-11 w-full rounded-xl border border-zinc-800 bg-[#121214] px-3.5 text-xs text-zinc-100 outline-none transition focus:border-emerald-500"
                    value={form.name}
                    onChange={updateField('name')}
                    autoComplete="organization"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1" htmlFor="email">
                    Email address
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    placeholder="dameerahmedghouri05@gmail.com"
                    className="h-11 w-full rounded-xl border border-zinc-800 bg-[#121214] px-3.5 text-xs text-zinc-100 outline-none transition focus:border-emerald-500"
                    value={form.email}
                    onChange={updateField('email')}
                    autoComplete="email"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1" htmlFor="password">
                    Password (min 6 characters)
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    placeholder="••••••••"
                    className="h-11 w-full rounded-xl border border-zinc-800 bg-[#121214] px-3.5 text-xs text-zinc-100 outline-none transition focus:border-emerald-500"
                    value={form.password}
                    onChange={updateField('password')}
                    autoComplete="new-password"
                  />
                </div>

                {error && (
                  <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-400">
                    {error}
                  </div>
                )}
                {success && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-400">
                    {success}
                  </div>
                )}

                <button 
                  className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#10b981] hover:bg-[#059669] text-zinc-950 font-bold text-xs tracking-wide shadow-md transition active:scale-[0.98] disabled:opacity-50 mt-1 cursor-pointer" 
                  type="submit" 
                  disabled={loading || googleLoading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="animate-spin" size={15} />
                      Creating Account...
                    </>
                  ) : (
                    <>
                      <span>Create Free Account</span>
                      <ArrowRight size={14} />
                    </>
                  )}
                </button>
              </form>

              {/* Divider (Below Registration Form) */}
              <div className="flex items-center my-5">
                <div className="flex-1 border-t border-zinc-800" />
                <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Or sign up with
                </span>
                <div className="flex-1 border-t border-zinc-800" />
              </div>

              {/* 🌟 GOOGLE SIGN-UP BUTTON (Placed underneath form) */}
              <button
                type="button"
                onClick={handleGoogleClick}
                disabled={googleLoading || loading}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-zinc-700/80 bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 text-xs font-bold shadow-sm transition active:scale-[0.99] cursor-pointer disabled:opacity-50 hover:border-zinc-600"
              >
                {googleLoading ? (
                  <Loader2 size={16} className="animate-spin text-emerald-400" />
                ) : (
                  <GoogleIcon />
                )}
                <span>Sign Up with Google</span>
              </button>

              <div className="mt-6 text-center text-xs text-zinc-400">
                Already registered?{' '}
                <Link className="font-bold text-emerald-400 hover:text-emerald-300" to="/login">
                  Sign in
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
