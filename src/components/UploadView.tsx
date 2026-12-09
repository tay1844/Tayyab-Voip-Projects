import React, { useRef, useState } from 'react';
import {
  FolderUp,
  FilePlus,
  CheckCircle2,
  AlertTriangle,
  SkipForward,
  Loader2,
  FolderTree,
  ShieldAlert,
} from 'lucide-react';
import type { FolderRecord, FolderYearTag, IpPhoneDocument, UploadItemStatus } from '../types/documents';
import { computeContentHash, extractDocumentContent } from '../lib/documentExtractor';
import { createDocumentRecord, createFolderRecord, generateSafeId } from '../lib/firestoreService';
import { saveLocalFileBlob } from '../lib/indexedDbStorage';
import { formatBytes } from '../lib/searchEngine';

interface UploadViewProps {
  ownerId: string;
  folders: FolderRecord[];
  existingDocuments: IpPhoneDocument[];
  onDataChanged: (newDocs: IpPhoneDocument[], newFolders: FolderRecord[]) => void;
  onOpenDocument: (doc: IpPhoneDocument) => void;
}

interface QueuedFile {
  file: File;
  relativePath: string;
}

function inferFolderYearTag(path: string): FolderYearTag {
  if (/\b2026\b/.test(path)) return '2026';
  if (/\b2025\b/.test(path)) return '2025';
  return 'Other';
}

async function readAllEntriesFromDirectory(dirEntry: FileSystemDirectoryEntry, prefix: string): Promise<QueuedFile[]> {
  const reader = dirEntry.createReader();
  const entries: FileSystemEntry[] = [];

  // readEntries may return batches of 100 entries; loop until empty
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    entries.push(...batch);
  }

  const collected: QueuedFile[] = [];
  for (const entry of entries) {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File>((resolve, reject) => fileEntry.file(resolve, reject));
      collected.push({
        file,
        relativePath: prefix ? `${prefix}/${file.name}` : file.name,
      });
    } else if (entry.isDirectory) {
      const subDir = entry as FileSystemDirectoryEntry;
      const subPrefix = prefix ? `${prefix}/${subDir.name}` : subDir.name;
      const subFiles = await readAllEntriesFromDirectory(subDir, subPrefix);
      collected.push(...subFiles);
    }
  }
  return collected;
}

export const UploadView: React.FC<UploadViewProps> = ({
  ownerId,
  folders,
  existingDocuments,
  onDataChanged,
  onOpenDocument,
}) => {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [preserveHierarchy, setPreserveHierarchy] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [processing, setProcessing] = useState<boolean>(false);
  const [queueItems, setQueueItems] = useState<UploadItemStatus[]>([]);
  const [batchSummary, setBatchSummary] = useState<{
    saved: number;
    duplicates: number;
    errors: number;
    ocrCount: number;
  } | null>(null);

  const createdDocsRef = useRef<IpPhoneDocument[]>([]);

  const processUploadBatch = async (queuedFiles: QueuedFile[]) => {
    const visibleFiles = queuedFiles.filter(
      (q) => !q.file.name.startsWith('.') && q.file.name !== 'Thumbs.db' && q.file.name !== 'desktop.ini'
    );
    if (visibleFiles.length === 0) return;

    setProcessing(true);
    setBatchSummary(null);
    createdDocsRef.current = [];

    const initialStatuses: UploadItemStatus[] = visibleFiles.map((q, i) => ({
      id: `q_${Date.now()}_${i}`,
      fileName: q.file.name,
      relativePath: q.relativePath,
      sizeBytes: q.file.size,
      status: 'queued',
      message: 'Waiting in queue',
    }));
    setQueueItems(initialStatuses);

    const folderMapByPath = new Map<string, FolderRecord>(
      folders.map((f) => [f.path.toLowerCase(), f])
    );
    const newlyCreatedFolders: FolderRecord[] = [];
    const newlyCreatedDocs: IpPhoneDocument[] = [];

    const knownHashes = new Set<string>(
      existingDocuments.map((d) => `${d.contentHash}::${d.originalFileName.toLowerCase()}`)
    );

    const targetFolder = folders.find((f) => f.id === targetFolderId);

    const ensureFolderPath = async (folderPathStr: string): Promise<{ folderId: string; folderPath: string }> => {
      const cleanPath = folderPathStr
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      if (cleanPath.length === 0) {
        return {
          folderId: targetFolder?.id || '',
          folderPath: targetFolder?.path || '',
        };
      }

      let currentParentId = targetFolder?.id || '';
      let runningPath = targetFolder?.path || '';

      for (const segment of cleanPath) {
        runningPath = runningPath ? `${runningPath}/${segment}` : segment;
        const existing = folderMapByPath.get(runningPath.toLowerCase());
        if (existing) {
          currentParentId = existing.id;
        } else {
          const created = await createFolderRecord(
            ownerId,
            segment,
            currentParentId,
            runningPath,
            inferFolderYearTag(runningPath)
          );
          folderMapByPath.set(runningPath.toLowerCase(), created);
          newlyCreatedFolders.push(created);
          currentParentId = created.id;
        }
      }

      return { folderId: currentParentId, folderPath: runningPath };
    };

    let saved = 0;
    let duplicates = 0;
    let errors = 0;
    let ocrCount = 0;

    for (let i = 0; i < visibleFiles.length; i++) {
      const item = visibleFiles[i];
      const statusId = initialStatuses[i].id;

      setQueueItems((prev) =>
        prev.map((row) =>
          row.id === statusId
            ? { ...row, status: 'processing', message: 'Reading & extracting metadata...' }
            : row
        )
      );

      try {
        const buffer = await item.file.arrayBuffer();
        const contentHash = await computeContentHash(buffer);
        const dedupKey = `${contentHash}::${item.file.name.toLowerCase()}`;

        if (knownHashes.has(dedupKey)) {
          duplicates++;
          setQueueItems((prev) =>
            prev.map((row) =>
              row.id === statusId
                ? { ...row, status: 'duplicate', message: 'Skipped (already uploaded)' }
                : row
            )
          );
          continue;
        }

        // Resolve preserved folder path
        const parts = item.relativePath.split('/');
        const dirParts = parts.length > 1 ? parts.slice(0, -1) : [];
        const rawDirPath = preserveHierarchy ? dirParts.join('/') : '';
        const { folderId, folderPath } = await ensureFolderPath(rawDirPath);

        const extraction = await extractDocumentContent(item.file.name, folderPath, buffer);
        const docId = generateSafeId('doc');

        // Store original binary file in local IndexedDB first
        await saveLocalFileBlob(
          ownerId,
          docId,
          item.file.name,
          item.file.type || 'application/octet-stream',
          buffer
        );

        // Store searchable metadata & extracted fields in Cloud Firestore
        const savedDoc = await createDocumentRecord({
          id: docId,
          ownerId,
          fileName: item.file.name,
          originalFileName: item.file.name,
          fileType: extraction.fileType,
          extension: extraction.extension,
          mimeType: item.file.type || 'application/octet-stream',
          sizeBytes: item.file.size,
          folderId,
          folderPath,
          year: extraction.year,
          contentHash: extraction.contentHash,
          extractionStatus: extraction.extractionStatus,
          extractionNote: extraction.extractionNote,
          extractedText: extraction.extractedText,
          ...extraction.fields,
          notes: '',
          lastOpenedAt: '',
        });

        knownHashes.add(dedupKey);
        newlyCreatedDocs.push(savedDoc);
        createdDocsRef.current.push(savedDoc);
        saved++;
        if (extraction.extractionStatus === 'ocr_required') ocrCount++;

        const summaryDetails: string[] = [
          `Year: ${savedDoc.year}`,
          savedDoc.ipPhoneModel ? `Model: ${savedDoc.ipPhoneModel}` : '',
          savedDoc.serialNumber ? `S/N: ${savedDoc.serialNumber}` : '',
          savedDoc.ipAddress ? `IP: ${savedDoc.ipAddress}` : '',
          savedDoc.extractionStatus === 'ocr_required' ? 'OCR required for full text' : '',
        ].filter(Boolean);

        setQueueItems((prev) =>
          prev.map((row) =>
            row.id === statusId
              ? {
                  ...row,
                  status: 'done',
                  docId: savedDoc.id,
                  message: summaryDetails.join(' · ') || 'Indexed and saved',
                }
              : row
          )
        );
      } catch (err) {
        errors++;
        setQueueItems((prev) =>
          prev.map((row) =>
            row.id === statusId
              ? {
                  ...row,
                  status: 'error',
                  message: err instanceof Error ? err.message : 'Failed to process file',
                }
              : row
          )
        );
      }
    }

    if (newlyCreatedDocs.length > 0 || newlyCreatedFolders.length > 0) {
      onDataChanged(newlyCreatedDocs, newlyCreatedFolders);
    }

    setBatchSummary({ saved, duplicates, errors, ocrCount });
    setProcessing(false);
  };

  const handleFolderSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const queued: QueuedFile[] = files.map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
    void processUploadBatch(queued);
    e.target.value = '';
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const queued: QueuedFile[] = files.map((file) => ({
      file,
      relativePath: file.name,
    }));
    void processUploadBatch(queued);
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (processing) return;

    const items = Array.from(e.dataTransfer.items || []);
    const collected: QueuedFile[] = [];

    for (const item of items) {
      const entry = item.webkitGetAsEntry?.();
      if (entry) {
        if (entry.isDirectory) {
          const dirFiles = await readAllEntriesFromDirectory(
            entry as FileSystemDirectoryEntry,
            entry.name
          );
          collected.push(...dirFiles);
        } else if (entry.isFile) {
          const file = await new Promise<File>((resolve, reject) =>
            (entry as FileSystemFileEntry).file(resolve, reject)
          );
          collected.push({ file, relativePath: file.name });
        }
      } else {
        const f = item.getAsFile();
        if (f) collected.push({ file: f, relativePath: f.name });
      }
    }

    if (collected.length > 0) {
      void processUploadBatch(collected);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Destination Options */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-slate-900">Bulk Folder & File Upload</h2>
        <p className="text-sm text-slate-500 mt-1">
          Select entire 2025 or 2026 IP Phone folders (including subfolders) or individual documents. Original files are read safely without modifying or deleting files on your computer.
        </p>

        <div className="grid sm:grid-cols-2 gap-4 mt-5 pt-5 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Destination Parent Folder
            </label>
            <select
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              disabled={processing}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            >
              <option value="">Workspace Root (Recommended for top-level 2025/2026 folders)</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer py-2">
              <input
                type="checkbox"
                checked={preserveHierarchy}
                onChange={(e) => setPreserveHierarchy(e.target.checked)}
                disabled={processing}
                className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
              />
              <span>Preserve uploaded folder and subfolder structure</span>
            </label>
          </div>
        </div>
      </div>

      {/* Dropzone & Action Buttons */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`bg-white border-2 border-dashed rounded-xl p-10 text-center transition-colors ${
          isDragging ? 'border-blue-900 bg-blue-50/40' : 'border-slate-300'
        }`}
      >
        <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-900 flex items-center justify-center mx-auto mb-4">
          <FolderTree className="w-6 h-6" />
        </div>
        <h3 className="text-base font-semibold text-slate-900">
          Drag and drop your IP Phone 2025 / 2026 folders here
        </h3>
        <p className="text-sm text-slate-500 max-w-lg mx-auto mt-1.5 mb-6">
          Supports Excel (.xlsx, .xls, .csv), Microsoft Word (.docx, .doc), PDF (.pdf), and text/log documents. Duplicate files are automatically skipped.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={processing}
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <FolderUp className="w-4 h-4" />
            Select Complete Folder
          </button>

          <button
            type="button"
            disabled={processing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <FilePlus className="w-4 h-4" />
            Select Individual Files
          </button>
        </div>

        {/* Hidden Inputs */}
        <input
          ref={folderInputRef}
          type="file"
          multiple
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          onChange={handleFolderSelect}
          className="hidden"
        />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.ods,.docx,.doc,.rtf,.pdf,.txt,.log,.json,.xml,.md,.eml"
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>

      {/* Batch Summary Banner */}
      {batchSummary && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Upload batch complete
              </p>
              <p className="text-xs text-slate-600 tabular-nums mt-0.5">
                {batchSummary.saved} saved · {batchSummary.duplicates} duplicate(s) skipped · {batchSummary.errors} failed
                {batchSummary.ocrCount > 0 ? ` · ${batchSummary.ocrCount} scanned PDF(s) flagged for OCR` : ''}
              </p>
            </div>
          </div>
          {batchSummary.ocrCount > 0 && (
            <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Scanned PDFs have no embedded text layer; original files are preserved and viewable.
            </div>
          )}
        </div>
      )}

      {/* Processing Queue Table */}
      {queueItems.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Upload & Extraction Progress ({queueItems.length} files)
            </h3>
            {processing && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-900">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Processing...
              </span>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {queueItems.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {item.status === 'done' && <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />}
                    {item.status === 'processing' && <Loader2 className="w-4 h-4 text-blue-900 animate-spin shrink-0" />}
                    {item.status === 'duplicate' && <SkipForward className="w-4 h-4 text-amber-600 shrink-0" />}
                    {item.status === 'error' && <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />}
                    <span className="font-medium text-slate-900 truncate">{item.relativePath}</span>
                    <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                      {formatBytes(item.sizeBytes)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 pl-6">{item.message}</p>
                </div>

                {item.status === 'done' && item.docId && (
                  <button
                    type="button"
                    onClick={() => {
                      const found = createdDocsRef.current.find((d) => d.id === item.docId);
                      if (found) onOpenDocument(found);
                    }}
                    className="text-xs font-medium text-blue-900 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                  >
                    Open Record
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
