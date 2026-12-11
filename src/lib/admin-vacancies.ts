/** Admin vacancy management — PATCH / DELETE / restore client functions. */
import { apiRequest } from "./api";

export type ModerationStatus = "pending" | "approved" | "rejected";

export type AdminVacancy = {
  id: string;
  title: string;
  company_name: string;
  company_logo_url: string | null;
  location: string | null;
  location_type: string | null;
  employment_type: string | null;
  experience_level: string | null;
  description: string | null;
  external_url: string | null;
  apply_url: string | null;
  is_active: boolean;
  source: string;
  salary_min: string | null;
  salary_max: string | null;
  salary_currency: string;
  created_at: string;
  date_posted: string | null;
  country: string | null;
  province: string | null;
  city: string | null;
  remote_eligibility: string | null;
  category: string | null;
  source_name: string | null;
  attribution: string | null;
  deadline: string | null;
  last_verified: string | null;
  ingestion_status: string | null;
  moderation_status: ModerationStatus;
};

export type AdminVacancyList = {
  items: AdminVacancy[];
  total: number;
  offset: number;
  limit: number;
};

export async function listAdminVacancies(
  params: {
    q?: string;
    is_active?: boolean;
    moderation_status?: ModerationStatus;
    offset?: number;
    limit?: number;
  } = {},
): Promise<AdminVacancyList> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.is_active !== undefined) qs.set("is_active", String(params.is_active));
  if (params.moderation_status !== undefined) qs.set("moderation_status", params.moderation_status);
  if (params.offset !== undefined) qs.set("offset", String(params.offset));
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  const query = qs.toString();
  return apiRequest<AdminVacancyList>(`/api/v1/admin/jobs${query ? `?${query}` : ""}`, {
    auth: "required",
  });
}

export async function updateAdminVacancy(
  id: string,
  patch: Record<string, unknown>,
): Promise<AdminVacancy> {
  return apiRequest<AdminVacancy>(`/api/v1/admin/jobs/${id}`, {
    method: "PATCH",
    body: patch,
    auth: "required",
  });
}

export async function deactivateAdminVacancy(
  id: string,
): Promise<{ id: string; is_active: boolean; message: string }> {
  return apiRequest<{ id: string; is_active: boolean; message: string }>(
    `/api/v1/admin/jobs/${id}`,
    { method: "DELETE", auth: "required" },
  );
}

export async function restoreAdminVacancy(id: string): Promise<AdminVacancy> {
  return apiRequest<AdminVacancy>(`/api/v1/admin/jobs/${id}/restore`, {
    method: "POST",
    auth: "required",
  });
}

/**
 * Approve a pending vacancy — POST /api/v1/admin/jobs/{id}/approve (no body).
 * Idempotent. Returns the updated JobRead with moderation_status=approved.
 */
export async function approveAdminVacancy(id: string): Promise<AdminVacancy> {
  return apiRequest<AdminVacancy>(`/api/v1/admin/jobs/${id}/approve`, {
    method: "POST",
    auth: "required",
  });
}

/**
 * Reject a pending vacancy — POST /api/v1/admin/jobs/{id}/reject (no body).
 * Idempotent. Returns the updated JobRead with moderation_status=rejected.
 */
export async function rejectAdminVacancy(id: string): Promise<AdminVacancy> {
  return apiRequest<AdminVacancy>(`/api/v1/admin/jobs/${id}/reject`, {
    method: "POST",
    auth: "required",
  });
}
