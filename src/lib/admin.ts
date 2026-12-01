import { API_BASE_URL, ApiError, apiRequest } from "./api";
import { getCurrentAccessToken } from "./supabase";

export type AdminJob = {
  id: string;
  title?: string;
  company_name?: string;
  company?: string;
  location?: string | null;
  status?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
};

export type AdminCandidate = {
  id: string;
  name?: string;
  email?: string;
  status?: string;
  created_at?: string;
  [key: string]: unknown;
};

export type AdminApplication = {
  id: string;
  job_id?: string;
  status?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
};

export type PlatformStats = {
  total_users: number;
  active_users: number;
  admin_users: number;
  total_jobs: number;
  active_jobs: number;
  total_applications: number;
  cv_tailoring_sessions: number;
  tailored_cvs_generated: number;
  csv_imports_total: number;
};

export async function fetchPlatformStats(): Promise<PlatformStats> {
  return apiRequest<PlatformStats>("/api/v1/admin/stats");
}

export async function exportAdminCsv(): Promise<Response> {
  const token = await getCurrentAccessToken();
  if (!token) throw new ApiError("Please sign in to export admin data.", 401);

  const urls = [
    "/api/v1/admin/jobs/csv/export",
    "/api/v1/admin/jobs/export",
    "/api/v1/admin/jobs/csv",
    "/api/v1/jobs/export/csv",
  ];

  for (const url of urls) {
    try {
      const response = await fetch(`${API_BASE_URL}${url}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        return response;
      }
      if (response.status !== 404 && response.status !== 405) {
        throw new ApiError("Unable to export the CSV file.", response.status);
      }
    } catch (error) {
      if (error instanceof ApiError && [404, 405].includes(error.status)) continue;
      if (error instanceof ApiError) throw error;
      throw new ApiError(`The API request to ${API_BASE_URL} could not be completed.`, 0, error);
    }
  }

  throw new ApiError("CSV export is not available for this backend.", 404);
}
