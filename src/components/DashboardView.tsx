import React, { useState } from 'react';
import {
  Search,
  Upload,
  FileSpreadsheet,
  FileText,
  File as FileIcon,
  FolderOpen,
  HardDrive,
  Clock,
  ArrowRight,
  Archive,
} from 'lucide-react';
import type { IpPhoneDocument, LocalStorageSummary } from '../types/documents';
import { formatBytes } from '../lib/searchEngine';

interface DashboardViewProps {
  documents: IpPhoneDocument[];
  localSummary: LocalStorageSummary;
  loading: boolean;
  onQuickSearch: (query: string) => void;
  onNavigate: (route: string) => void;
  onOpenDocument: (doc: IpPhoneDocument) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  documents,
  localSummary,
  loading,
  onQuickSearch,
  onNavigate,
  onOpenDocument,
}) => {
  const [searchInput, setSearchInput] = useState('');

  const totalFiles = documents.length;
  const excelCount = documents.filter((d) => d.fileType === 'excel').length;
  const wordCount = documents.filter((d) => d.fileType === 'word').length;
  const pdfCount = documents.filter((d) => d.fileType === 'pdf').length;
  const count2025 = documents.filter((d) => d.year === '2025').length;
  const count2026 = documents.filter((d) => d.year === '2026').length;

  const totalMetadataBytes = documents.reduce((acc, d) => acc + (d.sizeBytes || 0), 0);
  const recentlyUploaded = [...documents]
    .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''))
    .slice(0, 6);
  const recentlyOpened = [...documents]
    .filter((d) => Boolean(d.lastOpenedAt))
    .sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt))
    .slice(0, 6);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onQuickSearch(searchInput);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-14 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Quick Search Hero Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              IP Phone Document Overview
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Search across 2025 and 2026 Excel, Word, and PDF records by serial number, IP, MAC, extension, or employee.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload Folders
            </button>
            <button
              type="button"
              onClick={() => onNavigate('backup')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Archive className="w-4 h-4" />
              Backup
            </button>
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="mt-5 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Quick search: serial number, IP address, MAC, extension, employee name, or keyword..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F1E3D] hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Search Documents
          </button>
        </form>
      </div>

      {/* 6 KPI Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="text-left bg-white border border-slate-200 hover:border-blue-900/40 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Total Uploaded Files</p>
          <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-2">{totalFiles}</p>
          <p className="text-xs text-slate-400 mt-1">All indexed documents</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('excel')}
          className="text-left bg-white border border-slate-200 hover:border-blue-900/40 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Excel Files</p>
          <p className="text-2xl font-semibold text-emerald-700 tabular-nums mt-2">{excelCount}</p>
          <p className="text-xs text-slate-400 mt-1">.xlsx · .xls · .csv</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('word')}
          className="text-left bg-white border border-slate-200 hover:border-blue-900/40 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Word Documents</p>
          <p className="text-2xl font-semibold text-blue-800 tabular-nums mt-2">{wordCount}</p>
          <p className="text-xs text-slate-400 mt-1">.docx · .doc</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('pdf')}
          className="text-left bg-white border border-slate-200 hover:border-blue-900/40 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">PDF Documents</p>
          <p className="text-2xl font-semibold text-red-700 tabular-nums mt-2">{pdfCount}</p>
          <p className="text-xs text-slate-400 mt-1">.pdf records</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('year-2025')}
          className="text-left bg-white border border-slate-200 hover:border-blue-900/40 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">2025 Records</p>
          <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-2">{count2025}</p>
          <p className="text-xs text-slate-400 mt-1">IP Phone 2025</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('year-2026')}
          className="text-left bg-white border border-slate-200 hover:border-blue-900/40 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">2026 Records</p>
          <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-2">{count2026}</p>
          <p className="text-xs text-slate-400 mt-1">IP Phone 2026</p>
        </button>
      </div>

      {/* Storage Usage Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-blue-900 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Storage Usage</h3>
            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
              Cloud Firestore index: {totalFiles} records ({formatBytes(totalMetadataBytes)} cataloged) · Local browser cache: {localSummary.blobCount} original files ({formatBytes(localSummary.totalBytes)})
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Metadata syncs permanently in Cloud Firestore (Spark free plan). Original binary files are cached locally in IndexedDB — export a ZIP backup regularly to protect against browser resets.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('backup')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Manage Backups
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Empty State or Recent Activity Lists */}
      {totalFiles === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-900 flex items-center justify-center mx-auto mb-4">
            <FolderOpen className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">No IP Phone documents uploaded yet</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5 mb-6">
            Upload your 2025 and 2026 IP Phone folders containing Excel sheets, Word reports, and PDFs. All folders, filenames, and extracted device details will be organized automatically.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload 2025 / 2026 Folders
            </button>
            <button
              type="button"
              onClick={() => onNavigate('backup')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Restore Previous Backup
            </button>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Recently Uploaded */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Recently Uploaded Files</h3>
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="text-xs font-medium text-blue-900 hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {recentlyUploaded.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onOpenDocument(doc)}
                  className="w-full px-5 py-3 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {doc.fileType === 'excel' ? (
                      <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : doc.fileType === 'word' ? (
                      <FileText className="w-4 h-4 text-blue-800 shrink-0" />
                    ) : (
                      <FileIcon className="w-4 h-4 text-red-700 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{doc.fileName}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {doc.folderPath || 'Root'} · {doc.year} · {formatBytes(doc.sizeBytes)}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                    {doc.createdAtIso ? doc.createdAtIso.slice(0, 10) : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Recently Opened */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Recently Opened Files</h3>
              <span className="text-xs text-slate-400 tabular-nums">{recentlyOpened.length} recent</span>
            </div>
            {recentlyOpened.length === 0 ? (
              <div className="p-8 text-center">
                <Clock className="w-6 h-6 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-500">
                  Files you preview or inspect will appear here for quick reopening.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentlyOpened.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onOpenDocument(doc)}
                    className="w-full px-5 py-3 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {doc.fileType === 'excel' ? (
                        <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                      ) : doc.fileType === 'word' ? (
                        <FileText className="w-4 h-4 text-blue-800 shrink-0" />
                      ) : (
                        <FileIcon className="w-4 h-4 text-red-700 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{doc.fileName}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {doc.ipPhoneModel || doc.serialNumber || doc.employeeName || doc.folderPath || 'Root'} · {doc.year}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                      {doc.lastOpenedAt.slice(0, 10)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
