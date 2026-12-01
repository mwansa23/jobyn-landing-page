/** Admin CSV vacancy import — thin client over the real FastAPI endpoints. */
import { apiRequest, ApiError, API_BASE_URL } from "./api";
import { fetchCurrentUser, type CurrentUser } from "./auth";
import { getCurrentAccessToken } from "./supabase";

export type CsvRowError = { row: number; errors: string[] };

export type CsvPreview = {
  filename: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  duplicates: number;
  ready_to_import: number;
  errors: CsvRowError[];
};

export type CsvImportResult = {
  filename: string;
  rows_processed: number;
  rows_imported: number;
  rows_skipped_duplicates: number;
  rows_rejected: number;
  rows_failed: number;
  errors: CsvRowError[];
};

export type CsvHistoryItem = {
  id: string;
  administrator: string | null;
  filename: string | null;
  timestamp: string;
  total_rows: number;
  imported_rows: number;
  duplicate_rows: number;
  rejected_rows: number;
  failed_rows: number;
  status: string;
};

export type CsvImportDetail = CsvHistoryItem;

export const MAX_CSV_BYTES = 5 * 1024 * 1024;
const BASE = "/api/v1/admin/jobs/import";

export function getMe(): Promise<CurrentUser> {
  return fetchCurrentUser();
}

/**
 * Fetch the current user via the admin-protected endpoint.
 * Unlike getMe(), this hits GET /api/v1/admin/me which is guarded by
 * require_admin, causing ADMIN_EMAILS bootstrap to fire on first access
 * for users whose DB role hasn't been promoted yet.
 */
export function getAdminMe(): Promise<CurrentUser> {
  return apiRequest<CurrentUser>("/api/v1/admin/me", { method: "GET", auth: "required" });
}

export function previewCsv(file: File, columnMapping?: Record<string, string>) {
  const fd = new FormData();
  fd.append("file", file);
  if (columnMapping && Object.keys(columnMapping).length > 0) {
    fd.append("column_mapping", JSON.stringify(columnMapping));
  }
  return apiRequest<CsvPreview>(`${BASE}/preview`, { method: "POST", formData: fd });
}

export function importCsv(file: File, columnMapping?: Record<string, string>) {
  const fd = new FormData();
  fd.append("file", file);
  if (columnMapping && Object.keys(columnMapping).length > 0) {
    fd.append("column_mapping", JSON.stringify(columnMapping));
  }
  return apiRequest<CsvImportResult>(`${BASE}`, { method: "POST", formData: fd });
}

export function listImports(limit?: number, offset?: number) {
  const params = new URLSearchParams();
  if (limit !== undefined) params.set("limit", String(limit));
  if (offset !== undefined) params.set("offset", String(offset));
  const qs = params.toString();
  return apiRequest<CsvHistoryItem[]>(`${BASE}/history${qs ? `?${qs}` : ""}`);
}

export async function downloadTemplate(): Promise<Response> {
  const token = await getCurrentAccessToken();
  return fetch(`${API_BASE_URL}${BASE}/template`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

/** Client-side checks only (type/empty/size); all business validation stays on the backend. */
export function validateCsvFile(file: File): string | null {
  if (!file.name.toLowerCase().endsWith(".csv")) return "Only .csv files are accepted.";
  if (file.size === 0) return "The selected file is empty.";
  if (file.size > MAX_CSV_BYTES) return "File is larger than the 5 MiB limit.";
  return null;
}

/** Friendly message per HTTP status, falling back to the backend's detail. */
export function describeCsvError(err: unknown, phase: "preview" | "import" | "load"): string {
  if (!(err instanceof ApiError)) return "Something went wrong. Please try again.";
  switch (err.status) {
    case 0:
      return err.message;
    case 401:
      return "Your session has expired. Please sign in again.";
    case 403:
      return "Administrator access is required for vacancy imports.";
    case 413:
      return "The file is too large for the server. Maximum size is 5 MiB.";
    case 400:
    case 422:
      return err.message;
    default:
      if (err.status >= 500)
        return `The server could not complete the ${phase}. Please try again later.`;
      return err.message;
  }
}
