import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { LogOut, Check, Shield, Globe, FolderUp } from 'lucide-react';
import type { LocalStorageSummary, UserProfile } from '../types/documents';
import { firebasePublicSummary, signOut, auth } from '../lib/firebase';
import { updateUserDefaultYear } from '../lib/firestoreService';
import { formatBytes } from '../lib/searchEngine';

interface SettingsViewProps {
  user: User;
  profile: UserProfile | null;
  documentCount: number;
  folderCount: number;
  localSummary: LocalStorageSummary;
  onProfileUpdated: (year: 'All' | '2025' | '2026') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  profile,
  documentCount,
  folderCount,
  localSummary,
  onProfileUpdated,
}) => {
  const [defaultYear, setDefaultYear] = useState<'All' | '2025' | '2026'>(
    profile?.defaultYearFilter || 'All'
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateUserDefaultYear(user.uid, defaultYear);
      onProfileUpdated(defaultYear);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Account & Preferences */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Authorized Account</h2>
          <div className="flex items-center justify-between gap-4 pt-1">
            <div>
              <p className="text-sm font-medium text-slate-900">
                {user.displayName || profile?.displayName || 'Office User'}
              </p>
              <p className="text-xs text-slate-500">{user.email}</p>
              <p className="text-xs text-emerald-700 mt-1">
                Verified account · Owner-only Firestore access active
              </p>
            </div>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>

          <form onSubmit={handleSavePrefs} className="pt-4 border-t border-slate-100 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Dashboard Year Focus
              </label>
              <select
                value={defaultYear}
                onChange={(e) => setDefaultYear(e.target.value as 'All' | '2025' | '2026')}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="All">All Years (2025 & 2026)</option>
                <option value="2025">2025 Only</option>
                <option value="2026">2026 Only</option>
              </select>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Preference'}
              </button>
              {saved && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
            </div>
          </form>
        </div>

        {/* Cloud & Local Status */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-blue-900" />
            <h2 className="text-base font-semibold text-slate-900">Firebase Spark & Storage Status</h2>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <dt className="text-slate-500">Firebase Project ID</dt>
              <dd className="font-mono text-slate-900 mt-1 truncate">{firebasePublicSummary.projectId}</dd>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <dt className="text-slate-500">Firestore Database</dt>
              <dd className="font-mono text-slate-900 mt-1 truncate">{firebasePublicSummary.firestoreDatabaseId}</dd>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <dt className="text-slate-500">Cloud Metadata Index</dt>
              <dd className="font-semibold text-slate-900 tabular-nums mt-1">
                {documentCount} documents · {folderCount} folders
              </dd>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <dt className="text-slate-500">Local IndexedDB Cache</dt>
              <dd className="font-semibold text-slate-900 tabular-nums mt-1">
                {localSummary.blobCount} files · {formatBytes(localSummary.totalBytes)}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-slate-500 leading-relaxed">
            No paid API keys, Cloud Run servers, or Blaze billing are used. Only your verified account can read or write records in Firestore.
          </p>
        </div>
      </div>

      {/* Step-by-Step Office Guides */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <FolderUp className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">
              How to Upload 2025 & 2026 IP Phone Folders
            </h3>
          </div>
          <ol className="list-decimal list-inside space-y-2 text-xs text-slate-600 leading-relaxed">
            <li>Open <strong className="text-slate-800">Upload Files</strong> in the left sidebar.</li>
            <li>Keep Destination set to <strong className="text-slate-800">Workspace Root</strong> and ensure <strong className="text-slate-800">Preserve uploaded folder structure</strong> is checked.</li>
            <li>Click <strong className="text-slate-800">Select Complete Folder</strong> and choose your <code className="font-mono bg-slate-100 px-1 rounded">IP Phone 2025</code> folder. Repeat for <code className="font-mono bg-slate-100 px-1 rounded">IP Phone 2026</code>.</li>
            <li>The system automatically reads subfolders, detects 2025/2026, extracts Excel/Word/PDF contents, skips duplicates, and flags any scanned PDFs requiring OCR.</li>
            <li>Visit <strong className="text-slate-800">Backup & Restore</strong> after large uploads to save a portable ZIP archive.</li>
          </ol>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-semibold text-slate-900">
              GitHub Pages Publishing Checklist
            </h3>
          </div>
          <ol className="list-decimal list-inside space-y-2 text-xs text-slate-600 leading-relaxed">
            <li>Push this repository to GitHub (the included <code className="font-mono bg-slate-100 px-1 rounded">.github/workflows/deploy.yml</code> workflow builds and deploys automatically).</li>
            <li>In GitHub Repo <strong className="text-slate-800">Settings → Pages</strong>, set Source to <strong className="text-slate-800">GitHub Actions</strong>.</li>
            <li>In <strong className="text-slate-800">Firebase Console → Authentication → Settings → Authorized domains</strong>, add <code className="font-mono bg-slate-100 px-1 rounded">YOUR_USERNAME.github.io</code> so Google Sign-In works on your public link.</li>
            <li>All routes use hash navigation (<code className="font-mono bg-slate-100 px-1 rounded">#/dashboard</code>) and relative asset paths (<code className="font-mono bg-slate-100 px-1 rounded">./</code>), preventing GitHub Pages blank white screens on refresh.</li>
          </ol>
        </div>
      </div>
    </div>
  );
};
