import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import DOMPurify from 'dompurify';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  clampStr,
  FIELD_LIMITS,
  type ExtractionStatus,
  type ExtractedIpPhoneFields,
  type FileCategory,
  type YearTag,
} from '../types/documents';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ExtractionResult {
  fileType: FileCategory;
  extension: string;
  year: YearTag;
  contentHash: string;
  extractionStatus: ExtractionStatus;
  extractionNote: string;
  extractedText: string;
  fields: ExtractedIpPhoneFields;
}

export interface ExcelPreviewSheet {
  name: string;
  rows: string[][];
}

export function classifyFile(fileName: string): { fileType: FileCategory; extension: string } {
  const dotIdx = fileName.lastIndexOf('.');
  const extension = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '.bin';
  if (['.xlsx', '.xls', '.csv', '.ods'].includes(extension)) {
    return { fileType: 'excel', extension };
  }
  if (['.docx', '.doc', '.rtf'].includes(extension)) {
    return { fileType: 'word', extension };
  }
  if (extension === '.pdf') {
    return { fileType: 'pdf', extension };
  }
  return { fileType: 'other', extension };
}

export function detectDocumentYear(
  folderPath: string,
  fileName: string,
  extractedText: string
): YearTag {
  const pathAndName = `${folderPath} ${fileName}`;
  const has2025Path = /\b2025\b/.test(pathAndName);
  const has2026Path = /\b2026\b/.test(pathAndName);
  if (has2026Path && !has2025Path) return '2026';
  if (has2025Path && !has2026Path) return '2025';
  if (has2026Path && has2025Path) {
    // Prefer the year appearing in filename if both appear in path
    if (/\b2026\b/.test(fileName)) return '2026';
    if (/\b2025\b/.test(fileName)) return '2025';
    return '2026';
  }

  const textSample = extractedText.slice(0, 12000);
  const count2025 = (textSample.match(/\b2025\b/g) || []).length;
  const count2026 = (textSample.match(/\b2026\b/g) || []).length;
  if (count2026 > count2025 && count2026 > 0) return '2026';
  if (count2025 > count2026 && count2025 > 0) return '2025';
  if (count2026 > 0) return '2026';
  if (count2025 > 0) return '2025';
  return 'Unknown';
}

export async function computeContentHash(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fall through to deterministic FNV-1a fallback if subtle crypto is restricted
    }
  }
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    if (i % 2 === 0) {
      h2 ^= bytes[i];
      h2 = Math.imul(h2, 0x01000193);
    }
  }
  return `fnv_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}_${bytes.length}`;
}

function emptyFields(): ExtractedIpPhoneFields {
  return {
    ipPhoneModel: '',
    serialNumber: '',
    ipAddress: '',
    macAddress: '',
    employeeName: '',
    department: '',
    location: '',
    phoneExtension: '',
    issueDescription: '',
    complaintDetails: '',
    technicalReport: '',
    warrantyStatus: '',
    purchaseDate: '',
    replacementDetails: '',
    repairHistory: '',
  };
}

function matchLabeledValue(text: string, labels: string[], maxLen: number): string {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|\\n|\\|)\\s*${escaped}\\s*[:\\-]\\s*([^\\n\\|]{1,${maxLen}})`, 'i');
    const match = text.match(regex);
    if (match && match[1]) {
      const val = match[1].trim();
      if (val && !/^n\/?a$/i.test(val) && val !== '-' && val !== '--') {
        return clampStr(val, maxLen);
      }
    }
  }
  return '';
}

function extractFirstIpAddress(text: string): string {
  const labeled = matchLabeledValue(
    text,
    ['IP Address', 'IP Addr', 'Device IP', 'Phone IP', 'IPv4', 'IP'],
    FIELD_LIMITS.ipAddress
  );
  const ipRegex = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|1?\d\d?)\b/g;
  if (labeled) {
    const m = labeled.match(ipRegex);
    if (m && m[0]) return m[0];
  }
  const allIps = text.match(ipRegex) || [];
  // Filter out common subnet masks or localhost if real LAN IPs exist
  const candidate = allIps.find(
    (ip) => !ip.startsWith('255.') && ip !== '0.0.0.0' && ip !== '127.0.0.1'
  );
  return clampStr(candidate || allIps[0] || '', FIELD_LIMITS.ipAddress);
}

function extractFirstMacAddress(text: string): string {
  const macRegex =
    /\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b|\b(?:[0-9A-Fa-f]{4}\.){2}[0-9A-Fa-f]{4}\b/;
  const labeled = matchLabeledValue(
    text,
    ['MAC Address', 'MAC Addr', 'MAC ID', 'Physical Address', 'MAC'],
    FIELD_LIMITS.macAddress
  );
  if (labeled) {
    const m = labeled.match(macRegex);
    if (m && m[0]) return m[0].toUpperCase();
  }
  const match = text.match(macRegex);
  return clampStr(match ? match[0].toUpperCase() : '', FIELD_LIMITS.macAddress);
}

function extractIpPhoneModel(text: string): string {
  const labeled = matchLabeledValue(
    text,
    ['IP Phone Model', 'Phone Model', 'Device Model', 'Model Name', 'Model', 'Handset Model'],
    FIELD_LIMITS.ipPhoneModel
  );
  if (labeled) return labeled;

  const knownModelRegex =
    /\b(?:Cisco\s+(?:IP\s+Phone\s+)?(?:CP-?)?(?:68\d{2}|78\d{2}|79\d{2}|88\d{2}|89\d{2}|99\d{2}|SPA\d{3,4}[A-Z]?)|Yealink\s+(?:SIP-)?T\d{2,3}[A-Z]?|Poly(?:com)?\s+(?:VVX\s*\d{3,4}|CCX\s*\d{3,4}|Edge\s*E\d{3})|Grandstream\s+(?:GXP|GRP|GXV)\d{4}|Avaya\s+(?:96\d{2}[A-Z]?|J1\d{2})|Fanvil\s+X\d+[A-Z]?|Snom\s+D\d{3})\b/i;
  const match = text.match(knownModelRegex);
  return clampStr(match ? match[0] : '', FIELD_LIMITS.ipPhoneModel);
}

export function extractIpPhoneMetadata(
  text: string,
  columnHints?: Partial<ExtractedIpPhoneFields>
): ExtractedIpPhoneFields {
  const fields = emptyFields();

  fields.ipPhoneModel = clampStr(
    columnHints?.ipPhoneModel || extractIpPhoneModel(text),
    FIELD_LIMITS.ipPhoneModel
  );
  fields.serialNumber = clampStr(
    columnHints?.serialNumber ||
      matchLabeledValue(
        text,
        ['Device Serial Number', 'Serial Number', 'Serial No', 'Serial #', 'S/N', 'SN'],
        FIELD_LIMITS.serialNumber
      ),
    FIELD_LIMITS.serialNumber
  );
  fields.ipAddress = clampStr(
    columnHints?.ipAddress || extractFirstIpAddress(text),
    FIELD_LIMITS.ipAddress
  );
  fields.macAddress = clampStr(
    columnHints?.macAddress || extractFirstMacAddress(text),
    FIELD_LIMITS.macAddress
  );
  fields.employeeName = clampStr(
    columnHints?.employeeName ||
      matchLabeledValue(
        text,
        ['Employee Name', 'Employee', 'User Name', 'Assigned To', 'Staff Name', 'Owner'],
        FIELD_LIMITS.employeeName
      ),
    FIELD_LIMITS.employeeName
  );
  fields.department = clampStr(
    columnHints?.department ||
      matchLabeledValue(text, ['Department', 'Dept', 'Division', 'Team'], FIELD_LIMITS.department),
    FIELD_LIMITS.department
  );
  fields.location = clampStr(
    columnHints?.location ||
      matchLabeledValue(
        text,
        ['Location', 'Office Location', 'Branch', 'Floor', 'Site', 'Room', 'Desk'],
        FIELD_LIMITS.location
      ),
    FIELD_LIMITS.location
  );
  fields.phoneExtension = clampStr(
    columnHints?.phoneExtension ||
      matchLabeledValue(
        text,
        ['Phone Extension', 'Extension', 'Ext No', 'Ext #', 'Ext', 'Directory Number', 'DN'],
        FIELD_LIMITS.phoneExtension
      ),
    FIELD_LIMITS.phoneExtension
  );
  fields.issueDescription = clampStr(
    columnHints?.issueDescription ||
      matchLabeledValue(
        text,
        ['Issue Description', 'Issue', 'Problem Description', 'Fault', 'Problem'],
        FIELD_LIMITS.issueDescription
      ),
    FIELD_LIMITS.issueDescription
  );
  fields.complaintDetails = clampStr(
    columnHints?.complaintDetails ||
      matchLabeledValue(
        text,
        ['Complaint Details', 'Complaint', 'User Complaint', 'Reported Issue'],
        FIELD_LIMITS.complaintDetails
      ),
    FIELD_LIMITS.complaintDetails
  );
  fields.technicalReport = clampStr(
    columnHints?.technicalReport ||
      matchLabeledValue(
        text,
        ['Technical Report', 'Tech Report', 'Diagnosis', 'Resolution', 'Findings', 'Action Taken'],
        FIELD_LIMITS.technicalReport
      ),
    FIELD_LIMITS.technicalReport
  );
  fields.warrantyStatus = clampStr(
    columnHints?.warrantyStatus ||
      matchLabeledValue(
        text,
        ['Warranty Status', 'Warranty', 'Support Status', 'AMC Status'],
        FIELD_LIMITS.warrantyStatus
      ),
    FIELD_LIMITS.warrantyStatus
  );
  fields.purchaseDate = clampStr(
    columnHints?.purchaseDate ||
      matchLabeledValue(
        text,
        ['Purchase Date', 'Purchased On', 'Invoice Date', 'Procurement Date', 'Date Purchased'],
        FIELD_LIMITS.purchaseDate
      ),
    FIELD_LIMITS.purchaseDate
  );
  fields.replacementDetails = clampStr(
    columnHints?.replacementDetails ||
      matchLabeledValue(
        text,
        ['Replacement Details', 'Replacement', 'Replaced With', 'Swap Details'],
        FIELD_LIMITS.replacementDetails
      ),
    FIELD_LIMITS.replacementDetails
  );
  fields.repairHistory = clampStr(
    columnHints?.repairHistory ||
      matchLabeledValue(
        text,
        ['Repair History', 'Service History', 'Maintenance History', 'RMA History'],
        FIELD_LIMITS.repairHistory
      ),
    FIELD_LIMITS.repairHistory
  );

  return fields;
}

function mapExcelHeaderToField(header: string): keyof ExtractedIpPhoneFields | null {
  const h = header.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!h) return null;
  if (h.includes('model') || h === 'phonemodel' || h === 'ipphone') return 'ipPhoneModel';
  if (h.includes('serial') || h === 'sn') return 'serialNumber';
  if (h === 'ip' || h.includes('ipaddress') || h === 'ipaddr') return 'ipAddress';
  if (h === 'mac' || h.includes('macaddress') || h === 'macid') return 'macAddress';
  if (h.includes('employee') || h === 'name' || h === 'user' || h === 'assignedto') return 'employeeName';
  if (h.includes('dept') || h.includes('department')) return 'department';
  if (h.includes('location') || h === 'site' || h === 'branch' || h === 'floor' || h === 'room') return 'location';
  if (h.includes('ext') || h === 'dn' || h.includes('extension')) return 'phoneExtension';
  if (h.includes('complaint')) return 'complaintDetails';
  if (h.includes('issue') || h.includes('fault') || h.includes('problem')) return 'issueDescription';
  if (h.includes('technical') || h.includes('diagnosis') || h.includes('resolution')) return 'technicalReport';
  if (h.includes('warranty') || h.includes('amc')) return 'warrantyStatus';
  if (h.includes('purchase') || h.includes('invoicedate')) return 'purchaseDate';
  if (h.includes('replace') || h.includes('swap')) return 'replacementDetails';
  if (h.includes('repair') || h.includes('servicehistory') || h.includes('rma')) return 'repairHistory';
  return null;
}

function extractLegacyBinaryText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  let current = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 10 || b === 13 || b === 9) {
      current += String.fromCharCode(b);
    } else {
      if (current.trim().length >= 5) {
        chunks.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 5) chunks.push(current.trim());
  return chunks.join('\n').replace(/\n{3,}/g, '\n\n');
}

export async function parseExcelForPreview(buffer: ArrayBuffer): Promise<ExcelPreviewSheet[]> {
  const workbook = XLSX.read(buffer, { type: 'array' });
  return workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    return {
      name,
      rows: rows.slice(0, 250).map((r) => r.map((cell) => String(cell ?? ''))),
    };
  });
}

export async function parseDocxToSafeHtml(buffer: ArrayBuffer): Promise<string> {
  const res = await mammoth.convertToHtml({ arrayBuffer: buffer });
  return DOMPurify.sanitize(res.value);
}

export async function extractDocumentContent(
  fileName: string,
  folderPath: string,
  buffer: ArrayBuffer
): Promise<ExtractionResult> {
  const { fileType, extension } = classifyFile(fileName);
  const contentHash = await computeContentHash(buffer);

  let extractedText = '';
  let extractionStatus: ExtractionStatus = 'extracted';
  let extractionNote = '';
  const columnHints: Partial<ExtractedIpPhoneFields> = {};

  try {
    if (fileType === 'excel') {
      const workbook = XLSX.read(buffer, { type: 'array' });
      const lines: string[] = [];

      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          defval: '',
          blankrows: false,
        });
        if (rows.length === 0) continue;
        lines.push(`[Sheet: ${sheetName}]`);

        // Detect header row (first row with >= 2 non-empty cells)
        const headerRowIdx = rows.findIndex(
          (r) => Array.isArray(r) && r.filter((c) => String(c ?? '').trim() !== '').length >= 2
        );
        const headers =
          headerRowIdx >= 0
            ? (rows[headerRowIdx] as unknown[]).map((c) => String(c ?? '').trim())
            : [];

        rows.forEach((row, idx) => {
          if (!Array.isArray(row)) return;
          const cells = row.map((c) => String(c ?? '').trim());
          if (cells.every((c) => c === '')) return;

          if (headerRowIdx >= 0 && idx > headerRowIdx) {
            const pairs: string[] = [];
            cells.forEach((cellVal, colIdx) => {
              if (!cellVal) return;
              const colHeader = headers[colIdx] || `Col ${colIdx + 1}`;
              pairs.push(`${colHeader}: ${cellVal}`);
              const mappedKey = mapExcelHeaderToField(colHeader);
              if (mappedKey && !columnHints[mappedKey]) {
                columnHints[mappedKey] = cellVal;
              }
            });
            if (pairs.length > 0) lines.push(pairs.join(' | '));
          } else {
            lines.push(cells.filter(Boolean).join(' | '));
          }
        });
      }

      extractedText = lines.join('\n');
      if (!extractedText.trim()) {
        extractionStatus = 'partial';
        extractionNote = 'Spreadsheet contained no readable text cells.';
      }
    } else if (extension === '.docx') {
      const res = await mammoth.extractRawText({ arrayBuffer: buffer });
      extractedText = res.value || '';
      if (!extractedText.trim()) {
        extractionStatus = 'partial';
        extractionNote = 'Word document contained no embedded paragraph text.';
      }
    } else if (extension === '.doc') {
      extractedText = extractLegacyBinaryText(buffer);
      extractionStatus = 'partial';
      extractionNote =
        'Legacy binary .doc format: extracted readable ASCII runs. Save as .docx for full structured extraction.';
    } else if (extension === '.rtf') {
      const raw = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
      extractedText = raw.replace(/\\[a-z]+\d*\s?|[{}]/g, ' ').replace(/\s+/g, ' ').trim();
      extractionStatus = 'partial';
    } else if (fileType === 'pdf') {
      const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) });
      const pdf = await loadingTask.promise;
      const pageTexts: string[] = [];
      const maxPages = Math.min(pdf.numPages, 60);
      for (let p = 1; p <= maxPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const pageStr = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (pageStr) {
          pageTexts.push(`[Page ${p}]\n${pageStr}`);
        }
      }
      extractedText = pageTexts.join('\n\n');
      const totalChars = extractedText.replace(/\[Page \d+\]/g, '').trim().length;
      if (pdf.numPages > 0 && (totalChars < 25 || totalChars / pdf.numPages < 12)) {
        extractionStatus = 'ocr_required';
        extractionNote =
          'Scanned or image-only PDF detected (no embedded text layer). OCR is required for full-text search; original PDF is preserved and viewable.';
      } else if (pdf.numPages > maxPages) {
        extractionStatus = 'partial';
        extractionNote = `Indexed first ${maxPages} of ${pdf.numPages} PDF pages.`;
      }
    } else if (['.txt', '.log', '.csv', '.json', '.xml', '.md', '.eml'].includes(extension)) {
      extractedText = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    } else {
      extractionStatus = 'unsupported';
      extractionNote = `File format (${extension}) preserved as-is; automatic text extraction is unsupported for this binary format.`;
    }
  } catch (err) {
    extractionStatus = 'error';
    extractionNote = `Extraction failed (${err instanceof Error ? err.message : 'Unknown format error'}). Original file is preserved safely.`;
  }

  const clampedText = clampStr(extractedText, FIELD_LIMITS.extractedText);
  const year = detectDocumentYear(folderPath, fileName, clampedText);
  const fields = extractIpPhoneMetadata(clampedText, columnHints);

  return {
    fileType,
    extension: clampStr(extension, FIELD_LIMITS.extension),
    year,
    contentHash,
    extractionStatus,
    extractionNote: clampStr(extractionNote, FIELD_LIMITS.extractionNote),
    extractedText: clampedText,
    fields,
  };
}
