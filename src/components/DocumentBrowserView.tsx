import React, { useMemo, useState } from 'react';
import {
  Folder,
  FolderPlus,
  FileSpreadsheet,
  FileText,
  File as FileIcon,
  Download,
  Pencil,
  Trash2,
  Eye,
  Filter,
  X,
  Upload,
  FolderInput,
} from 'lucide-react';
import type {
  FileCategory,
  FolderRecord,
  FolderYearTag,
  IpPhoneDocument,
  SearchFilters,
  YearTag,
} from '../types/documents';
import { extractUniqueFilterOptions, filterAndSearchDocuments, formatBytes } from '../lib/searchEngine';
import {
  createFolderRecord,
  deleteDocumentRecord,
  deleteFolderRecord,
  renameOrMoveDocument,
} from '../lib/firestoreService';
import { deleteLocalFileBlob, getLocalFileBlob } from '../lib/indexedDbStorage';

interface DocumentBrowserViewProps {
  title: string;
  subtitle: string;
  ownerId: string;
  documents: IpPhoneDocument[];
  folders: FolderRecord[];
  localAvailableIds: Set<string>;
  lockedYear?: '2025' | '2026';
  lockedFileType?: FileCategory;
  onOpenDocument: (doc: IpPhoneDocument) => void;
  onGoToUpload: () => void;
  onFolderCreated: (folder: FolderRecord) => void;
  onFolderDeleted: (folderId: string) => void;
  onDocumentUpdated: (docId: string, patch: Partial<IpPhoneDocument>) => void;
  onDocumentDeleted: (docId: string) => void;
}

export const DocumentBrowserView: React.FC<DocumentBrowserViewProps> = ({
  title,
  subtitle,
  ownerId,
  documents,
  folders,
  localAvailableIds,
  lockedYear,
  lockedFileType,
  onOpenDocument,
  onGoToUpload,
  onFolderCreated,
  onFolderDeleted,
  onDocumentUpdated,
  onDocumentDeleted,
}) => {
  const [filters, setFilters] = useState<SearchFilters>({
    query: '',
    year: lockedYear || 'All',
    fileType: lockedFileType || 'All',
    department: '',
    location: '',
    employee: '',
    ipPhoneModel: '',
    warrantyStatus: '',
    folderId: '',
  });
  const [showFilters, setShowFilters] = useState(false);

  // Create Folder Modal state
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderParentId, setNewFolderParentId] = useState('');
  const [folderBusy, setFolderBusy] = useState(false);

  // Rename / Move Document Modal state
  const [editingDoc, setEditingDoc] = useState<IpPhoneDocument | null>(null);
  const [editFileName, setEditFileName] = useState('');
  const [editFolderId, setEditFolderId] = useState('');
  const [editYear, setEditYear] = useState<YearTag>('Unknown');
  const [editBusy, setEditBusy] = useState(false);

  // Delete Document Confirmation Modal state
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<IpPhoneDocument | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState('');

  const effectiveFilters: SearchFilters = {
    ...filters,
    year: lockedYear || filters.year,
    fileType: lockedFileType || filters.fileType,
  };

  const options = useMemo(() => extractUniqueFilterOptions(documents), [documents]);
  const results = useMemo(
    () => filterAndSearchDocuments(documents, effectiveFilters),
    [documents, effectiveFilters]
  );

  const visibleFolders = useMemo(() => {
    if (!lockedYear) return folders;
    return folders.filter((f) => f.yearTag === lockedYear || f.path.includes(lockedYear));
  }, [folders, lockedYear]);

  const handleDownloadOriginal = async (docItem: IpPhoneDocument) => {
    const blobRecord = await getLocalFileBlob(ownerId, docItem.id);
    if (!blobRecord) {
      setActionNotice(
        `"${docItem.fileName}" binary file is not stored in this browser's IndexedDB cache. Restore from a ZIP backup or re-attach the file inside the Document Inspector.`
      );
      return;
    }
    const blob = new Blob([blobRecord.buffer], { type: blobRecord.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = docItem.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setFolderBusy(true);
    try {
      const parent = folders.find((f) => f.id === newFolderParentId);
      const fullPath = parent ? `${parent.path}/${trimmed}` : trimmed;
      const yearTag: FolderYearTag = /\b2026\b/.test(fullPath)
        ? '2026'
        : /\b2025\b/.test(fullPath)
        ? '2025'
        : lockedYear || 'Other';
      const created = await createFolderRecord(ownerId, trimmed, parent?.id || '', fullPath, yearTag);
      onFolderCreated(created);
      setNewFolderName('');
      setNewFolderParentId('');
      setNewFolderOpen(false);
    } finally {
      setFolderBusy(false);
    }
  };

  const handleDeleteEmptyFolder = async (folder: FolderRecord) => {
    const hasDocs = documents.some((d) => d.folderId === folder.id);
    const hasChildren = folders.some((f) => f.parentId === folder.id);
    if (hasDocs || hasChildren) {
      setActionNotice(
        `Cannot delete folder "${folder.name}" because it still contains documents or subfolders. Move or delete its contents first.`
      );
      return;
    }
    await deleteFolderRecord(folder.id);
    if (filters.folderId === folder.id) {
      setFilters((f) => ({ ...f, folderId: '' }));
    }
    onFolderDeleted(folder.id);
  };

  const openRenameMoveModal = (docItem: IpPhoneDocument) => {
    setEditingDoc(docItem);
    setEditFileName(docItem.fileName);
    setEditFolderId(docItem.folderId);
    setEditYear(docItem.year);
  };

  const handleSaveRenameMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc || !editFileName.trim()) return;
    setEditBusy(true);
    try {
      const targetFolder = folders.find((f) => f.id === editFolderId);
      const folderPath = targetFolder ? targetFolder.path : '';
      await renameOrMoveDocument(editingDoc.id, {
        fileName: editFileName.trim(),
        folderId: editFolderId,
        folderPath,
        year: editYear,
      });
      onDocumentUpdated(editingDoc.id, {
        fileName: editFileName.trim(),
        folderId: editFolderId,
        folderPath,
        year: editYear,
        updatedAtIso: new Date().toISOString(),
      });
      setEditingDoc(null);
    } finally {
      setEditBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteDoc) return;
    setDeleteBusy(true);
    try {
      await deleteDocumentRecord(confirmDeleteDoc.id);
      await deleteLocalFileBlob(ownerId, confirmDeleteDoc.id);
      onDocumentDeleted(confirmDeleteDoc.id);
      setConfirmDeleteDoc(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeFilterCount = [
    !lockedYear && filters.year !== 'All' ? filters.year : '',
    !lockedFileType && filters.fileType !== 'All' ? filters.fileType : '',
    filters.department,
    filters.location,
    filters.employee,
    filters.ipPhoneModel,
    filters.warrantyStatus,
    filters.folderId,
  ].filter(Boolean).length;

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {subtitle} · <span className="tabular-nums font-medium text-slate-700">{results.length}</span> matching records
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setNewFolderOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            New Folder
          </button>
          <button
            type="button"
            onClick={onGoToUpload}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Add Files / Folder
          </button>
        </div>
      </div>

      {actionNotice && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3">
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice('')} className="text-amber-700 hover:text-amber-950 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Multi-Filter Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={filters.query}
            onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
            placeholder="Filter this view by keyword, serial number, IP, MAC, extension, or employee..."
            className="flex-1 px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
          />
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showFilters || activeFilterCount > 0
                ? 'bg-blue-50 text-blue-900 border-blue-200'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
          </button>
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
            {!lockedYear && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Year</label>
                <select
                  value={filters.year}
                  onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value as SearchFilters['year'] }))}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="All">All Years</option>
                  <option value="2025">2025</option>
                  <option value="2026">2026</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </div>
            )}

            {!lockedFileType && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Format</label>
                <select
                  value={filters.fileType}
                  onChange={(e) => setFilters((f) => ({ ...f, fileType: e.target.value as SearchFilters['fileType'] }))}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="All">All Formats</option>
                  <option value="excel">Excel (.xlsx, .xls, .csv)</option>
                  <option value="word">Word (.docx, .doc)</option>
                  <option value="pdf">PDF (.pdf)</option>
                  <option value="other">Other Documents</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Folder</label>
              <select
                value={filters.folderId}
                onChange={(e) => setFilters((f) => ({ ...f, folderId: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">All Folders</option>
                {visibleFolders.map((fld) => (
                  <option key={fld.id} value={fld.id}>
                    {fld.path}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
              <select
                value={filters.department}
                onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">All Departments</option>
                {options.departments.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Location</label>
              <select
                value={filters.location}
                onChange={(e) => setFilters((f) => ({ ...f, location: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">All Locations</option>
                {options.locations.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Employee</label>
              <select
                value={filters.employee}
                onChange={(e) => setFilters((f) => ({ ...f, employee: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">All Employees</option>
                {options.employees.map((emp) => (
                  <option key={emp} value={emp}>{emp}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">IP Phone Model</label>
              <select
                value={filters.ipPhoneModel}
                onChange={(e) => setFilters((f) => ({ ...f, ipPhoneModel: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">All Models</option>
                {options.models.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Warranty Status</label>
              <select
                value={filters.warrantyStatus}
                onChange={(e) => setFilters((f) => ({ ...f, warrantyStatus: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">All Statuses</option>
                {options.warranties.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
            </div>

            {activeFilterCount > 0 && (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() =>
                    setFilters({
                      query: filters.query,
                      year: lockedYear || 'All',
                      fileType: lockedFileType || 'All',
                      department: '',
                      location: '',
                      employee: '',
                      ipPhoneModel: '',
                      warrantyStatus: '',
                      folderId: '',
                    })
                  }
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Folder Strip */}
      {visibleFolders.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-semibold text-slate-700">Folders</h3>
            {filters.folderId && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, folderId: '' }))}
                className="text-xs text-blue-900 hover:underline cursor-pointer"
              >
                Show All Folders
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {visibleFolders.map((fld) => {
              const selected = filters.folderId === fld.id;
              return (
                <div
                  key={fld.id}
                  className={`inline-flex items-center gap-1.5 border rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                    selected
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, folderId: selected ? '' : fld.id }))}
                    className="inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Folder className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[220px]">{fld.path}</span>
                  </button>
                  <button
                    type="button"
                    title="Delete empty folder"
                    onClick={() => handleDeleteEmptyFolder(fld)}
                    className={`ml-1 opacity-60 hover:opacity-100 cursor-pointer ${
                      selected ? 'text-white' : 'text-slate-500'
                    }`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Documents Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {results.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">No matching documents found</p>
            <p className="text-xs text-slate-500 mt-1">
              Try clearing active filters or upload new IP Phone records.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Document & Folder</th>
                  <th className="py-3 px-3">Year / Type</th>
                  <th className="py-3 px-3">Model / Serial</th>
                  <th className="py-3 px-3">Employee / Dept</th>
                  <th className="py-3 px-3">IP / MAC / Ext</th>
                  <th className="py-3 px-3 text-right">Modified</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {results.map(({ document: d }) => {
                  const hasBlob = localAvailableIds.has(d.id);
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 max-w-[280px]">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(d)}
                          className="text-left flex items-start gap-2.5 group cursor-pointer"
                        >
                          {d.fileType === 'excel' ? (
                            <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                          ) : d.fileType === 'word' ? (
                            <FileText className="w-4 h-4 text-blue-800 shrink-0 mt-0.5" />
                          ) : (
                            <FileIcon className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 group-hover:text-blue-900 truncate">
                              {d.fileName}
                            </p>
                            <p className="text-slate-500 truncate mt-0.5">
                              {d.folderPath || 'Root'} · {formatBytes(d.sizeBytes)}
                              {d.extractionStatus === 'ocr_required' ? ' · OCR required' : ''}
                            </p>
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-700">
                        <span className="font-medium tabular-nums">{d.year}</span>
                        <span className="mx-1 text-slate-300">/</span>
                        <span className="font-mono text-slate-500">{d.extension}</span>
                      </td>
                      <td className="py-3 px-3 max-w-[180px]">
                        <p className="text-slate-900 truncate">{d.ipPhoneModel || '—'}</p>
                        <p className="font-mono text-slate-500 truncate">{d.serialNumber || '—'}</p>
                      </td>
                      <td className="py-3 px-3 max-w-[170px]">
                        <p className="text-slate-900 truncate">{d.employeeName || '—'}</p>
                        <p className="text-slate-500 truncate">
                          {[d.department, d.location].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        <p>{d.ipAddress || '—'}</p>
                        <p className="text-slate-500">
                          {[d.macAddress, d.phoneExtension ? `Ext ${d.phoneExtension}` : '']
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {d.updatedAtIso ? d.updatedAtIso.slice(0, 10) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Open & Preview"
                            onClick={() => onOpenDocument(d)}
                            className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title={hasBlob ? 'Download Original' : 'Original file not cached in this browser'}
                            onClick={() => handleDownloadOriginal(d)}
                            className={`p-1.5 rounded cursor-pointer ${
                              hasBlob
                                ? 'text-slate-600 hover:text-blue-900 hover:bg-blue-50'
                                : 'text-slate-300 hover:text-slate-500'
                            }`}
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Rename or Move"
                            onClick={() => openRenameMoveModal(d)}
                            className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Delete Record"
                            onClick={() => setConfirmDeleteDoc(d)}
                            className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Folder Modal */}
      {newFolderOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateFolder}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Create Folder</h3>
              <button type="button" onClick={() => setNewFolderOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Folder Name</label>
              <input
                type="text"
                required
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="e.g. Repair Reports 2026"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Parent Folder (Optional)</label>
              <select
                value={newFolderParentId}
                onChange={(e) => setNewFolderParentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="">Workspace Root</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.path}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewFolderOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={folderBusy}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                {folderBusy ? 'Creating...' : 'Create Folder'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename / Move Modal */}
      {editingDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRenameMove}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderInput className="w-4 h-4 text-blue-900" />
                <h3 className="text-base font-semibold text-slate-900">Rename & Move Document</h3>
              </div>
              <button type="button" onClick={() => setEditingDoc(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Display Filename</label>
              <input
                type="text"
                required
                value={editFileName}
                onChange={(e) => setEditFileName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <p className="text-xs text-slate-400 mt-1">Original filename: {editingDoc.originalFileName}</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Folder</label>
              <select
                value={editFolderId}
                onChange={(e) => setEditFolderId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="">Workspace Root</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.path}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Record Year</label>
              <select
                value={editYear}
                onChange={(e) => setEditYear(e.target.value as YearTag)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="2025">2025</option>
                <option value="2026">2026</option>
                <option value="Unknown">Unknown</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                {editBusy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDeleteDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Delete document permanently?</h3>
            <p className="text-sm text-slate-600">
              This will remove <span className="font-medium text-slate-900">{confirmDeleteDoc.fileName}</span> from your Cloud Firestore index and local browser cache. Your original file on your computer disk is untouched.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
              >
                {deleteBusy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
