import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileDown,
  Archive,
  Upload,
  CheckCircle2,
  AlertTriangle,
  HardDrive,
} from 'lucide-react';
import type { FolderRecord, IpPhoneDocument, LocalStorageSummary } from '../types/documents';
import {
  exportAllOriginalFilesZip,
  exportFullBackupZip,
  exportMetadataToSpreadsheet,
  restoreFromBackupFile,
} from '../lib/backupService';
import { formatBytes } from '../lib/searchEngine';

interface BackupRestoreViewProps {
  ownerId: string;
  documents: IpPhoneDocument[];
  folders: FolderRecord[];
  localSummary: LocalStorageSummary;
  onRestoreCompleted: () => Promise<void>;
}

export const BackupRestoreView: React.FC<BackupRestoreViewProps> = ({
  ownerId,
  documents,
  folders,
  localSummary,
  onRestoreCompleted,
}) => {
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null);
  const [busyMessage, setBusyMessage] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const handleExportFullBackup = async () => {
    setBusyMessage('Packaging full collection backup ZIP...');
    setErrorMessage('');
    setStatusMessage('');
    try {
      const { includedBlobs } = await exportFullBackupZip(ownerId, folders, documents);
      setStatusMessage(
        `Full backup downloaded (${documents.length} metadata records, ${folders.length} folders, and ${includedBlobs} original binary files).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBusyMessage('');
    }
  };

  const handleDownloadOriginalsZip = async () => {
    setBusyMessage('Archiving original uploaded documents...');
    setErrorMessage('');
    setStatusMessage('');
    try {
      const count = await exportAllOriginalFilesZip(ownerId, documents);
      setStatusMessage(`Downloaded ZIP containing ${count} original uploaded files.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Original files download failed.');
    } finally {
      setBusyMessage('');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreFile) return;
    const file = pendingRestoreFile;
    setPendingRestoreFile(null);
    setBusyMessage('Starting backup restore...');
    setErrorMessage('');
    setStatusMessage('');
    try {
      const res = await restoreFromBackupFile(file, ownerId, documents, folders, (msg) =>
        setBusyMessage(msg)
      );
      await onRestoreCompleted();
      setStatusMessage(
        `Restore complete: ${res.foldersRestored} folders restored, ${res.docsRestored} document records restored, ${res.blobsRestored} original files cached locally, ${res.docsSkipped} existing duplicates skipped.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Backup restore failed.');
    } finally {
      setBusyMessage('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Architecture & Spark Plan Transparency Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-900 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Backup & Recovery</h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Your searchable IP Phone metadata, extracted fields, folders, and notes are stored permanently in Cloud Firestore on the Firebase Spark (free) plan. Because Firebase Cloud Storage requires paid Blaze billing on new projects, original binary files (Excel, Word, PDF) are cached locally in your browser&apos;s IndexedDB ({localSummary.blobCount} files · {formatBytes(localSummary.totalBytes)}).
            </p>
            <p className="text-xs text-slate-500 mt-2">
              Download a Full Collection Backup (.zip) periodically to keep a portable copy of both your cloud index and original documents across computers.
            </p>
          </div>
        </div>
      </div>

      {busyMessage && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-3 text-xs font-medium">
          {busyMessage}
        </div>
      )}
      {statusMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div className="bg-red-50 border border-red-200 text-red-900 rounded-xl px-4 py-3 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Export Grid */}
      <div className="grid md:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Export Searchable Metadata</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Export all {documents.length} IP Phone records (model, serial number, IP, MAC, employee, department, location, extension, warranty, issues, and notes) as a clean spreadsheet.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              disabled={documents.length === 0 || Boolean(busyMessage)}
              onClick={() => exportMetadataToSpreadsheet(documents, 'xlsx')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export to Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={documents.length === 0 || Boolean(busyMessage)}
              onClick={() => exportMetadataToSpreadsheet(documents, 'csv')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              Export to CSV
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Complete Archive & Original Files</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Download a full ZIP backup containing your folder hierarchy, Cloud Firestore metadata manifest, and all cached original Excel/Word/PDF files.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              disabled={documents.length === 0 || Boolean(busyMessage)}
              onClick={handleExportFullBackup}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F1E3D] hover:bg-blue-900 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <Archive className="w-4 h-4" />
              Full Collection Backup (.zip)
            </button>
            <button
              type="button"
              disabled={localSummary.blobCount === 0 || Boolean(busyMessage)}
              onClick={handleDownloadOriginalsZip}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              Download Originals (.zip)
            </button>
          </div>
        </div>
      </div>

      {/* Restore Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Restore from Backup</h3>
          <p className="text-xs text-slate-500 mt-1">
            Select a previously exported <code className="font-mono bg-slate-100 px-1 rounded">voipvault-full-backup-*.zip</code> archive. Existing records with matching hashes are preserved and skipped safely — no data is ever overwritten or deleted automatically.
          </p>
        </div>

        <div>
          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Select Backup File (.zip or .json)
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".zip,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setPendingRestoreFile(f);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>
      </div>

      {/* Confirm Restore Modal */}
      {pendingRestoreFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Confirm Backup Restore</h3>
            <p className="text-sm text-slate-600">
              Restore folders, metadata, and original files from{' '}
              <span className="font-medium text-slate-900">{pendingRestoreFile.name}</span>? Existing records in your workspace will remain intact and duplicates will be skipped.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingRestoreFile(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                Start Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
