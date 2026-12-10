import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Gauge, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export function LoginPage() {
  const { loginWithEmail, loginWithGoogle, enterDemo, claimLocalAdmin } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // First-run local admin bootstrap state
  const [adminSetupNeeded, setAdminSetupNeeded] = useState(false);
  const [showAdminClaim, setShowAdminClaim] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => setAdminSetupNeeded(res.localAdminSetupRequired))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await loginWithEmail(email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await loginWithGoogle();
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async (role: 'Administrator' | 'Water Management Officer') => {
    setError('');
    setLoading(true);
    try {
      await enterDemo(role);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo session.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await claimLocalAdmin({
        email: adminEmail,
        displayName: adminName,
        password: adminPassword,
      });
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to configure local admin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to AquaSentinel
        </Link>
        <div className="flex items-center gap-2.5">
          <Gauge className="w-6 h-6 text-sky-700" />
          <span className="font-display text-xl font-bold text-[#07162b]">AquaSentinel</span>
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold text-slate-900">
          Operator Sign In
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Sign in with your municipal Google account or local utility credentials.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
          >
            Continue with Google (Firebase Auth)
          </button>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="mx-3 text-xs text-slate-500">or local operator credentials</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {!showAdminClaim ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operator@aquasentinel.municipal"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-sky-700 hover:text-sky-900"
                  >
                    Forgot password?
                  </Link>
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-[#07162b] text-white text-sm font-semibold hover:bg-[#0c2340] transition-colors"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <p className="text-xs text-slate-600">
                Set the initial local Administrator password for this instance. Once claimed, this setup form locks automatically.
              </p>
              <div>
                <label htmlFor="claim-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Administrator Name
                </label>
                <input
                  id="claim-name"
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Chief Hydraulic Engineer"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="claim-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Administrator Email
                </label>
                <input
                  id="claim-email"
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@aquasentinel.municipal"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="claim-pass" className="block text-xs font-medium text-slate-700 mb-1">
                  New Password (min 8 chars)
                </label>
                <input
                  id="claim-pass"
                  type="password"
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              {error && (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-sky-700 text-white text-sm font-semibold hover:bg-sky-800"
                >
                  Save Local Admin
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdminClaim(false)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Controlled Sandbox Demo Access */}
          <div className="pt-5 border-t border-slate-200 space-y-2.5">
            <p className="text-xs font-medium text-slate-700">
              Interactive Control Centre Sandbox (Simulated Data)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleDemo('Administrator')}
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-sky-700" />
                Demo Administrator
              </button>
              <button
                type="button"
                onClick={() => handleDemo('Water Management Officer')}
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors"
              >
                <UserCheck className="w-3.5 h-3.5 text-teal-700" />
                Demo Water Officer
              </button>
            </div>
            {adminSetupNeeded && !showAdminClaim && (
              <button
                type="button"
                onClick={() => setShowAdminClaim(true)}
                className="w-full text-center text-xs text-sky-700 hover:text-sky-900 pt-1"
              >
                First-run setup: Claim local Administrator password
              </button>
            )}
          </div>

          <p className="text-center text-xs text-slate-600">
            Need a Water Management Officer account?{' '}
            <Link to="/register" className="font-semibold text-sky-700 hover:text-sky-900">
              Register here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { registerWithEmail } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Municipal Water Distribution');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await registerWithEmail({ email, password, displayName, department });
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </Link>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Register Water Management Officer
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          New registrations are provisioned with Water Management Officer permissions. Administrators
          can elevate roles in the Admin Panel.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4"
        >
          <div>
            <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Clara Lindstrom"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Official Email
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="clara.lindstrom@waterauthority.org"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="reg-dept" className="block text-xs font-medium text-slate-700 mb-1.5">
              Department / District
            </label>
            <input
              id="reg-dept"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-pass" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password (min 8 chars)
              </label>
              <input
                id="reg-pass"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="reg-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-red-700" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-[#07162b] text-white text-sm font-semibold hover:bg-[#0c2340] transition-colors"
          >
            {loading ? 'Creating Account...' : 'Create Officer Account'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.forgotPassword(email);
      setIssuedCode(res.resetCode);
      setResetCode(res.resetCode);
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.resetPassword({ email, resetCode, newPassword });
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </Link>
        <h1 className="font-display text-2xl font-bold text-slate-900">Password Reset</h1>
        <p className="mt-1 text-sm text-slate-600">
          Recover access to your local AquaSentinel operator account.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {step === 'request' && (
            <form onSubmit={handleRequest} className="space-y-4">
              <div>
                <label htmlFor="fp-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Registered Email Address
                </label>
                <input
                  id="fp-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="elena.vance@aquasentinel.municipal"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              {error && (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-[#07162b] text-white text-sm font-semibold hover:bg-[#0c2340]"
              >
                {loading ? 'Generating Code...' : 'Generate Reset Verification Code'}
              </button>
            </form>
          )}

          {step === 'reset' && (
            <form onSubmit={handleReset} className="space-y-4">
              <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 text-xs text-sky-900">
                Verification code issued for local preview environment:{' '}
                <strong className="font-mono">{issuedCode}</strong>
              </div>
              <div>
                <label htmlFor="fp-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Verification Code
                </label>
                <input
                  id="fp-code"
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="fp-new" className="block text-xs font-medium text-slate-700 mb-1.5">
                  New Password (min 8 chars)
                </label>
                <input
                  id="fp-new"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              {error && (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-[#07162b] text-white text-sm font-semibold hover:bg-[#0c2340]"
              >
                {loading ? 'Updating Password...' : 'Reset Password'}
              </button>
            </form>
          )}

          {step === 'done' && (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <p className="text-sm font-medium text-slate-900">
                Your password has been updated securely.
              </p>
              <Link
                to="/login"
                className="inline-block px-5 py-2.5 rounded-lg bg-[#07162b] text-white text-sm font-medium"
              >
                Return to Sign In
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
