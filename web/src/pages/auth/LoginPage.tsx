import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { api, getApiErrorMessage } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

type Mode = 'login' | 'recovery' | 'token'

type BrandInfo = {
  Slug: string | null
  BusinessName: string
  Tagline: string | null
  Monogram: string
  LogoURL: string | null
  AccentColor: string
}

export default function LoginPage({ initialMode = 'login' }: { initialMode?: Mode }) {
  const [searchParams] = useSearchParams()
  const tokenFromUrl = searchParams.get('token') ?? ''
  const shopQuery = searchParams.get('shop') ?? ''
  const [mode, setMode] = useState<Mode>(tokenFromUrl ? 'token' : initialMode)
  const [showRecoveryOptions, setShowRecoveryOptions] = useState(
    Boolean(tokenFromUrl) || initialMode !== 'login'
  )

  const [brand, setBrand] = useState<BrandInfo>({
    Slug: null,
    BusinessName: 'Twister Potato',
    Tagline: 'Sign in to manage orders, menu & operations',
    Monogram: 'TP',
    LogoURL: null,
    AccentColor: '#D97706',
  })

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [recoveryCode, setRecoveryCode] = useState('')
  const [resetToken, setResetToken] = useState(tokenFromUrl)
  const [newPassword, setNewPassword] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const { user, initialized, fetchMe, login } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectFrom = (location.state as { from?: string } | null)?.from

  // Load client name & logo for the login screen
  useEffect(() => {
    api
      .get<{ data: BrandInfo }>('/public/brand', {
        params: shopQuery ? { shop: shopQuery } : undefined,
      })
      .then((res) => {
        if (res.data?.data) setBrand(res.data.data)
      })
      .catch(() => {})
  }, [shopQuery])

  // Check if user already has an active session -> redirect straight into portal
  useEffect(() => {
    if (!initialized) {
      fetchMe()
    }
  }, [initialized, fetchMe])

  useEffect(() => {
    if (initialized && user) {
      if (redirectFrom) {
        navigate(redirectFrom, { replace: true })
      } else if (user.isSuperAdmin) {
        navigate('/super-admin/clients', { replace: true })
      } else {
        navigate('/owner/orders', { replace: true })
      }
    }
  }, [initialized, user, redirectFrom, navigate])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const signedIn = await login(username.trim(), password)
      if (redirectFrom) {
        navigate(redirectFrom, { replace: true })
      } else if (signedIn.isSuperAdmin) {
        navigate('/super-admin/clients', { replace: true })
      } else {
        navigate('/owner/orders', { replace: true })
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Invalid username or password'))
    } finally {
      setLoading(false)
    }
  }

  const handleRecoveryCode = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await api.post<{ message: string }>('/auth/recover-with-code', {
        username: username.trim(),
        recoveryCode: recoveryCode.trim(),
        newPassword,
      })
      setSuccess(res.data.message)
      setMode('login')
      setShowRecoveryOptions(false)
      setPassword('')
    } catch (err) {
      setError(getApiErrorMessage(err, 'Recovery failed'))
    } finally {
      setLoading(false)
    }
  }

  const handleResetToken = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await api.post<{ message: string }>('/auth/reset-with-token', {
        token: resetToken.trim(),
        newPassword,
      })
      setSuccess(res.data.message)
      setMode('login')
      setShowRecoveryOptions(false)
      setPassword('')
    } catch (err) {
      setError(getApiErrorMessage(err, 'Reset link failed'))
    } finally {
      setLoading(false)
    }
  }

  const accent = brand.AccentColor || '#D97706'

  return (
    <div className="min-h-dvh bg-slate-100 flex items-center justify-center p-4 text-slate-900">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200/90 shadow-lg overflow-hidden">
        {/* Brand / Client Header */}
        <div
          className="px-6 py-7 text-center text-white"
          style={{ background: `linear-gradient(135deg, ${accent}, #0f172a)` }}
        >
          {brand.LogoURL ? (
            <img
              src={brand.LogoURL}
              alt={brand.BusinessName}
              className="w-16 h-16 mx-auto rounded-2xl object-cover bg-white p-1 shadow-md mb-3"
            />
          ) : (
            <div className="w-16 h-16 mx-auto rounded-2xl bg-white/15 backdrop-blur border border-white/25 flex items-center justify-center text-2xl font-black tracking-tight shadow-md mb-3">
              {brand.Monogram}
            </div>
          )}
          <h1 className="text-xl font-extrabold tracking-tight">{brand.BusinessName}</h1>
          {brand.Tagline && (
            <p className="text-xs text-white/85 mt-1">{brand.Tagline}</p>
          )}
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {showRecoveryOptions && (
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(null) }}
                className={`py-2 rounded-lg transition ${mode === 'login' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setMode('recovery'); setError(null) }}
                className={`py-2 rounded-lg transition ${mode === 'recovery' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
              >
                Recovery Code
              </button>
              <button
                type="button"
                onClick={() => { setMode('token'); setError(null) }}
                className={`py-2 rounded-lg transition ${mode === 'token' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
              >
                Reset Link
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
              {success}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Username</label>
                <input
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 pr-16 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl text-white text-sm font-bold shadow-sm hover:opacity-95 transition disabled:opacity-50"
                style={{ backgroundColor: accent }}
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowRecoveryOptions((v) => !v)
                    setMode(showRecoveryOptions ? 'login' : 'recovery')
                    setError(null)
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  {showRecoveryOptions ? 'Back to Sign In' : 'Forgot password?'}
                </button>
              </div>
            </form>
          )}

          {mode === 'recovery' && (
            <form onSubmit={handleRecoveryCode} className="space-y-3.5">
              <p className="text-xs text-slate-500">
                Reset your password offline using your 12-character Recovery Code.
              </p>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="Recovery Code"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (8+ characters)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-slate-900 text-white text-sm font-bold"
              >
                {loading ? 'Resetting...' : 'Reset Password'}
              </button>
            </form>
          )}

          {mode === 'token' && (
            <form onSubmit={handleResetToken} className="space-y-3.5">
              <p className="text-xs text-slate-500">
                Paste the one-time reset token shared with you.
              </p>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Reset Token"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (8+ characters)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-slate-900 text-white text-sm font-bold"
              >
                {loading ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
