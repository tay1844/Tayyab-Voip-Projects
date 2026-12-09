import React, { useEffect, useState } from 'react';
import {
  X,
  Download,
  Save,
  Trash2,
  MessageSquarePlus,
  AlertTriangle,
  FileUp,
  Check,
} from 'lucide-react';
import type { DocumentComment, IpPhoneDocument, YearTag } from '../types/documents';
import {
  parseDocxToSafeHtml,
  parseExcelForPreview,
  type ExcelPreviewSheet,
} from '../lib/documentExtractor';
import {
  addDocumentComment,
  deleteDocumentComment,
  deleteDocumentRecord,
  fetchDocumentComments,
  markDocumentOpened,
  updateDocumentMetadata,
} from '../lib/firestoreService';
import {
  deleteLocalFileBlob,
  getLocalFileBlob,
  saveLocalFileBlob,
} from '../lib/indexedDbStorage';
import { formatBytes } from '../lib/searchEngine';

interface DocumentDetailModalProps {
  ownerId: string;
  document: IpPhoneDocument;
  onClose: () => void;
  onDocumentUpdated: (docId: string, patch: Partial<IpPhoneDocument>) => void;
  onDocumentDeleted: (docId: string) => void;
  onBlobAttached: (docId: string) => void;
}

export const DocumentDetailModal: React.FC<DocumentDetailModalProps> = ({
  ownerId,
  document: docItem,
  onClose,
  onDocumentUpdated,
  onDocumentDeleted,
  onBlobAttached,
}) => {
  const [rightTab, setRightTab] = useState<'metadata' | 'notes' | 'text'>('metadata');
  const [hasBlob, setHasBlob] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [excelSheets, setExcelSheets] = useState<ExcelPreviewSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [docxHtml, setDocxHtml] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const [plainPreview, setPlainPreview] = useState('');

  // Editable metadata state
  const [form, setForm] = useState({
    ipPhoneModel: docItem.ipPhoneModel,
    serialNumber: docItem.serialNumber,
    ipAddress: docItem.ipAddress,
    macAddress: docItem.macAddress,
    employeeName: docItem.employeeName,
    department: docItem.department,
    location: docItem.location,
    phoneExtension: docItem.phoneExtension,
    warrantyStatus: docItem.warrantyStatus,
    purchaseDate: docItem.purchaseDate,
    issueDescription: docItem.issueDescription,
    complaintDetails: docItem.complaintDetails,
    technicalReport: docItem.technicalReport,
    replacementDetails: docItem.replacementDetails,
    repairHistory: docItem.repairHistory,
    notes: docItem.notes,
    year: docItem.year,
  });

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [comments, setComments] = useState<DocumentComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let createdPdfUrl = '';
    let cancelled = false;

    const loadPreviewAndTrack = async () => {
      setPreviewLoading(true);
      try {
        // Track recently opened timestamp in Firestore
        const openedIso = await markDocumentOpened(docItem.id);
        if (!cancelled) {
          onDocumentUpdated(docItem.id, { lastOpenedAt: openedIso });
        }
      } catch {
        // Non-blocking if tracking fails
      }

      try {
        const loadedComments = await fetchDocumentComments(ownerId, docItem.id);
        if (!cancelled) setComments(loadedComments);
      } catch {
        // Ignore comment load errors silently
      }

      const blobRec = await getLocalFileBlob(ownerId, docItem.id);
      if (cancelled) return;

      if (!blobRec) {
        setHasBlob(false);
        setPreviewLoading(false);
        return;
      }

      setHasBlob(true);
      try {
        if (docItem.fileType === 'excel') {
          const sheets = await parseExcelForPreview(blobRec.buffer);
          if (!cancelled) {
            setExcelSheets(sheets);
            setActiveSheetIdx(0);
          }
        } else if (docItem.extension === '.docx') {
          const safeHtml = await parseDocxToSafeHtml(blobRec.buffer);
          if (!cancelled) setDocxHtml(safeHtml);
        } else if (docItem.fileType === 'pdf') {
          const pdfBlob = new Blob([blobRec.buffer], { type: 'application/pdf' });
          createdPdfUrl = URL.createObjectURL(pdfBlob);
          if (!cancelled) setPdfUrl(createdPdfUrl);
        } else if (
          ['.txt', '.log', '.csv', '.json', '.xml', '.md', '.eml', '.rtf'].includes(docItem.extension)
        ) {
          const decoded = new TextDecoder('utf-8', { fatal: false }).decode(blobRec.buffer);
          if (!cancelled) setPlainPreview(decoded);
        }
      } catch {
        // Fallback to extractedText view if preview rendering fails
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };

    void loadPreviewAndTrack();

    return () => {
      cancelled = true;
      if (createdPdfUrl) URL.revokeObjectURL(createdPdfUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docItem.id, ownerId]);

  const handleDownload = async () => {
    const blobRec = await getLocalFileBlob(ownerId, docItem.id);
    if (!blobRec) return;
    const blob = new Blob([blobRec.buffer], { type: blobRec.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docItem.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleAttachLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    await saveLocalFileBlob(ownerId, docItem.id, docItem.fileName, file.type || docItem.mimeType, buffer);
    onBlobAttached(docItem.id);
    setHasBlob(true);
    // Refresh preview
    if (docItem.fileType === 'excel') {
      setExcelSheets(await parseExcelForPreview(buffer));
    } else if (docItem.extension === '.docx') {
      setDocxHtml(await parseDocxToSafeHtml(buffer));
    } else if (docItem.fileType === 'pdf') {
      setPdfUrl(URL.createObjectURL(new Blob([buffer], { type: 'application/pdf' })));
    }
    e.target.value = '';
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateDocumentMetadata(docItem.id, form);
      onDocumentUpdated(docItem.id, {
        ...form,
        updatedAtIso: new Date().toISOString(),
      });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    setCommentBusy(true);
    try {
      const added = await addDocumentComment(ownerId, docItem.id, newComment.trim());
      setComments((prev) => [added, ...prev]);
      setNewComment('');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    await deleteDocumentComment(docItem.id, commentId);
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  };

  const handleDeleteDoc = async () => {
    await deleteDocumentRecord(docItem.id);
    await deleteLocalFileBlob(ownerId, docItem.id);
    onDocumentDeleted(docItem.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden">
        {/* Top Modal Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">{docItem.fileName}</h2>
            <p className="text-xs text-slate-500 truncate tabular-nums">
              {docItem.folderPath || 'Root'} · {docItem.year} · {docItem.extension} · {formatBytes(docItem.sizeBytes)} · Uploaded{' '}
              {docItem.createdAtIso?.slice(0, 10) || '—'} · Modified {docItem.updatedAtIso?.slice(0, 10) || '—'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hasBlob && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Original
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 cursor-pointer"
              aria-label="Close document viewer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Confirm Delete Inline Bar */}
        {confirmDelete && (
          <div className="px-5 py-3 bg-red-50 border-b border-red-200 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-red-900">
              Confirm permanent deletion of this document record and its cached local copy?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteDoc}
                className="px-3 py-1 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded cursor-pointer"
              >
                Yes, Delete Permanently
              </button>
            </div>
          </div>
        )}

        {/* Split Body */}
        <div className="flex-1 min-h-0 grid lg:grid-cols-12">
          {/* Left Preview Pane */}
          <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col min-h-[280px] bg-slate-50/60 overflow-hidden">
            {docItem.extractionNote && (
              <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
                <span>{docItem.extractionNote}</span>
              </div>
            )}

            {previewLoading ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                Loading document preview...
              </div>
            ) : !hasBlob ? (
              <div className="flex-1 p-6 overflow-y-auto flex flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-slate-900">
                  Original file binary is not cached in this browser
                </p>
                <p className="text-xs text-slate-500 max-w-md mt-1.5 mb-4 leading-relaxed">
                  Your searchable metadata and extracted text are synced via Cloud Firestore. Original files are stored locally in IndexedDB on the browser where you uploaded them (or restored via Backup & Restore).
                </p>
                <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer">
                  <FileUp className="w-4 h-4" />
                  Re-attach Original File to Cache
                  <input type="file" onChange={handleAttachLocalFile} className="hidden" />
                </label>
              </div>
            ) : docItem.fileType === 'excel' && excelSheets.length > 0 ? (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="px-3 py-2 border-b border-slate-200 bg-white flex items-center gap-1.5 overflow-x-auto">
                  {excelSheets.map((s, idx) => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => setActiveSheetIdx(idx)}
                      className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                        idx === activeSheetIdx
                          ? 'bg-blue-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
                <div className="flex-1 overflow-auto bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <tbody>
                      {(excelSheets[activeSheetIdx]?.rows || []).map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={rIdx === 0 ? 'bg-slate-100 font-semibold text-slate-800' : 'border-t border-slate-100'}
                        >
                          <td className="px-2 py-1.5 text-slate-400 font-mono border-r border-slate-100 w-10 text-right tabular-nums">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-1.5 border-r border-slate-100 whitespace-nowrap max-w-[260px] truncate">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : docItem.extension === '.docx' && docxHtml ? (
              <div className="flex-1 overflow-y-auto p-6 bg-white">
                <div
                  className="prose prose-sm max-w-none text-slate-800"
                  // Sanitized via DOMPurify in parseDocxToSafeHtml
                  dangerouslySetInnerHTML={{ __html: docxHtml }}
                />
              </div>
            ) : docItem.fileType === 'pdf' && pdfUrl ? (
              <iframe
                src={pdfUrl}
                title={docItem.fileName}
                className="w-full flex-1 border-0 bg-slate-200"
              />
            ) : (
              <div className="flex-1 overflow-y-auto p-5 bg-white">
                <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap break-words">
                  {plainPreview || docItem.extractedText || 'Binary file preserved. Click "Download Original" above to open in your desktop application.'}
                </pre>
              </div>
            )}
          </div>

          {/* Right Inspector & Metadata Editor Pane */}
          <div className="lg:col-span-5 flex flex-col min-h-0 bg-white">
            <div className="px-4 py-2.5 border-b border-slate-200 flex items-center gap-1 bg-slate-50">
              <button
                type="button"
                onClick={() => setRightTab('metadata')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  rightTab === 'metadata'
                    ? 'bg-white text-blue-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Extracted Metadata
              </button>
              <button
                type="button"
                onClick={() => setRightTab('notes')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  rightTab === 'notes'
                    ? 'bg-white text-blue-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Notes & Comments ({comments.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('text')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  rightTab === 'text'
                    ? 'bg-white text-blue-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Extracted Text
              </button>
            </div>

            {rightTab === 'metadata' && (
              <form onSubmit={handleSaveMetadata} className="flex-1 overflow-y-auto p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Year</label>
                    <select
                      value={form.year}
                      onChange={(e) => setForm((f) => ({ ...f, year: e.target.value as YearTag }))}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    >
                      <option value="2025">2025</option>
                      <option value="2026">2026</option>
                      <option value="Unknown">Unknown</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">IP Phone Model</label>
                    <input
                      type="text"
                      value={form.ipPhoneModel}
                      onChange={(e) => setForm((f) => ({ ...f, ipPhoneModel: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Serial Number</label>
                    <input
                      type="text"
                      value={form.serialNumber}
                      onChange={(e) => setForm((f) => ({ ...f, serialNumber: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">IP Address</label>
                    <input
                      type="text"
                      value={form.ipAddress}
                      onChange={(e) => setForm((f) => ({ ...f, ipAddress: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">MAC Address</label>
                    <input
                      type="text"
                      value={form.macAddress}
                      onChange={(e) => setForm((f) => ({ ...f, macAddress: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Phone Extension</label>
                    <input
                      type="text"
                      value={form.phoneExtension}
                      onChange={(e) => setForm((f) => ({ ...f, phoneExtension: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Employee Name</label>
                    <input
                      type="text"
                      value={form.employeeName}
                      onChange={(e) => setForm((f) => ({ ...f, employeeName: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                    <input
                      type="text"
                      value={form.department}
                      onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Location</label>
                    <input
                      type="text"
                      value={form.location}
                      onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Warranty Status</label>
                    <input
                      type="text"
                      value={form.warrantyStatus}
                      onChange={(e) => setForm((f) => ({ ...f, warrantyStatus: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Purchase Date</label>
                    <input
                      type="text"
                      value={form.purchaseDate}
                      onChange={(e) => setForm((f) => ({ ...f, purchaseDate: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Issue Description</label>
                  <textarea
                    rows={2}
                    value={form.issueDescription}
                    onChange={(e) => setForm((f) => ({ ...f, issueDescription: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Complaint Details</label>
                  <textarea
                    rows={2}
                    value={form.complaintDetails}
                    onChange={(e) => setForm((f) => ({ ...f, complaintDetails: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Technical Report</label>
                  <textarea
                    rows={2}
                    value={form.technicalReport}
                    onChange={(e) => setForm((f) => ({ ...f, technicalReport: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Replacement Details</label>
                  <textarea
                    rows={2}
                    value={form.replacementDetails}
                    onChange={(e) => setForm((f) => ({ ...f, replacementDetails: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Repair History</label>
                  <textarea
                    rows={2}
                    value={form.repairHistory}
                    onChange={(e) => setForm((f) => ({ ...f, repairHistory: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="pt-2 sticky bottom-0 bg-white border-t border-slate-100 flex items-center justify-between gap-2">
                  {savedToast ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="w-4 h-4" />
                      Metadata saved to Cloud Firestore
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Edit any field above</span>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Metadata'}
                  </button>
                </div>
              </form>
            )}

            {rightTab === 'notes' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                <form onSubmit={handleSaveMetadata} className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Document Summary Notes
                  </label>
                  <textarea
                    rows={4}
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="Add permanent office notes about this IP Phone record..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Notes'}
                    </button>
                  </div>
                </form>

                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700">Activity Comments</h4>
                  <form onSubmit={handleAddComment} className="flex gap-2">
                    <input
                      type="text"
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder="Add a timestamped comment..."
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={commentBusy || !newComment.trim()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0F1E3D] hover:bg-blue-900 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      Post
                    </button>
                  </form>

                  {comments.length === 0 ? (
                    <p className="text-xs text-slate-400">No comments yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {comments.map((c) => (
                        <div
                          key={c.id}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        >
                          <div className="flex items-center justify-between text-slate-400 mb-1">
                            <span className="font-mono tabular-nums">
                              {c.createdAtIso ? c.createdAtIso.slice(0, 16).replace('T', ' ') : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteComment(c.id)}
                              className="text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                          <p className="text-slate-800">{c.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {rightTab === 'text' && (
              <div className="flex-1 overflow-y-auto p-4">
                <p className="text-xs text-slate-500 mb-2">
                  Indexed searchable text ({docItem.extractedText.length.toLocaleString()} characters):
                </p>
                <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap break-words bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {docItem.extractedText || 'No embedded text extracted from this document.'}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
