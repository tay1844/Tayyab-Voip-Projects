import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  LayoutDashboard,
  Files,
  Calendar,
  FileSpreadsheet,
  FileText,
  File as FileIcon,
  Search,
  Upload,
  Archive,
  Settings,
  Phone,
  Menu,
  X,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { auth, signOut, testFirestoreConnection } from './lib/firebase';
import {
  ensureUserProfile,
  fetchUserDocuments,
  fetchUserFolders,
} from './lib/firestoreService';
import { getLocalStorageSummary } from './lib/indexedDbStorage';
import type {
  FolderRecord,
  IpPhoneDocument,
  LocalStorageSummary,
  UserProfile,
} from './types/documents';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { UploadView } from './components/UploadView';
import { DocumentBrowserView } from './components/DocumentBrowserView';
import { SearchView } from './components/SearchView';
import { DocumentDetailModal } from './components/DocumentDetailModal';
import { BackupRestoreView } from './components/BackupRestoreView';
import { SettingsView } from './components/SettingsView';
import { NotFoundView } from './components/NotFoundView';

type NavRoute =
  | 'dashboard'
  | 'documents'
  | 'year-2025'
  | 'year-2026'
  | 'excel'
  | 'word'
  | 'pdf'
  | 'search'
  | 'upload'
  | 'backup'
  | 'settings';

const VALID_ROUTES = new Set<string>([
  'dashboard',
  'documents',
  'year-2025',
  'year-2026',
  'excel',
  'word',
  'pdf',
  'search',
  'upload',
  'backup',
  'settings',
]);

function parseHashRoute(): { route: string; valid: boolean } {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { route: 'dashboard', valid: true };
  return { route: raw, valid: VALID_ROUTES.has(raw) };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [documents, setDocuments] = useState<IpPhoneDocument[]>([]);
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [localSummary, setLocalSummary] = useState<LocalStorageSummary>({
    blobCount: 0,
    totalBytes: 0,
    availableIds: new Set(),
  });
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');

  const [routeState, setRouteState] = useState<{ route: string; valid: boolean }>(() =>
    parseHashRoute()
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchSeed, setSearchSeed] = useState('');
  const [activeDoc, setActiveDoc] = useState<IpPhoneDocument | null>(null);

  // Sync hash navigation so refreshes and direct links work on GitHub Pages
  useEffect(() => {
    const onHashChange = () => {
      setRouteState(parseHashRoute());
      setMobileMenuOpen(false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((route: NavRoute | string) => {
    window.location.hash = `#/${route}`;
    setRouteState(parseHashRoute());
    setMobileMenuOpen(false);
  }, []);

  // Auth listener + startup Firestore connectivity verification
  useEffect(() => {
    void testFirestoreConnection().then((res) => {
      if (!res.ok && res.message) {
        setDataError(res.message);
      }
    });

    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspaceData = useCallback(async (uid: string, currentUser: User) => {
    setDataLoading(true);
    setDataError('');
    try {
      const [userProf, docsList, foldersList, localInfo] = await Promise.all([
        ensureUserProfile(currentUser),
        fetchUserDocuments(uid),
        fetchUserFolders(uid),
        getLocalStorageSummary(uid),
      ]);
      setProfile(userProf);
      setDocuments(docsList);
      setFolders(foldersList);
      setLocalSummary(localInfo);
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Unable to load workspace data.';
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.error) msg = parsed.error;
      } catch {
        // Keep string message
      }
      setDataError(msg);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user && user.emailVerified) {
      void loadWorkspaceData(user.uid, user);
    } else if (authReady && !user) {
      setDocuments([]);
      setFolders([]);
      setProfile(null);
      setActiveDoc(null);
    }
  }, [authReady, user, loadWorkspaceData]);

  const handleRefreshVerifiedUser = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    setUser({ ...auth.currentUser } as User);
  };

  if (!authReady || !user || !user.emailVerified) {
    return (
      <AuthGate
        user={user}
        authReady={authReady}
        onRefreshUser={handleRefreshVerifiedUser}
      />
    );
  }

  const refreshLocalSummary = async () => {
    const info = await getLocalStorageSummary(user.uid);
    setLocalSummary(info);
  };

  const handleUploadComplete = (newDocs: IpPhoneDocument[], newFolders: FolderRecord[]) => {
    if (newFolders.length > 0) {
      setFolders((prev) => [...prev, ...newFolders].sort((a, b) => a.path.localeCompare(b.path)));
    }
    if (newDocs.length > 0) {
      setDocuments((prev) => [...newDocs, ...prev]);
      void refreshLocalSummary();
    }
  };

  const handleDocumentUpdated = (docId: string, patch: Partial<IpPhoneDocument>) => {
    setDocuments((prev) => prev.map((d) => (d.id === docId ? { ...d, ...patch } : d)));
    setActiveDoc((prev) => (prev && prev.id === docId ? { ...prev, ...patch } : prev));
  };

  const handleDocumentDeleted = (docId: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    setActiveDoc((prev) => (prev && prev.id === docId ? null : prev));
    void refreshLocalSummary();
  };

  const navItems: Array<{ id: NavRoute; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { id: 'documents', label: 'All Documents', icon: <Files className="w-4 h-4 shrink-0" />, count: documents.length },
    {
      id: 'year-2025',
      label: 'IP Phone 2025',
      icon: <Calendar className="w-4 h-4 shrink-0" />,
      count: documents.filter((d) => d.year === '2025').length,
    },
    {
      id: 'year-2026',
      label: 'IP Phone 2026',
      icon: <Calendar className="w-4 h-4 shrink-0" />,
      count: documents.filter((d) => d.year === '2026').length,
    },
    {
      id: 'excel',
      label: 'Excel Records',
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
      count: documents.filter((d) => d.fileType === 'excel').length,
    },
    {
      id: 'word',
      label: 'Word Documents',
      icon: <FileText className="w-4 h-4 shrink-0" />,
      count: documents.filter((d) => d.fileType === 'word').length,
    },
    {
      id: 'pdf',
      label: 'PDF Documents',
      icon: <FileIcon className="w-4 h-4 shrink-0" />,
      count: documents.filter((d) => d.fileType === 'pdf').length,
    },
    { id: 'search', label: 'Search Documents', icon: <Search className="w-4 h-4 shrink-0" /> },
    { id: 'upload', label: 'Upload Files', icon: <Upload className="w-4 h-4 shrink-0" /> },
    { id: 'backup', label: 'Backup & Restore', icon: <Archive className="w-4 h-4 shrink-0" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4 shrink-0" /> },
  ];

  const renderPage = () => {
    if (!routeState.valid) {
      return (
        <NotFoundView
          attemptedRoute={routeState.route}
          onGoHome={() => navigate('dashboard')}
        />
      );
    }

    switch (routeState.route as NavRoute) {
      case 'dashboard':
        return (
          <DashboardView
            documents={documents}
            localSummary={localSummary}
            loading={dataLoading}
            onQuickSearch={(q) => {
              setSearchSeed(q);
              navigate('search');
            }}
            onNavigate={(r) => navigate(r)}
            onOpenDocument={(doc) => setActiveDoc(doc)}
          />
        );
      case 'documents':
        return (
          <DocumentBrowserView
            title="All Documents"
            subtitle="Complete archive of uploaded IP Phone spreadsheets, Word files, and PDFs"
            ownerId={user.uid}
            documents={documents}
            folders={folders}
            localAvailableIds={localSummary.availableIds}
            onOpenDocument={(doc) => setActiveDoc(doc)}
            onGoToUpload={() => navigate('upload')}
            onFolderCreated={(fld) =>
              setFolders((prev) => [...prev, fld].sort((a, b) => a.path.localeCompare(b.path)))
            }
            onFolderDeleted={(fldId) =>
              setFolders((prev) => prev.filter((f) => f.id !== fldId))
            }
            onDocumentUpdated={handleDocumentUpdated}
            onDocumentDeleted={handleDocumentDeleted}
          />
        );
      case 'year-2025':
        return (
          <DocumentBrowserView
            title="IP Phone 2025"
            subtitle="Records automatically classified or filed under 2025"
            ownerId={user.uid}
            documents={documents}
            folders={folders}
            localAvailableIds={localSummary.availableIds}
            lockedYear="2025"
            onOpenDocument={(doc) => setActiveDoc(doc)}
            onGoToUpload={() => navigate('upload')}
            onFolderCreated={(fld) =>
              setFolders((prev) => [...prev, fld].sort((a, b) => a.path.localeCompare(b.path)))
            }
            onFolderDeleted={(fldId) =>
              setFolders((prev) => prev.filter((f) => f.id !== fldId))
            }
            onDocumentUpdated={handleDocumentUpdated}
            onDocumentDeleted={handleDocumentDeleted}
          />
        );
      case 'year-2026':
        return (
          <DocumentBrowserView
            title="IP Phone 2026"
            subtitle="Records automatically classified or filed under 2026"
            ownerId={user.uid}
            documents={documents}
            folders={folders}
            localAvailableIds={localSummary.availableIds}
            lockedYear="2026"
            onOpenDocument={(doc) => setActiveDoc(doc)}
            onGoToUpload={() => navigate('upload')}
            onFolderCreated={(fld) =>
              setFolders((prev) => [...prev, fld].sort((a, b) => a.path.localeCompare(b.path)))
            }
            onFolderDeleted={(fldId) =>
              setFolders((prev) => prev.filter((f) => f.id !== fldId))
            }
            onDocumentUpdated={handleDocumentUpdated}
            onDocumentDeleted={handleDocumentDeleted}
          />
        );
      case 'excel':
        return (
          <DocumentBrowserView
            title="Excel Records"
            subtitle="Spreadsheets (.xlsx, .xls, .csv) with extracted device inventory & repair tables"
            ownerId={user.uid}
            documents={documents}
            folders={folders}
            localAvailableIds={localSummary.availableIds}
            lockedFileType="excel"
            onOpenDocument={(doc) => setActiveDoc(doc)}
            onGoToUpload={() => navigate('upload')}
            onFolderCreated={(fld) =>
              setFolders((prev) => [...prev, fld].sort((a, b) => a.path.localeCompare(b.path)))
            }
            onFolderDeleted={(fldId) =>
              setFolders((prev) => prev.filter((f) => f.id !== fldId))
            }
            onDocumentUpdated={handleDocumentUpdated}
            onDocumentDeleted={handleDocumentDeleted}
          />
        );
      case 'word':
        return (
          <DocumentBrowserView
            title="Word Documents"
            subtitle="Technical reports, complaint forms, and letters (.docx, .doc)"
            ownerId={user.uid}
            documents={documents}
            folders={folders}
            localAvailableIds={localSummary.availableIds}
            lockedFileType="word"
            onOpenDocument={(doc) => setActiveDoc(doc)}
            onGoToUpload={() => navigate('upload')}
            onFolderCreated={(fld) =>
              setFolders((prev) => [...prev, fld].sort((a, b) => a.path.localeCompare(b.path)))
            }
            onFolderDeleted={(fldId) =>
              setFolders((prev) => prev.filter((f) => f.id !== fldId))
            }
            onDocumentUpdated={handleDocumentUpdated}
            onDocumentDeleted={handleDocumentDeleted}
          />
        );
      case 'pdf':
        return (
          <DocumentBrowserView
            title="PDF Documents"
            subtitle="Invoices, warranty certificates, and scanned technical reports (.pdf)"
            ownerId={user.uid}
            documents={documents}
            folders={folders}
            localAvailableIds={localSummary.availableIds}
            lockedFileType="pdf"
            onOpenDocument={(doc) => setActiveDoc(doc)}
            onGoToUpload={() => navigate('upload')}
            onFolderCreated={(fld) =>
              setFolders((prev) => [...prev, fld].sort((a, b) => a.path.localeCompare(b.path)))
            }
            onFolderDeleted={(fldId) =>
              setFolders((prev) => prev.filter((f) => f.id !== fldId))
            }
            onDocumentUpdated={handleDocumentUpdated}
            onDocumentDeleted={handleDocumentDeleted}
          />
        );
      case 'search':
        return (
          <SearchView
            key={searchSeed}
            ownerId={user.uid}
            documents={documents}
            initialQuery={searchSeed}
            localAvailableIds={localSummary.availableIds}
            onOpenDocument={(doc) => setActiveDoc(doc)}
          />
        );
      case 'upload':
        return (
          <UploadView
            ownerId={user.uid}
            folders={folders}
            existingDocuments={documents}
            onDataChanged={handleUploadComplete}
            onOpenDocument={(doc) => setActiveDoc(doc)}
          />
        );
      case 'backup':
        return (
          <BackupRestoreView
            ownerId={user.uid}
            documents={documents}
            folders={folders}
            localSummary={localSummary}
            onRestoreCompleted={() => loadWorkspaceData(user.uid, user)}
          />
        );
      case 'settings':
        return (
          <SettingsView
            user={user}
            profile={profile}
            documentCount={documents.length}
            folderCount={folders.length}
            localSummary={localSummary}
            onProfileUpdated={(yr) =>
              setProfile((p) => (p ? { ...p, defaultYearFilter: yr } : p))
            }
          />
        );
    }
  };

  const activeNavTitle =
    navItems.find((n) => n.id === routeState.route)?.label || 'Page Not Found';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0F1E3D] text-slate-200 border-r border-slate-900">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-600/30 border border-blue-400/30 flex items-center justify-center shrink-0">
            <Phone className="w-4 h-4 text-blue-200" />
          </div>
          <span className="text-base font-semibold tracking-tight text-white whitespace-nowrap">
            VoIPVault
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = routeState.valid && routeState.route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3.5 border-t border-white/10 text-xs">
          <p className="text-slate-300 font-medium truncate">
            {user.displayName || user.email}
          </p>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="text-slate-400 hover:text-white mt-0.5 cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0F1E3D] text-slate-200 flex flex-col h-full z-10">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <span className="text-base font-semibold text-white">VoIPVault</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const active = routeState.valid && routeState.route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                      active
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="font-mono tabular-nums text-xs text-slate-400">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: 3 clean zones */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-700 hover:bg-slate-100 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900 truncate whitespace-nowrap">
              {activeNavTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void loadWorkspaceData(user.uid, user)}
              title="Refresh Cloud Records"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
              Sync
            </button>
            <button
              type="button"
              onClick={() => navigate('upload')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">
          {dataError && (
            <div className="mb-6 bg-red-50 border border-red-200 text-red-900 rounded-xl p-4 flex items-start justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Cloud Sync Notice</p>
                  <p className="mt-0.5 leading-relaxed">{dataError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadWorkspaceData(user.uid, user)}
                className="px-3 py-1 bg-white border border-red-300 rounded font-medium hover:bg-red-100 shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {renderPage()}
        </main>
      </div>

      {/* Document Inspector & Preview Modal */}
      {activeDoc && (
        <DocumentDetailModal
          ownerId={user.uid}
          document={activeDoc}
          onClose={() => setActiveDoc(null)}
          onDocumentUpdated={handleDocumentUpdated}
          onDocumentDeleted={handleDocumentDeleted}
          onBlobAttached={() => void refreshLocalSummary()}
        />
      )}
    </div>
  );
}
