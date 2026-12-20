import Papa from 'papaparse';
import readXlsxFile from 'read-excel-file/browser';

export interface BulkCredential {
  name: string;
  uniqueLoginId: string;
  initialPassword: string;
}

export interface ParsedRegistrationRow {
  rowNumber: number;
  values: Record<string, string>;
}

export interface BulkRowResult<T> {
  rowNumber: number;
  sourceFile?: string;
  payload: T;
  name: string;
  status: 'ready' | 'creating' | 'created' | 'failed';
  message?: string;
  credential?: BulkCredential;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;
export const MAX_BULK_ROWS = 250;
const KNOWN_HEADERS = new Set([
  'firstname',
  'middlename',
  'lastname',
  'rollnumber',
  'rollno',
  'phonenumber',
  'phone',
  'phoneno',
  'mobilenumber',
  'email',
  'emailaddress',
  'adhaar',
  'aadhaar',
  'aadhaarnumber',
  'aadhar',
  'aadharnumber',
]);

function cellToString(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value == null ? '' : String(value).trim();
}

export async function parseRegistrationFile(
  file: File,
  defaultHeaders: string[] = []
): Promise<ParsedRegistrationRow[]> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!['csv', 'xlsx'].includes(extension || '')) {
    throw new Error('Choose a .csv or .xlsx file.');
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error('File is too large. Maximum file size is 5 MB.');
  }

  let matrix: unknown[][];
  if (extension === 'csv') {
    const text = await file.text();
    const result = Papa.parse<string[]>(text, {
      skipEmptyLines: 'greedy',
    });
    if (result.errors.length) {
      throw new Error(`Could not read CSV: ${result.errors[0].message}`);
    }
    matrix = result.data;
  } else {
    matrix = (await readXlsxFile(file))[0]?.data ?? [];
  }

  if (matrix.length < 2) throw new Error('The file must include headers and at least one data row.');

  const firstRowHeaders = matrix[0].map((header) =>
    cellToString(header).replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '')
  );
  const hasHeaderRow = firstRowHeaders.some((header) => KNOWN_HEADERS.has(header));
  const headers = hasHeaderRow
    ? firstRowHeaders
    : defaultHeaders.map((header) => header.toLowerCase().replace(/[^a-z0-9]/g, ''));
  if (!headers.length) throw new Error('The file must include column headings.');
  if (headers.some((header) => !header)) throw new Error('The file contains an empty column heading.');
  if (new Set(headers).size !== headers.length) throw new Error('The file contains duplicate column headings.');

  const records = (hasHeaderRow ? matrix.slice(1) : matrix).filter((row) =>
    row.some((value) => cellToString(value) !== '')
  );
  if (records.length > MAX_BULK_ROWS) {
    throw new Error(`A maximum of ${MAX_BULK_ROWS} records can be imported at once.`);
  }
  if (records.some((row) => row.length !== headers.length)) {
    throw new Error(`Each data row must contain exactly ${headers.length} columns.`);
  }

  return records.map((row, index) => ({
    rowNumber: index + (hasHeaderRow ? 2 : 1),
    values: Object.fromEntries(headers.map((header, columnIndex) => [header, cellToString(row[columnIndex])])),
  }));
}

export function readRegistrationField(
  row: Record<string, string>,
  ...names: string[]
): string {
  for (const name of names) {
    const value = row[name.toLowerCase().replace(/[^a-z0-9]/g, '')];
    if (value) return value;
  }
  return '';
}

export function downloadCsvTemplate(headers: string[], fileName: string): void {
  downloadCsv([headers], fileName);
}

export function downloadCredentials(
  credentials: BulkCredential[],
  fileName: string
): void {
  const rows = [
    ['Name', 'Login ID', 'Initial Password'],
    ...credentials.map((credential) => [
      credential.name,
      credential.uniqueLoginId,
      credential.initialPassword,
    ]),
  ];
  downloadCsv(rows, fileName);
}

function downloadCsv(rows: string[][], fileName: string): void {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const safeValue = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
          return `"${safeValue.replace(/"/g, '""')}"`;
        })
        .join(',')
    )
    .join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
