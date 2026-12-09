import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  File as FileIcon,
  RotateCcw,
} from 'lucide-react';
import type { IpPhoneDocument, SearchFilters } from '../types/documents';
import {
  extractUniqueFilterOptions,
  filterAndSearchDocuments,
  formatBytes,
} from '../lib/searchEngine';
import { getLocalFileBlob } from '../lib/indexedDbStorage';

interface SearchViewProps {
  ownerId: string;
  documents: IpPhoneDocument[];
  initialQuery: string;
  localAvailableIds: Set<string>;
  onOpenDocument: (doc: IpPhoneDocument) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  ownerId,
  documents,
  initialQuery,
  localAvailableIds,
  onOpenDocument,
}) => {
  const [filters, setFilters] = useState<SearchFilters>({
    query: initialQuery,
    year: 'All',
    fileType: 'All',
    department: '',
    location: '',
    employee: '',
    ipPhoneModel: '',
    warrantyStatus: '',
    folderId: '',
  });
  const [notice, setNotice] = useState('');

  const options = useMemo(() => extractUniqueFilterOptions(documents), [documents]);
  const results = useMemo(() => filterAndSearchDocuments(documents, filters), [documents, filters]);

  const handleDownload = async (docItem: IpPhoneDocument) => {
    const blobRecord = await getLocalFileBlob(ownerId, docItem.id);
    if (!blobRecord) {
      setNotice(
        `"${docItem.fileName}" original binary is not in this browser's IndexedDB cache. Open the record to re-attach or restore from a ZIP backup.`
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

  const resetAll = () => {
    setFilters({
      query: '',
      year: 'All',
      fileType: 'All',
      department: '',
      location: '',
      employee: '',
      ipPhoneModel: '',
      warrantyStatus: '',
      folderId: '',
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Global IP Phone Search</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Search across employee names, IP Phone models, serial numbers, IP addresses, MAC addresses, extensions, departments, locations, issues, filenames, and full document contents.
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            autoFocus
            value={filters.query}
            onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
            placeholder="Type any serial number, IP (e.g. 10.20.1.55), MAC, extension, employee, or keyword..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
          />
        </div>

        {/* Simultaneous Multi-Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 pt-2">
          <select
            aria-label="Filter by Year"
            value={filters.year}
            onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value as SearchFilters['year'] }))}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="All">All Years</option>
            <option value="2025">2025</option>
            <option value="2026">2026</option>
            <option value="Unknown">Unknown</option>
          </select>

          <select
            aria-label="Filter by Format"
            value={filters.fileType}
            onChange={(e) =>
              setFilters((f) => ({ ...f, fileType: e.target.value as SearchFilters['fileType'] }))
            }
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="All">All Formats</option>
            <option value="excel">Excel</option>
            <option value="word">Word</option>
            <option value="pdf">PDF</option>
            <option value="other">Other</option>
          </select>

          <select
            aria-label="Filter by Department"
            value={filters.department}
            onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="">All Departments</option>
            {options.departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Location"
            value={filters.location}
            onChange={(e) => setFilters((f) => ({ ...f, location: e.target.value }))}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="">All Locations</option>
            {options.locations.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Employee"
            value={filters.employee}
            onChange={(e) => setFilters((f) => ({ ...f, employee: e.target.value }))}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="">All Employees</option>
            {options.employees.map((emp) => (
              <option key={emp} value={emp}>{emp}</option>
            ))}
          </select>

          <select
            aria-label="Filter by IP Phone Model"
            value={filters.ipPhoneModel}
            onChange={(e) => setFilters((f) => ({ ...f, ipPhoneModel: e.target.value }))}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="">All Models</option>
            {options.models.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Warranty Status"
            value={filters.warrantyStatus}
            onChange={(e) => setFilters((f) => ({ ...f, warrantyStatus: e.target.value }))}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="">All Warranty</option>
            {options.warranties.map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <span className="tabular-nums">
            Showing {results.length} of {documents.length} indexed documents
          </span>
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex items-center gap-1.5 text-blue-900 font-medium hover:underline cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear Search & Filters
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-xs">
          {notice}
        </div>
      )}

      {/* Results List */}
      <div className="space-y-3">
        {results.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-sm font-medium text-slate-900">No documents matched your search criteria</p>
            <p className="text-xs text-slate-500 mt-1">
              Try searching with a shorter serial fragment, IP segment, or reset active dropdown filters.
            </p>
          </div>
        ) : (
          results.map(({ document: d, matchedFields, snippet }) => {
            const hasBlob = localAvailableIds.has(d.id);
            return (
              <div
                key={d.id}
                className="bg-white border border-slate-200 hover:border-blue-900/40 rounded-xl p-5 transition-colors"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      {d.fileType === 'excel' ? (
                        <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                      ) : d.fileType === 'word' ? (
                        <FileText className="w-4 h-4 text-blue-800 shrink-0" />
                      ) : (
                        <FileIcon className="w-4 h-4 text-red-700 shrink-0" />
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenDocument(d)}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-900 truncate text-left cursor-pointer"
                      >
                        {d.fileName}
                      </button>
                    </div>

                    <p className="text-xs text-slate-500 mt-1">
                      {d.folderPath || 'Root'} · {d.year} · {d.extension} · {formatBytes(d.sizeBytes)}
                      {matchedFields.length > 0 ? ` · Matched in: ${matchedFields.join(', ')}` : ''}
                    </p>

                    {/* Structured Extracted Line */}
                    <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700 font-mono">
                      {d.ipPhoneModel && <span>Model: {d.ipPhoneModel}</span>}
                      {d.serialNumber && <span>S/N: {d.serialNumber}</span>}
                      {d.ipAddress && <span>IP: {d.ipAddress}</span>}
                      {d.macAddress && <span>MAC: {d.macAddress}</span>}
                      {d.phoneExtension && <span>Ext: {d.phoneExtension}</span>}
                      {d.employeeName && <span className="font-sans">User: {d.employeeName}</span>}
                      {d.department && <span className="font-sans">Dept: {d.department}</span>}
                    </div>

                    {snippet && (
                      <p className="mt-2.5 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 leading-relaxed">
                        {snippet}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenDocument(d)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(d)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        hasBlob
                          ? 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                          : 'text-slate-400 bg-slate-50 border-slate-200'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
