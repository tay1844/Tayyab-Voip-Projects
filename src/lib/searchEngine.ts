import type { IpPhoneDocument, SearchFilters } from '../types/documents';

export interface SearchMatchResult {
  document: IpPhoneDocument;
  score: number;
  matchedFields: string[];
  snippet: string;
}

function buildSnippet(text: string, terms: string[]): string {
  if (!text) return '';
  const lower = text.toLowerCase();
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1) {
      const start = Math.max(0, idx - 65);
      const end = Math.min(text.length, idx + term.length + 115);
      const prefix = start > 0 ? '...' : '';
      const suffix = end < text.length ? '...' : '';
      return `${prefix}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;
    }
  }
  return text.slice(0, 160).replace(/\s+/g, ' ').trim() + (text.length > 160 ? '...' : '');
}

export function filterAndSearchDocuments(
  documents: IpPhoneDocument[],
  filters: SearchFilters
): SearchMatchResult[] {
  const rawQuery = filters.query.trim().toLowerCase();
  const terms = rawQuery ? rawQuery.split(/\s+/).filter(Boolean) : [];

  const results: SearchMatchResult[] = [];

  for (const doc of documents) {
    if (filters.year !== 'All' && doc.year !== filters.year) continue;
    if (filters.fileType !== 'All' && doc.fileType !== filters.fileType) continue;
    if (filters.department && doc.department.toLowerCase() !== filters.department.toLowerCase()) continue;
    if (filters.location && doc.location.toLowerCase() !== filters.location.toLowerCase()) continue;
    if (filters.employee && doc.employeeName.toLowerCase() !== filters.employee.toLowerCase()) continue;
    if (filters.ipPhoneModel && doc.ipPhoneModel.toLowerCase() !== filters.ipPhoneModel.toLowerCase()) continue;
    if (filters.warrantyStatus && doc.warrantyStatus.toLowerCase() !== filters.warrantyStatus.toLowerCase()) continue;
    if (filters.folderId && doc.folderId !== filters.folderId) continue;

    if (terms.length === 0) {
      results.push({
        document: doc,
        score: 1,
        matchedFields: [],
        snippet: doc.issueDescription || doc.technicalReport || buildSnippet(doc.extractedText, []),
      });
      continue;
    }

    const fieldIndex: Array<[string, string, number]> = [
      ['Serial Number', doc.serialNumber, 12],
      ['IP Address', doc.ipAddress, 12],
      ['MAC Address', doc.macAddress, 12],
      ['Extension', doc.phoneExtension, 10],
      ['Employee', doc.employeeName, 10],
      ['Model', doc.ipPhoneModel, 9],
      ['File Name', doc.fileName, 8],
      ['Folder', doc.folderPath, 6],
      ['Department', doc.department, 6],
      ['Location', doc.location, 6],
      ['Warranty', doc.warrantyStatus, 5],
      ['Year', doc.year, 5],
      ['Issue', doc.issueDescription, 5],
      ['Complaint', doc.complaintDetails, 5],
      ['Technical Report', doc.technicalReport, 5],
      ['Replacement', doc.replacementDetails, 4],
      ['Repair History', doc.repairHistory, 4],
      ['Notes', doc.notes, 4],
      ['Document Text', doc.extractedText, 2],
    ];

    let totalScore = 0;
    const matchedFieldsSet = new Set<string>();
    let allTermsMatched = true;

    for (const term of terms) {
      let termMatched = false;
      for (const [label, value, weight] of fieldIndex) {
        if (!value) continue;
        if (value.toLowerCase().includes(term)) {
          termMatched = true;
          totalScore += weight;
          matchedFieldsSet.add(label);
        }
      }
      if (!termMatched) {
        allTermsMatched = false;
        break;
      }
    }

    if (allTermsMatched) {
      results.push({
        document: doc,
        score: totalScore,
        matchedFields: Array.from(matchedFieldsSet),
        snippet: buildSnippet(doc.extractedText, terms) || doc.issueDescription || doc.technicalReport,
      });
    }
  }

  if (terms.length > 0) {
    results.sort((a, b) => b.score - a.score);
  }

  return results;
}

export function extractUniqueFilterOptions(documents: IpPhoneDocument[]) {
  const setSorted = (getter: (d: IpPhoneDocument) => string) =>
    Array.from(new Set(documents.map(getter).map((v) => v.trim()).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b)
    );

  return {
    departments: setSorted((d) => d.department),
    locations: setSorted((d) => d.location),
    employees: setSorted((d) => d.employeeName),
    models: setSorted((d) => d.ipPhoneModel),
    warranties: setSorted((d) => d.warrantyStatus),
  };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}
