import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  clampStr,
  FIELD_LIMITS,
  sanitizeId,
  type DocumentComment,
  type FolderRecord,
  type FolderYearTag,
  type IpPhoneDocument,
  type UserProfile,
  type YearTag,
} from '../types/documents';

function timestampToIso(ts: unknown): string {
  if (!ts) return new Date().toISOString();
  if (ts instanceof Timestamp) return ts.toDate().toISOString();
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const newProfile: UserProfile = {
      uid: sanitizeId(user.uid),
      email: clampStr(user.email || '', 320),
      displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Office User', 160),
      photoURL: clampStr(user.photoURL || '', 500),
      defaultYearFilter: 'All',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newProfile);
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserDefaultYear(
  uid: string,
  defaultYearFilter: 'All' | '2025' | '2026'
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      defaultYearFilter,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserFolders(uid: string): Promise<FolderRecord[]> {
  const path = 'folders';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(q);
    const folders: FolderRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        ...(data as FolderRecord),
        id: d.id,
        createdAtIso: timestampToIso(data.createdAt),
        updatedAtIso: timestampToIso(data.updatedAt),
      };
    });
    return folders.sort((a, b) => a.path.localeCompare(b.path));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFolderRecord(
  uid: string,
  name: string,
  parentId: string,
  folderPath: string,
  yearTag: FolderYearTag
): Promise<FolderRecord> {
  const id = generateSafeId('fld');
  const path = `folders/${id}`;
  try {
    const payload = {
      id,
      ownerId: sanitizeId(uid),
      name: clampStr(name, FIELD_LIMITS.folderName) || 'Untitled Folder',
      parentId: parentId ? sanitizeId(parentId) : '',
      path: clampStr(folderPath, FIELD_LIMITS.folderPath) || 'Untitled Folder',
      yearTag,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'folders', id), payload);
    const nowIso = new Date().toISOString();
    return {
      ...payload,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFolderRecord(
  folderId: string,
  updates: { name: string; parentId: string; path: string; yearTag: FolderYearTag }
): Promise<void> {
  const path = `folders/${folderId}`;
  try {
    await updateDoc(doc(db, 'folders', folderId), {
      name: clampStr(updates.name, FIELD_LIMITS.folderName),
      parentId: updates.parentId ? sanitizeId(updates.parentId) : '',
      path: clampStr(updates.path, FIELD_LIMITS.folderPath),
      yearTag: updates.yearTag,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFolderRecord(folderId: string): Promise<void> {
  const path = `folders/${folderId}`;
  try {
    await deleteDoc(doc(db, 'folders', folderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserDocuments(uid: string): Promise<IpPhoneDocument[]> {
  const path = 'documents';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(1000));
    const snap = await getDocs(q);
    const docs: IpPhoneDocument[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        ...(data as IpPhoneDocument),
        id: d.id,
        createdAtIso: timestampToIso(data.createdAt),
        updatedAtIso: timestampToIso(data.updatedAt),
      };
    });
    return docs.sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createDocumentRecord(
  input: Omit<IpPhoneDocument, 'createdAt' | 'updatedAt' | 'createdAtIso' | 'updatedAtIso'>
): Promise<IpPhoneDocument> {
  const id = sanitizeId(input.id || generateSafeId('doc'));
  const path = `documents/${id}`;
  try {
    const payload = {
      id,
      ownerId: sanitizeId(input.ownerId),
      fileName: clampStr(input.fileName, FIELD_LIMITS.fileName) || 'document',
      originalFileName: clampStr(input.originalFileName, FIELD_LIMITS.originalFileName) || 'document',
      fileType: input.fileType,
      extension: clampStr(input.extension, FIELD_LIMITS.extension) || '.bin',
      mimeType: clampStr(input.mimeType, FIELD_LIMITS.mimeType),
      sizeBytes: Math.max(0, Number(input.sizeBytes) || 0),
      folderId: input.folderId ? sanitizeId(input.folderId) : '',
      folderPath: clampStr(input.folderPath, FIELD_LIMITS.folderPath),
      year: input.year,
      contentHash: clampStr(input.contentHash, FIELD_LIMITS.contentHash),
      extractionStatus: input.extractionStatus,
      extractionNote: clampStr(input.extractionNote, FIELD_LIMITS.extractionNote),
      extractedText: clampStr(input.extractedText, FIELD_LIMITS.extractedText),
      ipPhoneModel: clampStr(input.ipPhoneModel, FIELD_LIMITS.ipPhoneModel),
      serialNumber: clampStr(input.serialNumber, FIELD_LIMITS.serialNumber),
      ipAddress: clampStr(input.ipAddress, FIELD_LIMITS.ipAddress),
      macAddress: clampStr(input.macAddress, FIELD_LIMITS.macAddress),
      employeeName: clampStr(input.employeeName, FIELD_LIMITS.employeeName),
      department: clampStr(input.department, FIELD_LIMITS.department),
      location: clampStr(input.location, FIELD_LIMITS.location),
      phoneExtension: clampStr(input.phoneExtension, FIELD_LIMITS.phoneExtension),
      issueDescription: clampStr(input.issueDescription, FIELD_LIMITS.issueDescription),
      complaintDetails: clampStr(input.complaintDetails, FIELD_LIMITS.complaintDetails),
      technicalReport: clampStr(input.technicalReport, FIELD_LIMITS.technicalReport),
      warrantyStatus: clampStr(input.warrantyStatus, FIELD_LIMITS.warrantyStatus),
      purchaseDate: clampStr(input.purchaseDate, FIELD_LIMITS.purchaseDate),
      replacementDetails: clampStr(input.replacementDetails, FIELD_LIMITS.replacementDetails),
      repairHistory: clampStr(input.repairHistory, FIELD_LIMITS.repairHistory),
      notes: clampStr(input.notes, FIELD_LIMITS.notes),
      lastOpenedAt: clampStr(input.lastOpenedAt, FIELD_LIMITS.lastOpenedAt),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'documents', id), payload);
    const nowIso = new Date().toISOString();
    return {
      ...payload,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameOrMoveDocument(
  docId: string,
  updates: { fileName: string; folderId: string; folderPath: string; year: YearTag }
): Promise<void> {
  const path = `documents/${docId}`;
  try {
    await updateDoc(doc(db, 'documents', docId), {
      fileName: clampStr(updates.fileName, FIELD_LIMITS.fileName) || 'document',
      folderId: updates.folderId ? sanitizeId(updates.folderId) : '',
      folderPath: clampStr(updates.folderPath, FIELD_LIMITS.folderPath),
      year: updates.year,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDocumentMetadata(
  docId: string,
  updates: {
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
    notes: string;
    year: YearTag;
  }
): Promise<void> {
  const path = `documents/${docId}`;
  try {
    await updateDoc(doc(db, 'documents', docId), {
      ipPhoneModel: clampStr(updates.ipPhoneModel, FIELD_LIMITS.ipPhoneModel),
      serialNumber: clampStr(updates.serialNumber, FIELD_LIMITS.serialNumber),
      ipAddress: clampStr(updates.ipAddress, FIELD_LIMITS.ipAddress),
      macAddress: clampStr(updates.macAddress, FIELD_LIMITS.macAddress),
      employeeName: clampStr(updates.employeeName, FIELD_LIMITS.employeeName),
      department: clampStr(updates.department, FIELD_LIMITS.department),
      location: clampStr(updates.location, FIELD_LIMITS.location),
      phoneExtension: clampStr(updates.phoneExtension, FIELD_LIMITS.phoneExtension),
      issueDescription: clampStr(updates.issueDescription, FIELD_LIMITS.issueDescription),
      complaintDetails: clampStr(updates.complaintDetails, FIELD_LIMITS.complaintDetails),
      technicalReport: clampStr(updates.technicalReport, FIELD_LIMITS.technicalReport),
      warrantyStatus: clampStr(updates.warrantyStatus, FIELD_LIMITS.warrantyStatus),
      purchaseDate: clampStr(updates.purchaseDate, FIELD_LIMITS.purchaseDate),
      replacementDetails: clampStr(updates.replacementDetails, FIELD_LIMITS.replacementDetails),
      repairHistory: clampStr(updates.repairHistory, FIELD_LIMITS.repairHistory),
      notes: clampStr(updates.notes, FIELD_LIMITS.notes),
      year: updates.year,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markDocumentOpened(docId: string): Promise<string> {
  const path = `documents/${docId}`;
  const nowIso = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'documents', docId), {
      lastOpenedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    return nowIso;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDocumentRecord(docId: string): Promise<void> {
  const path = `documents/${docId}`;
  try {
    await deleteDoc(doc(db, 'documents', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchDocumentComments(uid: string, docId: string): Promise<DocumentComment[]> {
  const path = `documents/${docId}/comments`;
  try {
    const q = query(collection(db, 'documents', docId, 'comments'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          docId: String(data.docId || docId),
          text: String(data.text || ''),
          createdAtIso: timestampToIso(data.createdAt),
        };
      })
      .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addDocumentComment(
  uid: string,
  docId: string,
  text: string
): Promise<DocumentComment> {
  const commentId = generateSafeId('cmt');
  const path = `documents/${docId}/comments/${commentId}`;
  try {
    const payload = {
      id: commentId,
      ownerId: sanitizeId(uid),
      docId: sanitizeId(docId),
      text: clampStr(text, FIELD_LIMITS.commentText),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'documents', docId, 'comments', commentId), payload);
    return {
      ...payload,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteDocumentComment(docId: string, commentId: string): Promise<void> {
  const path = `documents/${docId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'documents', docId, 'comments', commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
