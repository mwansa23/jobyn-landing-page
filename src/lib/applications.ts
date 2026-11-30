import { ApiError, apiRequest } from "./api";

export type ApplicationStatus =
  | "draft"
  | "applied"
  | "under_review"
  | "interviewing"
  | "offered"
  | "rejected"
  | "withdrawn";

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: "Draft",
  applied: "Applied",
  under_review: "Under Review",
  interviewing: "Interviewing",
  offered: "Offered",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

export type ApplicationRead = {
  id: string;
  user_id: string;
  job_id: string;
  resume_id: string | null;
  status: ApplicationStatus;
  cover_letter: string | null;
  applied_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type JobOption = {
  id: string;
  title: string;
  company_name: string;
  location: string | null;
};

type ApplicationsResponse = {
  items: ApplicationRead[];
  total: number;
  offset: number;
  limit: number;
};

export async function fetchApplications(
  options: { offset?: number; limit?: number; status?: ApplicationStatus } = {},
): Promise<ApplicationsResponse> {
  const params = new URLSearchParams();
  if (options.offset !== undefined) params.set("offset", String(options.offset));
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  if (options.status) params.set("status", options.status);

  const query = params.toString();
  return apiRequest<ApplicationsResponse>(`/api/v1/applications${query ? `?${query}` : ""}`);
}

export async function fetchJobOptions(): Promise<JobOption[]> {
  const response = await apiRequest<{ items: JobOption[] }>("/api/v1/jobs?limit=100");
  return response.items;
}

export function createApplication(payload: {
  job_id: string;
  cover_letter?: string;
  notes?: string;
  status?: ApplicationStatus;
}): Promise<ApplicationRead> {
  return apiRequest<ApplicationRead>("/api/v1/applications", {
    method: "POST",
    body: payload,
  });
}

export function updateApplication(
  applicationId: string,
  payload: {
    status?: ApplicationStatus;
    cover_letter?: string;
    notes?: string;
  },
): Promise<ApplicationRead> {
  return apiRequest<ApplicationRead>(`/api/v1/applications/${encodeURIComponent(applicationId)}`, {
    method: "PATCH",
    body: payload,
  });
}

export type TailoringResult = {
  job_title?: string;
  company_name?: string;
  match_score?: number;
  summary?: string;
  strengths?: string[];
  gaps?: string[];
  tailored_cv?: string;
  content?: string;
  text?: string;
  notes?: string[];
};

export type CoverLetterResult = {
  cover_letter?: string;
  content?: string;
  text?: string;
  letter?: string;
  generated_text?: string;
  filename?: string;
};

export type ApplicationPackageResult = {
  package_name?: string;
  title?: string;
  content?: string;
  text?: string;
  package?: string;
  download_url?: string;
  file_url?: string;
  filename?: string;
  message?: string;
};

function normalizeTextPayload(value: unknown): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((entry) => normalizeTextPayload(entry))
      .filter(Boolean)
      .join("\n\n");
  }
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const direct =
      source["content"] ??
      source["text"] ??
      source["cover_letter"] ??
      source["tailored_cv"] ??
      source["cv"] ??
      source["body"] ??
      source["result"] ??
      source["generated_text"] ??
      source["letter"] ??
      source["package"] ??
      source["summary"];
    const result = normalizeTextPayload(direct);
    if (result) return result;

    const nested = Object.values(source).find((entry) => typeof entry === "string");
    if (nested) return String(nested).trim();
  }
  return "";
}

function getStoredArtifact(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function saveGeneratedArtifact(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
}

export function loadGeneratedArtifact(key: string): string | null {
  return getStoredArtifact(key);
}

async function tryApiRoutes<T>(
  routes: Array<{ path: string; method?: string; body?: unknown; formData?: FormData }>,
  fallbackMessage: string,
): Promise<T> {
  let last: unknown;

  for (const route of routes) {
    try {
      return await apiRequest<T>(route.path, {
        method: route.method ?? "POST",
        body: route.body,
        formData: route.formData,
      });
    } catch (error) {
      last = error;
      const status = error instanceof ApiError ? error.status : 0;
      if (![404, 405, 422].includes(status)) {
        throw error;
      }
    }
  }

  if (last instanceof ApiError) {
    throw last;
  }

  throw new ApiError(fallbackMessage, 500, last);
}

export async function analyzeCvAgainstJobDescription(input: {
  jobDescription: string;
  cvText?: string;
  candidateId?: string;
  includeSuggestions?: boolean;
}): Promise<TailoringResult> {
  if (!input.jobDescription.trim()) {
    throw new Error("Please enter a job description.");
  }

  // Save the job description first and capture the returned document ID.
  // This ID is passed explicitly to the analyze endpoint so the backend uses
  // exactly the JD the user just submitted, not whatever created_at ordering returns.
  let jdDocumentId: string | null = null;
  try {
    const pasteResponse = await tryApiRoutes<Record<string, unknown>>(
      [{
        path: "/api/v1/tailoring/job-description/paste",
        method: "POST",
        body: { text: input.jobDescription.trim() },
      }],
      "Unable to save the job description.",
    );
    // The backend returns a TailoringDocument with an `id` field.
    if (pasteResponse && typeof pasteResponse === "object" && typeof pasteResponse["id"] === "string") {
      jdDocumentId = pasteResponse["id"];
    }
  } catch (err) {
    // Re-throw if the paste itself failed; do not proceed with a stale JD.
    throw err;
  }

  // Retrieve the CV document ID stored after the most recent CV upload.
  let cvDocumentId: string | null = null;
  try {
    const stored = typeof window !== "undefined" ? window.sessionStorage.getItem("tailoring_cv_document_id") : null;
    if (stored) cvDocumentId = stored;
  } catch {
    // sessionStorage unavailable — will fall back to backend latest
  }

  // Build the analyze payload with explicit document IDs when available.
  // The backend uses these IDs (ownership-verified) instead of get_latest_*.
  const analyzePayload: Record<string, unknown> = {
    include_suggestions: input.includeSuggestions ?? true,
  };
  if (jdDocumentId) analyzePayload["jd_document_id"] = jdDocumentId;
  if (cvDocumentId) analyzePayload["cv_document_id"] = cvDocumentId;

  const result = await tryApiRoutes<TailoringResult>(
    [{ path: "/api/v1/tailoring/analyze", method: "POST", body: analyzePayload }],
    "Unable to analyze this CV against the job description.",
  );

  // The backend returns TailoringAnalysisRead which has a different shape:
  //   { id, jd_analysis, match_result, recommendations, error, ... }
  // Map it to the UI's TailoringResult shape here.
  const raw = result as unknown as Record<string, unknown>;

  if (raw["match_result"] && typeof raw["match_result"] === "object") {
    const mr = raw["match_result"] as Record<string, unknown>;
    const matchingSkills = Array.isArray(mr["matching_skills"]) ? (mr["matching_skills"] as Array<Record<string, unknown>>) : [];
    const missingReqs = Array.isArray(mr["missing_requirements"]) ? (mr["missing_requirements"] as Array<Record<string, unknown>>) : [];
    const totalItems = matchingSkills.length + missingReqs.length;

    result.match_score = totalItems > 0
      ? Math.round((matchingSkills.length / totalItems) * 100)
      : 0;
    result.strengths = matchingSkills
      .slice(0, 5)
      .map((s) => String(s["skill"] ?? s["evidence"] ?? ""));
    result.gaps = missingReqs
      .slice(0, 5)
      .map((r) => String(r["requirement"] ?? ""));
  }

  if (raw["recommendations"] && typeof raw["recommendations"] === "object") {
    const recs = raw["recommendations"] as Record<string, unknown>;
    result.summary = String(recs["tailoring_summary"] ?? "");
  }

  if (!result.summary && raw["jd_analysis"] && typeof raw["jd_analysis"] === "object") {
    const jd = raw["jd_analysis"] as Record<string, unknown>;
    result.summary = String(jd["summary"] ?? "");
  }

  if (!result.summary) {
    const text = normalizeTextPayload(result);
    if (text) result.summary = text;
  }

  if (result.gaps === undefined) result.gaps = [];
  if (result.strengths === undefined) result.strengths = [];

  return result;
}

// Extended TailoringResult to carry the structured CV response
export type TailoredCVSection = {
  heading: string;
  type: string;
  content?: string;
  items?: unknown[];
  source?: string;
};

export type TailoredCVRead = {
  id: string;
  user_id: string;
  analysis_id: string | null;
  version_number: number;
  status: string;
  content: {
    sections: TailoredCVSection[];
    generation_notes?: string;
    edit_summary?: string;
    validation?: {
      is_valid: boolean;
      skipped?: boolean;
      unsupported_claims: Array<{
        section: string;
        section_index: number;
        item_index?: number;
        claim: string;
        classification: string;
        detail: string;
      }>;
      warnings: Array<{ section: string; claim: string; classification: string; detail: string }>;
      findings: unknown[];
      validation_summary: string;
    };
    comparison?: unknown[];
  };
  edit_type: string;
  edit_request?: string | null;
  change_summary?: string | null;
  created_at: string;
};

export async function generateTailoredCv(input: {
  jobDescription: string;
  cvText?: string;
  candidateId?: string;
  jobTitle?: string;
  companyName?: string;
}): Promise<TailoredCVRead> {
  // The backend POST /tailoring/cv/generate returns TailoredCVRead (HTTP 201).
  // It uses the user's latest uploaded CV and JD — no body fields needed.
  const result = await tryApiRoutes<TailoredCVRead>(
    [{ path: "/api/v1/tailoring/cv/generate", method: "POST", body: {} }],
    "Unable to generate the tailored CV.",
  );
  return result;
}

export async function generateCoverLetterForJob(input: {
  jobId?: string;
  jobDescription?: string;
  role?: string;
  company?: string;
  candidateId?: string;
  candidateProfile?: Record<string, unknown> | null;
}): Promise<CoverLetterResult> {
  const payload: Record<string, unknown> = {
    job_id: input.jobId,
    role: input.role,
    company: input.company,
    job_description: input.jobDescription,
    jd: input.jobDescription,
    candidate_id: input.candidateId,
    user_id: input.candidateId,
  };

  if (input.candidateProfile && typeof input.candidateProfile === "object") {
    payload["candidate_profile"] = input.candidateProfile;
    payload["profile"] = input.candidateProfile;
  }

  const result = await tryApiRoutes<CoverLetterResult>(
    [
      { path: "/api/v1/cover-letter/generate", method: "POST", body: payload },
      { path: "/api/v1/cover-letters/generate", method: "POST", body: payload },
      { path: "/api/v1/cover_letter/generate", method: "POST", body: payload },
      { path: "/api/v1/resume/cover-letter", method: "POST", body: payload },
      { path: "/api/v1/applications/cover-letter", method: "POST", body: payload },
    ],
    "Unable to generate a cover letter for this role.",
  );

  const text =
    normalizeTextPayload(result) ||
    result.cover_letter ||
    result.letter ||
    result.content ||
    result.text;
  if (text && !result.cover_letter) {
    result.cover_letter = text;
  }
  if (text && !result.content) {
    result.content = text;
  }
  return result;
}

export async function buildApplicationPackage(input: {
  jobId?: string;
  cvText?: string;
  coverLetterText?: string;
  supportingDocuments?: string[];
  includeQualifications?: boolean;
  includeCertifications?: boolean;
}): Promise<ApplicationPackageResult> {
  const payload: Record<string, unknown> = {
    job_id: input.jobId,
    cv_text: input.cvText,
    cover_letter_text: input.coverLetterText,
    supporting_documents: input.supportingDocuments ?? [],
    include_qualifications: Boolean(input.includeQualifications ?? true),
    include_certifications: Boolean(input.includeCertifications ?? true),
  };

  const result = await tryApiRoutes<ApplicationPackageResult>(
    [
      { path: "/api/v1/applications/package", method: "POST", body: payload },
      { path: "/api/v1/application-packages", method: "POST", body: payload },
      { path: "/api/v1/packages/build", method: "POST", body: payload },
      { path: "/api/v1/applications/build-package", method: "POST", body: payload },
    ],
    "Unable to build the application package.",
  );

  const text =
    normalizeTextPayload(result) ||
    result.package ||
    result.content ||
    result.text ||
    result.message;
  if (text && !result.content) {
    result.content = text;
  }
  if (text && !result.package) {
    result.package = text;
  }
  return result;
}

export function downloadGeneratedText(filename: string, content: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content || ""], { type: "text/plain;charset=utf-8" });
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.URL.revokeObjectURL(url);
}

/**
 * Download a tailored CV as DOCX or PDF via an authenticated request.
 *
 * Uses `fetch` with the Supabase access token so the binary response is
 * streamed and saved locally without exposing the URL publicly.
 */
export async function downloadTailoredCvFile(
  cvId: string,
  format: "docx" | "pdf",
): Promise<void> {
  const { API_BASE_URL } = await import("./api");
  const { getCurrentAccessToken } = await import("./supabase");

  const token = await getCurrentAccessToken();
  const headers: Record<string, string> = { Accept: "*/*" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const url = `${API_BASE_URL}/api/v1/tailoring/cv/${encodeURIComponent(cvId)}/export/${format}`;
  const response = await fetch(url, { headers });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new ApiError(
      text || `Failed to download the tailored CV (${response.status}).`,
      response.status,
    );
  }

  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = `tailored-cv.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.URL.revokeObjectURL(objectUrl);
}

/**
 * Save candidate-edited CV sections as a new version via the visual-edit endpoint.
 *
 * POST /api/v1/tailoring/cv/{cvId}/visual-edit with SaveCVContentRequest body.
 * Returns the new TailoredCVRead (HTTP 201) or an error.
 */
export async function saveVisualCvEdit(
  cvId: string,
  sections: TailoredCVSection[],
): Promise<TailoredCVRead> {
  return apiRequest<TailoredCVRead>(
    `/api/v1/tailoring/cv/${encodeURIComponent(cvId)}/visual-edit`,
    { method: "POST", body: { sections } },
  );
}

/**
 * Explicitly re-run factual validation on an existing CV version.
 *
 * POST /api/v1/tailoring/cv/{cvId}/revalidate — updates the validation record
 * in place (no new version created) and returns the updated TailoredCVRead.
 */
export async function revalidateCv(cvId: string): Promise<TailoredCVRead> {
  return apiRequest<TailoredCVRead>(
    `/api/v1/tailoring/cv/${encodeURIComponent(cvId)}/revalidate`,
    { method: "POST" },
  );
}

/**
 * Fetch the user's latest tailored CV.
 *
 * GET /api/v1/tailoring/cv/tailored/latest — returns null if none exists
 * (HTTP 404), throws on other errors.
 */
export async function fetchLatestTailoredCv(): Promise<TailoredCVRead | null> {
  try {
    return await apiRequest<TailoredCVRead>("/api/v1/tailoring/cv/tailored/latest");
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/**
 * Build an ordered application PDF package.
 *
 * POST /api/v1/tailoring/application-package/build (multipart/form-data)
 * Returns a Blob (binary PDF).
 */
export async function buildOrderedApplicationPackage(
  formData: FormData,
): Promise<{ blob: Blob; filename: string }> {
  const { API_BASE_URL } = await import("./api");
  const { getCurrentAccessToken } = await import("./supabase");

  const token = await getCurrentAccessToken();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const response = await fetch(
    `${API_BASE_URL}/api/v1/tailoring/application-package/build`,
    { method: "POST", headers, body: formData },
  );

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    let detail = text;
    try {
      const json = JSON.parse(text) as { detail?: string };
      if (json.detail) detail = json.detail;
    } catch {
      // keep raw text
    }
    throw new ApiError(
      detail || `Failed to build application package (${response.status}).`,
      response.status,
    );
  }

  const blob = await response.blob();

  // Extract filename from Content-Disposition header.
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filenameMatch = /filename="([^"]+)"/.exec(disposition);
  const filename = filenameMatch ? filenameMatch[1] : "Application_Package.pdf";

  return { blob, filename };
}
