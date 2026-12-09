import React, { useState } from 'react';
import { Phone, ShieldCheck, FolderSearch, Database, AlertCircle, Mail, Lock, ArrowRight } from 'lucide-react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  isFirebaseConfigured,
} from '../lib/firebase';
import type { User } from 'firebase/auth';

interface AuthGateProps {
  user: User | null;
  authReady: boolean;
  onRefreshUser: () => Promise<void>;
}

export const AuthGate: React.FC<AuthGateProps> = ({ user, authReady, onRefreshUser }) => {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="w-10 h-10 border-3 border-blue-900 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-medium text-slate-700">Loading VoIPVault workspace...</p>
      </div>
    );
  }

  if (!isFirebaseConfigured) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 text-amber-700 mb-3">
            <AlertCircle className="w-6 h-6 shrink-0" />
            <h1 className="text-lg font-semibold text-slate-900">Firebase Configuration Required</h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            Cloud authentication and Firestore settings are missing or using placeholder values. Configure{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">firebase-applet-config.json</code>{' '}
            or set your <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">VITE_FIREBASE_*</code>{' '}
            environment variables before signing in.
          </p>
        </div>
      </div>
    );
  }

  // Signed in via Email/Password but email not verified yet
  if (user && !user.emailVerified) {
    const handleResend = async () => {
      setBusy(true);
      setErrorMsg('');
      setInfoMsg('');
      try {
        await sendEmailVerification(user);
        setInfoMsg('Verification email sent. Check your inbox and click the link, then click Refresh Status.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to send verification email.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-900 flex items-center justify-center">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Verify your email address</h1>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-5">
            To protect your office IP Phone records, Cloud Firestore requires a verified email address before reading or writing documents.
          </p>
          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
          )}
          {infoMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{infoMsg}</div>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onRefreshUser}
              disabled={busy}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors"
            >
              I Verified My Email — Refresh
            </button>
            <button
              type="button"
              onClick={handleResend}
              disabled={busy}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Resend Email
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Sign-in popup was closed before completing authentication.');
      } else if (msg.includes('unauthorized-domain')) {
        setErrorMsg(
          'This domain is not yet allowlisted in Firebase Authentication -> Settings -> Authorized domains.'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      if (isRegister) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(cred.user);
        setInfoMsg('Account created. A verification email has been sent to your inbox.');
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setErrorMsg(
          'Email/Password sign-in is not enabled in Firebase Console yet. Use Google Sign-In above, or enable Email/Password under Firebase Console -> Authentication -> Sign-in method.'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12">
      {/* Left Dark Blue Brand Panel */}
      <div className="lg:col-span-5 bg-[#0F1E3D] text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 mb-10">
            <div className="w-10 h-10 rounded-lg bg-blue-600/30 border border-blue-400/30 flex items-center justify-center">
              <Phone className="w-5 h-5 text-blue-200" />
            </div>
            <span className="text-xl font-semibold tracking-tight">VoIPVault</span>
          </div>

          <h1 className="text-3xl font-semibold leading-tight tracking-tight mb-4 text-balance">
            Centralized IP Phone Document Management
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-md mb-10">
            Organize your 2025 and 2026 Excel spreadsheets, Word reports, and PDF records in one secure office repository with automatic data extraction and instant search.
          </p>

          <div className="space-y-5 text-sm">
            <div className="flex items-start gap-3">
              <FolderSearch className="w-5 h-5 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-white">Bulk Folder Upload & Year Tagging</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Upload entire 2025 and 2026 folder trees while preserving original filenames and paths.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-white">Cloud Firestore Metadata Sync</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Search serial numbers, IP addresses, MACs, extensions, and employees across sessions on the Firebase Spark free plan.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-blue-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-white">Private Single-Account Access</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Protected by Firebase Authentication and strict owner-only Firestore security rules.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 mt-10">
          Office IP Phone Archive · 2025 & 2026 Records
        </p>
      </div>

      {/* Right Sign-In Panel */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <h2 className="text-xl font-semibold text-slate-900 mb-1.5">Sign in to your workspace</h2>
          <p className="text-sm text-slate-500 mb-6">
            Access your indexed IP Phone documents, notes, and backups.
          </p>

          {errorMsg && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
              {infoMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={busy}
            className="w-full flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81z"
              />
            </svg>
            {busy ? 'Signing in...' : 'Continue with Google'}
          </button>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <button
                type="button"
                onClick={() => setShowEmailForm((v) => !v)}
                className="bg-white px-3 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
              >
                {showEmailForm ? 'Hide email/password login' : 'Or sign in with email & password'}
              </button>
            </div>
          </div>

          {showEmailForm && (
            <form onSubmit={handleEmailSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="office@company.com"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors cursor-pointer"
              >
                {isRegister ? 'Create Verified Account' : 'Sign In with Email'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="text-xs text-center text-slate-500">
                {isRegister ? 'Already have an account?' : 'Need an email account?'}{' '}
                <button
                  type="button"
                  onClick={() => setIsRegister((v) => !v)}
                  className="text-blue-900 font-medium hover:underline cursor-pointer"
                >
                  {isRegister ? 'Sign in instead' : 'Register with email'}
                </button>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
