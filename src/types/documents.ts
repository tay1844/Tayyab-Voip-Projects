export type FileCategory = 'excel' | 'word' | 'pdf' | 'other';
export type YearTag = '2025' | '2026' | 'Unknown';
export type FolderYearTag = '2025' | '2026' | 'Other';
export type ExtractionStatus = 'extracted' | 'ocr_required' | 'partial' | 'unsupported' | 'error';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  defaultYearFilter: 'All' | '2025' | '2026';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FolderRecord {
  id: string;
  ownerId: string;
  name: string;
  parentId: string;
  path: string;
  yearTag: FolderYearTag;
  createdAtIso?: string;
  updatedAtIso?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExtractedIpPhoneFields {
  ipPhoneModel: string;
  serialNumber: string;
  ipAddress: string;
  macAddress: string;
  employeeName: string;
  department: string;
  location: string;
  phoneExtension: string;
  issueDescription: string;
  complaintDetails: string;
  technicalReport: string;
  warrantyStatus: string;
  purchaseDate: string;
  replacementDetails: string;
  repairHistory: string;
}

export interface IpPhoneDocument extends ExtractedIpPhoneFields {
  id: string;
  ownerId: string;
  fileName: string;
  originalFileName: string;
  fileType: FileCategory;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  folderId: string;
  folderPath: string;
  year: YearTag;
  contentHash: string;
  extractionStatus: ExtractionStatus;
  extractionNote: string;
  extractedText: string;
  notes: string;
  lastOpenedAt: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentComment {
  id: string;
  ownerId: string;
  docId: string;
  text: string;
  createdAtIso?: string;
  createdAt?: unknown;
}

export interface SearchFilters {
  query: string;
  year: 'All' | '2025' | '2026' | 'Unknown';
  fileType: 'All' | FileCategory;
  department: string;
  location: string;
  employee: string;
  ipPhoneModel: string;
  warrantyStatus: string;
  folderId: string;
}

export interface UploadItemStatus {
  id: string;
  fileName: string;
  relativePath: string;
  sizeBytes: number;
  status: 'queued' | 'processing' | 'done' | 'duplicate' | 'error';
  message: string;
  docId?: string;
}

export interface LocalStorageSummary {
  blobCount: number;
  totalBytes: number;
  availableIds: Set<string>;
}

export const FIELD_LIMITS = {
  id: 128,
  fileName: 255,
  originalFileName: 255,
  extension: 20,
  mimeType: 120,
  folderPath: 500,
  contentHash: 128,
  extractionNote: 500,
  extractedText: 40000,
  ipPhoneModel: 200,
  serialNumber: 200,
  ipAddress: 100,
  macAddress: 100,
  employeeName: 200,
  department: 200,
  location: 200,
  phoneExtension: 60,
  issueDescription: 2000,
  complaintDetails: 2000,
  technicalReport: 2000,
  warrantyStatus: 120,
  purchaseDate: 80,
  replacementDetails: 1000,
  repairHistory: 2000,
  notes: 4000,
  lastOpenedAt: 60,
  folderName: 120,
  commentText: 1000,
} as const;

export function clampStr(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  const trimmed = String(value).trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, FIELD_LIMITS.id);
  return cleaned || `id_${Date.now()}`;
}
