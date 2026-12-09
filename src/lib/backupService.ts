import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import type { FolderRecord, IpPhoneDocument } from '../types/documents';
import { getAllOwnerBlobs, saveLocalFileBlob } from './indexedDbStorage';
import { createDocumentRecord, createFolderRecord } from './firestoreService';

export interface BackupManifest {
  version: string;
  exportedAt: string;
  documentCount: number;
  folderCount: number;
  folders: Array<Omit<FolderRecord, 'createdAt' | 'updatedAt'>>;
  documents: Array<Omit<IpPhoneDocument, 'createdAt' | 'updatedAt'>>;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportMetadataToSpreadsheet(
  documents: IpPhoneDocument[],
  format: 'xlsx' | 'csv'
): void {
  const rows = documents.map((d) => ({
    'File Name': d.fileName,
    'Original File Name': d.originalFileName,
    'Folder Path': d.folderPath || 'Root',
    Year: d.year,
    Format: d.extension,
    Category: d.fileType.toUpperCase(),
    'IP Phone Model': d.ipPhoneModel,
    'Serial Number': d.serialNumber,
    'IP Address': d.ipAddress,
    'MAC Address': d.macAddress,
    'Employee Name': d.employeeName,
    Department: d.department,
    Location: d.location,
    Extension: d.phoneExtension,
    'Warranty Status': d.warrantyStatus,
    'Purchase Date': d.purchaseDate,
    'Issue Description': d.issueDescription,
    'Complaint Details': d.complaintDetails,
    'Technical Report': d.technicalReport,
    'Replacement Details': d.replacementDetails,
    'Repair History': d.repairHistory,
    Notes: d.notes,
    'Extraction Status': d.extractionStatus,
    'Size (Bytes)': d.sizeBytes,
    'Uploaded At': d.createdAtIso || '',
    'Modified At': d.updatedAtIso || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'IP Phone Records');

  const dateTag = new Date().toISOString().slice(0, 10);
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(worksheet);
    triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `voipvault-records-${dateTag}.csv`);
  } else {
    const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    triggerDownload(
      new Blob([out], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      `voipvault-records-${dateTag}.xlsx`
    );
  }
}

export async function exportAllOriginalFilesZip(ownerId: string, documents: IpPhoneDocument[]): Promise<number> {
  const blobs = await getAllOwnerBlobs(ownerId);
  const blobByDocId = new Map(blobs.map((b) => [b.docId, b]));
  const zip = new JSZip();
  let added = 0;

  for (const d of documents) {
    const stored = blobByDocId.get(d.id);
    if (!stored) continue;
    const folderPrefix = d.folderPath ? `${d.folderPath.replace(/^\/+|\/+$/g, '')}/` : '';
    zip.file(`${folderPrefix}${d.fileName}`, stored.buffer);
    added++;
  }

  const content = await zip.generateAsync({ type: 'blob' });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerDownload(content, `voipvault-original-files-${dateTag}.zip`);
  return added;
}

export async function exportFullBackupZip(
  ownerId: string,
  folders: FolderRecord[],
  documents: IpPhoneDocument[]
): Promise<{ includedBlobs: number }> {
  const blobs = await getAllOwnerBlobs(ownerId);
  const blobByDocId = new Map(blobs.map((b) => [b.docId, b]));

  const manifest: BackupManifest = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    documentCount: documents.length,
    folderCount: folders.length,
    folders: folders.map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest),
    documents: documents.map(({ createdAt: _c, updatedAt: _u, ...rest }) => rest),
  };

  const zip = new JSZip();
  zip.file('voipvault-backup-manifest.json', JSON.stringify(manifest, null, 2));

  let includedBlobs = 0;
  const filesFolder = zip.folder('files');
  if (filesFolder) {
    for (const d of documents) {
      const stored = blobByDocId.get(d.id);
      if (stored) {
        filesFolder.file(`${d.id}__${d.originalFileName}`, stored.buffer);
        includedBlobs++;
      }
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerDownload(zipBlob, `voipvault-full-backup-${dateTag}.zip`);
  return { includedBlobs };
}

export async function restoreFromBackupFile(
  file: File,
  ownerId: string,
  existingDocs: IpPhoneDocument[],
  existingFolders: FolderRecord[],
  onProgress?: (msg: string) => void
): Promise<{ foldersRestored: number; docsRestored: number; docsSkipped: number; blobsRestored: number }> {
  let manifest: BackupManifest | null = null;
  let zipInstance: JSZip | null = null;

  if (file.name.toLowerCase().endsWith('.json')) {
    const text = await file.text();
    manifest = JSON.parse(text) as BackupManifest;
  } else {
    zipInstance = await JSZip.loadAsync(await file.arrayBuffer());
    const manifestEntry = zipInstance.file('voipvault-backup-manifest.json');
    if (!manifestEntry) {
      throw new Error('Invalid backup archive: missing voipvault-backup-manifest.json.');
    }
    manifest = JSON.parse(await manifestEntry.async('text')) as BackupManifest;
  }

  if (!manifest || !Array.isArray(manifest.documents) || !Array.isArray(manifest.folders)) {
    throw new Error('Backup manifest is malformed or missing folders/documents arrays.');
  }

  const existingFolderPaths = new Map(existingFolders.map((f) => [f.path.toLowerCase(), f]));
  const folderIdRemap = new Map<string, string>();
  let foldersRestored = 0;

  // Sort folders by path depth so parents are created before children
  const sortedFolders = [...manifest.folders].sort(
    (a, b) => a.path.split('/').length - b.path.split('/').length
  );

  for (const fld of sortedFolders) {
    const existing = existingFolderPaths.get(fld.path.toLowerCase());
    if (existing) {
      folderIdRemap.set(fld.id, existing.id);
      continue;
    }
    onProgress?.(`Restoring folder ${fld.path}...`);
    const mappedParentId = fld.parentId ? folderIdRemap.get(fld.parentId) || '' : '';
    const created = await createFolderRecord(ownerId, fld.name, mappedParentId, fld.path, fld.yearTag);
    folderIdRemap.set(fld.id, created.id);
    existingFolderPaths.set(created.path.toLowerCase(), created);
    foldersRestored++;
  }

  const existingHashes = new Set(existingDocs.map((d) => `${d.contentHash}::${d.originalFileName}`));
  let docsRestored = 0;
  let docsSkipped = 0;
  let blobsRestored = 0;

  for (const docItem of manifest.documents) {
    const dedupKey = `${docItem.contentHash}::${docItem.originalFileName}`;
    if (existingHashes.has(dedupKey)) {
      docsSkipped++;
      continue;
    }

    onProgress?.(`Restoring record ${docItem.fileName}...`);
    const mappedFolderId = docItem.folderId ? folderIdRemap.get(docItem.folderId) || '' : '';

    const createdDoc = await createDocumentRecord({
      ...docItem,
      id: '',
      ownerId,
      folderId: mappedFolderId,
    });
    existingHashes.add(dedupKey);
    docsRestored++;

    if (zipInstance) {
      const zipFile = zipInstance.file(`files/${docItem.id}__${docItem.originalFileName}`);
      if (zipFile) {
        const buffer = await zipFile.async('arraybuffer');
        await saveLocalFileBlob(ownerId, createdDoc.id, createdDoc.fileName, createdDoc.mimeType, buffer);
        blobsRestored++;
      }
    }
  }

  return { foldersRestored, docsRestored, docsSkipped, blobsRestored };
}
