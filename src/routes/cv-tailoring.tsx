import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Briefcase,
  BriefcaseBusiness,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ApiError, apiRequest } from "@/lib/api";
import {
  analyzeCvAgainstJobDescription,
  generateTailoredCv,
  downloadTailoredCvFile,
  revalidateCv,
  saveVisualCvEdit,
  fetchJobById,
  type JobRead,
  type TailoredCVRead,
  type TailoredCVSection,
} from "@/lib/applications";
import { storeResumeResult, uploadMultipartDocument } from "@/lib/resume";

export const Route = createFileRoute("/cv-tailoring")({
  // Declare the optional jobId search parameter so TanStack Router types it
  // correctly. Any non-string value (or absence) becomes undefined.
  validateSearch: (search: Record<string, unknown>) => ({
    jobId: typeof search["jobId"] === "string" && search["jobId"].trim()
      ? search["jobId"].trim()
      : undefined,
  }),
  head: () => ({
    meta: [
      { title: "CV Tailoring — Jobyn AI" },
      {
        name: "description",
        content:
          "Upload your CV and job description, then generate a tailored version built around the role's key requirements.",
      },
    ],
  }),
  component: CvTailoringPage,
});

// ── Types ─────────────────────────────────────────────────────────────────────

type AnalysisSummary = {
  summary: string;
  match_score: number;
  strengths: string[];
  gaps: string[];
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Strip the "Summary claim: '...'" / "Competency claim: '...'" prefix for display. */
function stripClaimPrefix(claim: string): string {
  return claim
    .replace(/^(?:Summary|Competency|Experience)\s+claim:\s*/i, "")
    .replace(/^'+|'+$/g, "")
    .trim();
}

// ── CV section renderer ───────────────────────────────────────────────────────

function CVSectionView({ section }: { section: TailoredCVSection }) {
  const sourceTag: Record<string, string> = {
    original: "Preserved",
    rewritten: "Tailored",
    candidate_confirmed: "Confirmed",
  };
  const sourceColour: Record<string, string> = {
    original: "text-muted-foreground bg-muted",
    rewritten: "text-primary bg-primary/10",
    candidate_confirmed: "text-amber-700 bg-amber-50",
  };
  const tag = section.source ? sourceTag[section.source] ?? section.source : null;
  const tagCls = section.source
    ? sourceColour[section.source] ?? "text-muted-foreground bg-muted"
    : "";

  return (
    <div className="mb-5">
      <div className="mb-1.5 flex items-baseline gap-2">
        {section.heading && (
          <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">
            {section.heading}
          </h3>
        )}
        {tag && (
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${tagCls}`}>
            {tag}
          </span>
        )}
      </div>
      <div className="border-b border-border/50 mb-2" />

      {section.type === "contact" && section.content && (
        <div className="space-y-0.5">
          {section.content.split("\n").map((line, i) =>
            line.trim() ? (
              <p key={i} className="text-sm text-foreground">
                {line}
              </p>
            ) : null,
          )}
        </div>
      )}

      {section.type === "summary" && section.content && (
        <p className="text-sm text-foreground leading-relaxed">{section.content}</p>
      )}

      {section.items && section.items.length > 0 && (
        <ul className="space-y-3">
          {section.items.map((item, idx) => {
            if (typeof item === "string") {
              return (
                <li key={idx} className="flex items-start gap-2 text-sm text-foreground">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                  {item}
                </li>
              );
            }
            if (item && typeof item === "object") {
              const entry = item as Record<string, unknown>;
              const title = String(
                entry["title"] ?? entry["role"] ?? entry["name"] ?? "",
              ).trim();
              const company = String(
                entry["company"] ?? entry["organisation"] ?? entry["institution"] ?? "",
              ).trim();
              const dates = String(entry["dates"] ?? entry["date"] ?? "").trim();
              const details = Array.isArray(entry["details"])
                ? (entry["details"] as unknown[])
                : Array.isArray(entry["bullets"])
                  ? (entry["bullets"] as unknown[])
                  : typeof entry["description"] === "string"
                    ? [entry["description"]]
                    : [];

              return (
                <li key={idx} className="text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="font-semibold text-foreground">{title}</span>
                    {dates && (
                      <span className="shrink-0 text-xs text-muted-foreground">{dates}</span>
                    )}
                  </div>
                  {company && (
                    <div className="text-xs text-muted-foreground mb-1">{company}</div>
                  )}
                  {details.length > 0 && (
                    <ul className="mt-1 space-y-0.5 pl-3">
                      {details.map((d, di) => (
                        <li key={di} className="flex items-start gap-2 text-foreground">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-muted-foreground" />
                          <span>{String(d)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            }
            return null;
          })}
        </ul>
      )}

      {!section.items?.length && section.type !== "contact" && section.type !== "summary" && section.content && (
        <p className="text-sm text-foreground leading-relaxed">{section.content}</p>
      )}
    </div>
  );
}

// ── Issue Resolution Panel ────────────────────────────────────────────────────

type IssueResolutionPanelProps = {
  cv: TailoredCVRead;
  revalidating: boolean;
  onRecheck: () => void;
  onJumpToSection: (sectionIndex: number, itemIndex?: number) => void;
};

function IssueResolutionPanel({
  cv,
  revalidating,
  onRecheck,
  onJumpToSection,
}: IssueResolutionPanelProps) {
  const validation = cv.content.validation;
  if (!validation) return null;

  if (validation.is_valid && !validation.skipped) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        {"All details are supported by your uploaded CV."}
      </div>
    );
  }

  if (validation.skipped) {
    return (
      <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Validation skipped — please regenerate or re-edit to run a check before downloading.
        </div>
      </div>
    );
  }

  const claims = validation.unsupported_claims ?? [];
  const warnings = validation.warnings ?? [];

  if (claims.length === 0 && warnings.length === 0) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        {"All details are supported by your uploaded CV."}
      </div>
    );
  }

  /** Map a raw detail string to a human-readable explanation. */
  function friendlyDetail(detail: string): string {
    const d = detail.toLowerCase();
    if (
      d.includes("not found in original") ||
      d.includes("no supporting evidence") ||
      d.includes("nowhere in the original cv")
    ) {
      return "We couldn't find this in your uploaded CV. If you performed this in a previous role, you can keep it or update the details.";
    }
    if (d.includes("different employer") || d.includes("attributed to")) {
      return "This experience may belong to a different role. You can correct the employer or remove it if it doesn't apply.";
    }
    return "You may want to check this detail before submitting your application.";
  }

  // Group unsupported claims by section name
  const grouped: Record<string, typeof claims> = {};
  for (const claim of claims) {
    const key = claim.section || "General";
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(claim);
  }

  return (
    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50/60 p-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          A few things to check ({claims.length})
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-7 gap-1 text-xs border-amber-300 text-amber-800 hover:bg-amber-100"
          onClick={onRecheck}
          disabled={revalidating}
        >
          {revalidating ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          Re-check details
        </Button>
      </div>

      {/* Claims grouped by section */}
      <div className="space-y-3">
        {Object.entries(grouped).map(([sectionName, sectionClaims]) => (
          <div key={sectionName}>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-amber-700">
              {sectionName}
            </p>
            <div className="space-y-2">
              {sectionClaims.map((c, i) => {
                const displayClaim = stripClaimPrefix(c.claim);
                const isExperience =
                  sectionName.toLowerCase().includes("experience") ||
                  c.section.toLowerCase().includes("experience");
                const isSummary =
                  sectionName.toLowerCase().includes("summary") ||
                  c.section.toLowerCase().includes("summary");
                const isCompetency =
                  sectionName.toLowerCase().includes("competenc") ||
                  c.section.toLowerCase().includes("competenc");

                return (
                  <div
                    key={i}
                    className="rounded border-l-2 border-amber-400 bg-white pl-3 pr-2 py-2"
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                        Worth reviewing
                      </span>
                    </div>
                    <p className="text-xs font-medium text-foreground">{displayClaim}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{friendlyDetail(c.detail)}</p>
                    <div className="mt-1.5">
                      {isExperience && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-amber-700 hover:bg-amber-50"
                          onClick={() => onJumpToSection(c.section_index, c.item_index)}
                        >
                          Edit this
                        </Button>
                      )}
                      {isSummary && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-amber-700 hover:bg-amber-50"
                          onClick={() => onJumpToSection(c.section_index)}
                        >
                          Review
                        </Button>
                      )}
                      {isCompetency && !isSummary && !isExperience && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-amber-700 hover:bg-amber-50"
                          onClick={() => onJumpToSection(c.section_index)}
                        >
                          Review
                        </Button>
                      )}
                      {!isExperience && !isSummary && !isCompetency && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-amber-700 hover:bg-amber-50"
                          onClick={() => onJumpToSection(c.section_index)}
                        >
                          Review
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {/* Warnings (experience to confirm) */}
        {warnings.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-amber-600">
              Experience to confirm ({warnings.length})
            </p>
            <ul className="space-y-1 pl-2">
              {warnings.map((w, i) => (
                <li key={i} className="flex items-start gap-1.5 text-xs text-amber-700">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  {stripClaimPrefix(w.claim)} — {friendlyDetail(w.detail)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Status badge ──────────────────────────────────────────────────────────────

function StatusBadge({
  cv,
  busy,
}: {
  cv: TailoredCVRead | null;
  busy: "analyze" | "generate" | "docx" | "pdf" | null;
}) {
  if (busy === "generate") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
        <Loader2 className="h-3 w-3 animate-spin" /> Writing your CV…
      </span>
    );
  }
  if (busy === "docx" || busy === "pdf") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
        <Loader2 className="h-3 w-3 animate-spin" /> Preparing download…
      </span>
    );
  }
  if (!cv) return null;

  const validation = cv.content.validation;
  if (!validation || (validation.is_valid && !validation.skipped)) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-700">
        <CheckCircle2 className="h-3 w-3" /> Ready to download
      </span>
    );
  }
  if (validation.skipped) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-700">
        <AlertTriangle className="h-3 w-3" /> Validation skipped
      </span>
    );
  }
  const issueCount = validation.unsupported_claims?.length ?? 0;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-700">
      <AlertCircle className="h-3 w-3" /> A few suggestions — {issueCount} item{issueCount !== 1 ? "s" : ""}
    </span>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function CvTailoringPage() {
  // ── Search param ───────────────────────────────────────────────────────
  const { jobId } = useSearch({ from: "/cv-tailoring" });

  // ── Vacancy context state ──────────────────────────────────────────────
  // Tracks the fetch lifecycle for the vacancy indicated by ?jobId.
  type VacancyState =
    | { status: "idle" }
    | { status: "loading" }
    | { status: "not_found" }
    | { status: "error"; message: string }
    | { status: "loaded"; job: JobRead };

  const [vacancyState, setVacancyState] = useState<VacancyState>({ status: "idle" });

  // Tracks which vacancy's description is currently in the jobDescription field.
  // - null  → description is user-authored (typed or cleared by user)
  // - jobId → description was imported from that specific vacancy and has not
  //            been manually edited since the import.
  //
  // Using a ref rather than state so the effect can read the current value
  // without it appearing in the dependency array (which would re-trigger the
  // fetch on every import click).
  const importedFromJobId = useRef<string | null>(null);

  // Fetch vacancy when jobId appears or changes; cancel on change/unmount.
  useEffect(() => {
    if (!jobId) {
      setVacancyState({ status: "idle" });
      // jobId removed: hide the banner and restore manual mode.
      // importedFromJobId.current is intentionally NOT reset here.
      // If the description was imported from a vacancy and the user has not
      // edited it, the ref must remain set so that when a new jobId later
      // arrives the guard below (`ref !== null && ref !== newJobId`) can still
      // detect and clear the stale imported content.
      // The ref is only cleared by: (a) the user editing the textarea, or
      // (b) the job-change guard after it clears the description.
      return;
    }

    // jobId changed to a new value.  If the description was imported from a
    // *different* vacancy and the user has not edited it, clear it so the
    // new vacancy's context is clean.
    if (
      importedFromJobId.current !== null &&
      importedFromJobId.current !== jobId
    ) {
      setJobDescription("");
      importedFromJobId.current = null;
    }

    let cancelled = false;
    setVacancyState({ status: "loading" });
    void (async () => {
      try {
        const job = await fetchJobById(jobId);
        if (cancelled) return;
        if (job === null) {
          setVacancyState({ status: "not_found" });
        } else {
          setVacancyState({ status: "loaded", job });
        }
      } catch (err) {
        if (cancelled) return;
        setVacancyState({
          status: "error",
          message: err instanceof ApiError ? err.message : "Unable to load vacancy details.",
        });
      }
    })();
    return () => { cancelled = true; };
  }, [jobId]);

  // ── Existing CV-tailoring state ────────────────────────────────────────
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [jobDescription, setJobDescription] = useState("");
  const [analysis, setAnalysis] = useState<AnalysisSummary | null>(null);
  const [generatedCv, setGeneratedCv] = useState<TailoredCVRead | null>(null);
  const [busy, setBusy] = useState<"analyze" | "generate" | "docx" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [editSections, setEditSections] = useState<TailoredCVSection[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [revalidating, setRevalidating] = useState(false);

  // Ref to the editor container for scrolling to a specific section
  const editorRef = useRef<HTMLDivElement>(null);

  const hasIssues =
    generatedCv?.content.validation?.is_valid === false &&
    !generatedCv.content.validation?.skipped &&
    (generatedCv.content.validation?.unsupported_claims?.length ?? 0) > 0;

  const issueCount = generatedCv?.content.validation?.unsupported_claims?.length ?? 0;

  const handleCvUpload = async (file: File) => {
    setCvFile(file);
    setError(null);
    setUploadProgress(0);
    try {
      const result = await uploadMultipartDocument(
        "/api/v1/tailoring/cv/upload",
        file,
        setUploadProgress,
      );
      storeResumeResult(result);
      const uploadResult = result as unknown as Record<string, unknown>;
      if (typeof uploadResult["id"] === "string") {
        try {
          window.sessionStorage.setItem("tailoring_cv_document_id", uploadResult["id"]);
        } catch {
          // sessionStorage unavailable
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to upload the CV.");
    }
  };

  const handleAnalyze = async () => {
    if (!jobDescription.trim()) {
      setError("Please paste or upload the job description.");
      return;
    }
    setBusy("analyze");
    setError(null);
    try {
      const result = await analyzeCvAgainstJobDescription({ jobDescription });
      setAnalysis({
        summary: result.summary ?? "",
        match_score: result.match_score ?? 0,
        strengths: result.strengths ?? [],
        gaps: result.gaps ?? [],
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to analyze the CV.");
    } finally {
      setBusy(null);
    }
  };

  const handleGenerate = async () => {
    if (!jobDescription.trim()) {
      setError("Please paste or upload the job description before generating.");
      return;
    }
    setBusy("generate");
    setError(null);
    try {
      const result = await generateTailoredCv({ jobDescription });
      setGeneratedCv(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to generate the tailored CV.");
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async (format: "docx" | "pdf") => {
    if (!generatedCv) return;
    setBusy(format);
    setError(null);
    try {
      await downloadTailoredCvFile(generatedCv.id, format);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : `Unable to download the CV as ${format.toUpperCase()}.`,
      );
    } finally {
      setBusy(null);
    }
  };

  // ── Editing handlers ────────────────────────────────────────────────────
  const handleEditToggle = () => {
    if (!generatedCv) return;
    setEditSections(JSON.parse(JSON.stringify(generatedCv.content.sections)));
    setIsEditing(true);
    setSaveMsg(null);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setEditSections([]);
    setSaveMsg(null);
  };

  const handleSaveEdit = async () => {
    if (!generatedCv) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const updated = await saveVisualCvEdit(generatedCv.id, editSections);
      setGeneratedCv(updated);
      setIsEditing(false);
      setEditSections([]);
      setSaveMsg({ type: "ok", text: `Saved as version ${updated.version_number}.` });
    } catch (err) {
      setSaveMsg({
        type: "err",
        text: err instanceof ApiError ? err.message : "Unable to save the CV.",
      });
    } finally {
      setSaving(false);
    }
  };

  // ── Re-check handler ────────────────────────────────────────────────────
  const handleRecheck = async () => {
    if (!generatedCv) return;
    setRevalidating(true);
    setError(null);
    try {
      const updated = await revalidateCv(generatedCv.id);
      setGeneratedCv(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to revalidate the CV.");
    } finally {
      setRevalidating(false);
    }
  };

  // ── Jump to section handler ─────────────────────────────────────────────
  const handleJumpToSection = (sectionIndex: number, _itemIndex?: number) => {
    if (!isEditing) {
      handleEditToggle();
    }
    // Scroll to section after a tick (edit mode render)
    setTimeout(() => {
      const container = editorRef.current;
      if (!container) return;
      const sections = container.querySelectorAll("[data-section-index]");
      const target = sections[sectionIndex] as HTMLElement | undefined;
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        target.style.outline = "2px solid #f59e0b";
        setTimeout(() => {
          target.style.outline = "";
        }, 2000);
      }
    }, 150);
  };

  const updateSectionContent = (idx: number, content: string) => {
    setEditSections((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], content };
      return next;
    });
  };

  const updateSectionItem = (secIdx: number, itemIdx: number, value: string) => {
    setEditSections((prev) => {
      const next = [...prev];
      const items = [...(next[secIdx].items ?? [])];
      items[itemIdx] = value;
      next[secIdx] = { ...next[secIdx], items };
      return next;
    });
  };

  const updateExperienceBullet = (
    secIdx: number,
    itemIdx: number,
    bulletIdx: number,
    value: string,
  ) => {
    setEditSections((prev) => {
      const next = [...prev];
      const items = [...(next[secIdx].items ?? [])];
      const item = { ...(items[itemIdx] as Record<string, unknown>) };
      const details = [...((item["details"] as unknown[]) || [])];
      details[bulletIdx] = value;
      item["details"] = details;
      items[itemIdx] = item;
      next[secIdx] = { ...next[secIdx], items };
      return next;
    });
  };

  const updateExperienceField = (
    secIdx: number,
    itemIdx: number,
    field: string,
    value: string,
  ) => {
    setEditSections((prev) => {
      const next = [...prev];
      const items = [...(next[secIdx].items ?? [])];
      const item = { ...(items[itemIdx] as Record<string, unknown>) };
      item[field] = value;
      items[itemIdx] = item;
      next[secIdx] = { ...next[secIdx], items };
      return next;
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="flex-1">
        {/* ── Hero ─────────────────────────────────────────────────── */}
        <section className="border-b border-border/60 bg-gradient-to-b from-primary/[0.04] to-background">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
            {jobId && (
              <Link
                to="/matches"
                className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                ← Back to Matches
              </Link>
            )}
            <div className="flex items-center gap-2 text-sm font-medium text-primary">
              <Sparkles className="h-4 w-4" /> CV Tailoring
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
              Match your experience to the role.
            </h1>
            <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
              Upload a CV, paste the job description, analyse the match, then generate and
              download a professionally formatted, ATS-friendly tailored CV.
            </p>
          </div>
        </section>

        {/* ── Two-panel layout ──────────────────────────────────────── */}
        <section className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-5 lg:gap-8 lg:px-8">

          {/* ── Left: inputs ──────────────────────────────────────── */}
          <Card className="p-6 lg:col-span-2">
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-foreground">
              <Upload className="h-4 w-4 text-primary" /> Inputs
            </div>

            <div className="mt-5 space-y-4">
              {/* ── Vacancy context banner ─────────────────────────── */}
              {/* Shown only when ?jobId is present in the URL.         */}
              {jobId && vacancyState.status === "loading" && (
                <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                  Loading vacancy details…
                </div>
              )}

              {jobId && vacancyState.status === "not_found" && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
                  <p className="font-medium">Vacancy not found.</p>
                  <p className="mt-0.5 text-xs text-amber-700">
                    The selected vacancy may no longer be active. Enter the job description manually below.
                  </p>
                </div>
              )}

              {jobId && vacancyState.status === "error" && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
                  <p className="font-medium">Unable to load vacancy.</p>
                  <p className="mt-0.5 text-xs">{vacancyState.message}</p>
                </div>
              )}

              {vacancyState.status === "loaded" && (
                <div className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground leading-snug">
                          {vacancyState.job.title}
                        </p>
                        <p className="text-xs text-primary font-medium">
                          {vacancyState.job.company_name}
                        </p>
                        {vacancyState.job.location && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {vacancyState.job.location}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Use vacancy description button — only shown when description exists */}
                  {vacancyState.job.description ? (
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          // Only pre-fill if the textarea is empty to avoid
                          // silently overwriting text the user has already entered.
                          if (!jobDescription.trim()) {
                            const desc = vacancyState.status === "loaded" ? vacancyState.job.description ?? "" : "";
                            setJobDescription(desc);
                            // Record that this text came from the current vacancy.
                            // The effect will clear it if the user switches to a
                            // different vacancy before editing the field.
                            importedFromJobId.current = jobId ?? null;
                          }
                        }}
                        disabled={!!jobDescription.trim()}
                        className="rounded-md border border-primary/40 bg-background px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-40"
                        title={
                          jobDescription.trim()
                            ? "Clear the job description field first to use the vacancy description"
                            : "Copy the vacancy description into the job description field"
                        }
                      >
                        Use this description
                      </button>
                      {jobDescription.trim() && (
                        <span className="text-xs text-muted-foreground">
                          (clear the description field first to use the vacancy's)
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">
                      This vacancy has no description. Enter the job description manually below.
                    </p>
                  )}
                </div>
              )}

              {/* CV upload */}
              <div>
                <Label htmlFor="cv-upload">Upload CV</Label>
                <Input
                  id="cv-upload"
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleCvUpload(file);
                  }}
                  className="mt-1.5"
                />
                {cvFile && (
                  <p className="mt-2 text-xs text-muted-foreground">{cvFile.name}</p>
                )}
                {uploadProgress > 0 && uploadProgress < 100 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Uploading… {uploadProgress}%
                  </p>
                )}
                {uploadProgress === 100 && (
                  <p className="mt-2 flex items-center gap-1 text-xs text-green-600">
                    <CheckCircle2 className="h-3 w-3" /> CV uploaded
                  </p>
                )}
              </div>

              {/* JD textarea */}
              <div>
                <Label htmlFor="jd">Job description</Label>
                <Textarea
                  id="jd"
                  value={jobDescription}
                  onChange={(event) => {
                    setJobDescription(event.target.value);
                    // Any manual keystroke relinquishes provenance — the user
                    // now owns this text, so a future vacancy change will not
                    // clear it unexpectedly.
                    importedFromJobId.current = null;
                  }}
                  placeholder="Paste the target role description here…"
                  className="mt-1.5 min-h-52"
                />
              </div>

              {/* Action buttons */}
              <div className="flex gap-3">
                <Button
                  onClick={() => void handleAnalyze()}
                  disabled={busy !== null}
                  className="flex-1"
                >
                  {busy === "analyze" ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Analyzing…</>
                  ) : (
                    <><BriefcaseBusiness className="mr-2 h-4 w-4" /> Analyse CV</>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => void handleGenerate()}
                  disabled={busy !== null}
                  className="flex-1"
                >
                  {busy === "generate" ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Writing…</>
                  ) : (
                    <><Wand2 className="mr-2 h-4 w-4" /> Tailor CV</>
                  )}
                </Button>
              </div>

              {/* Error */}
              {error && (
                <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}

              {/* Download section — always enabled once CV is generated */}
              {generatedCv && (
                <div className="pt-2">
                  {hasIssues && (
                    <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                      <p className="text-xs text-amber-800">
                        Your tailored CV is ready! We noticed a few details worth reviewing — your uploaded CV may not include every responsibility from your work history. Download now and update any details whenever you're ready.
                      </p>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      disabled={busy !== null}
                      onClick={() => void handleDownload("docx")}
                    >
                      {busy === "docx" ? (
                        <Loader2 className="mr-2 h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="mr-2 h-3 w-3" />
                      )}
                      Download DOCX
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      disabled={busy !== null}
                      onClick={() => void handleDownload("pdf")}
                    >
                      {busy === "pdf" ? (
                        <Loader2 className="mr-2 h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="mr-2 h-3 w-3" />
                      )}
                      Download PDF
                    </Button>
                  </div>
                  {hasIssues && (
                    <button
                      type="button"
                      className="mt-2 w-full text-center text-xs text-amber-700 underline underline-offset-2 hover:text-amber-900"
                      onClick={handleEditToggle}
                      disabled={busy !== null || isEditing}
                    >
                      Review suggestions
                    </button>
                  )}
                </div>
              )}
            </div>
          </Card>

          {/* ── Right: preview ────────────────────────────────────── */}
          <Card className="p-6 lg:col-span-3">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-foreground">
                <FileText className="h-4 w-4 text-primary" /> Preview
              </div>
              <div className="flex items-center gap-2">
                {/* Status badge */}
                <StatusBadge cv={generatedCv} busy={busy} />
                {generatedCv && (
                  <span className="text-xs text-muted-foreground">
                    v{generatedCv.version_number} ·{" "}
                    <span
                      className={
                        generatedCv.status === "accepted"
                          ? "text-green-600"
                          : generatedCv.status === "rejected"
                            ? "text-destructive"
                            : "text-amber-600"
                      }
                    >
                      {generatedCv.status}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Analysis panel */}
            {analysis && (
              <div className="mb-5 space-y-3 rounded-xl border border-border/70 bg-muted/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-foreground">Match score</span>
                  <span
                    className={`rounded-full px-2.5 py-1 text-sm font-semibold ${
                      analysis.match_score >= 70
                        ? "bg-green-100 text-green-700"
                        : analysis.match_score >= 45
                          ? "bg-amber-100 text-amber-700"
                          : "bg-destructive/10 text-destructive"
                    }`}
                  >
                    {analysis.match_score}%
                  </span>
                </div>
                {analysis.summary && (
                  <p className="text-sm text-muted-foreground">{analysis.summary}</p>
                )}
                {analysis.strengths.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-foreground">
                      Key strengths
                    </p>
                    <ul className="space-y-1">
                      {analysis.strengths.map((item) => (
                        <li key={item} className="flex items-start gap-2 text-sm text-muted-foreground">
                          <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {analysis.gaps.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-foreground">
                      Priority gaps
                    </p>
                    <ul className="space-y-1">
                      {analysis.gaps.map((item) => (
                        <li key={item} className="flex items-start gap-2 text-sm text-muted-foreground">
                          <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Issue Resolution Panel — shown when not in edit mode */}
            {generatedCv && !isEditing && (
              <IssueResolutionPanel
                cv={generatedCv}
                revalidating={revalidating}
                onRecheck={() => void handleRecheck()}
                onJumpToSection={handleJumpToSection}
              />
            )}

            {/* Save message */}
            {saveMsg && (
              <div
                className={`mb-4 rounded-lg border p-3 text-sm ${
                  saveMsg.type === "ok"
                    ? "border-green-200 bg-green-50 text-green-700"
                    : "border-destructive/40 bg-destructive/5 text-destructive"
                }`}
              >
                {saveMsg.text}
              </div>
            )}

            {/* Edit controls */}
            {generatedCv && !isEditing && (
              <div className="mb-4 flex gap-2">
                <Button variant="outline" size="sm" onClick={handleEditToggle} disabled={busy !== null}>
                  <FileText className="mr-2 h-3 w-3" /> Edit CV
                </Button>
              </div>
            )}

            {isEditing && (
              <div className="mb-4 flex gap-2">
                <Button size="sm" onClick={() => void handleSaveEdit()} disabled={saving}>
                  {saving ? (
                    <Loader2 className="mr-2 h-3 w-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="mr-2 h-3 w-3" />
                  )}
                  Save Changes
                </Button>
                <Button variant="outline" size="sm" onClick={handleCancelEdit} disabled={saving}>
                  Cancel
                </Button>
              </div>
            )}

            {/* Structured CV preview / editor */}
            {generatedCv ? (
              <div
                ref={editorRef}
                className="rounded-xl border border-border/70 bg-gradient-to-br from-background to-primary/[0.02] p-6"
              >
                {isEditing
                  ? editSections.map((section, idx) => (
                      <div key={idx} data-section-index={idx} className="mb-5">
                        <h3 className="text-sm font-bold uppercase tracking-wide text-foreground mb-1">
                          {section.heading || `Section ${idx + 1}`}
                        </h3>
                        <div className="border-b border-border/50 mb-2" />

                        {/* Editable contact */}
                        {section.type === "contact" && (
                          <Textarea
                            value={section.content ?? ""}
                            onChange={(e) => updateSectionContent(idx, e.target.value)}
                            className="min-h-20 text-sm"
                            rows={Math.max(2, (section.content ?? "").split("\n").length)}
                          />
                        )}

                        {/* Editable summary */}
                        {section.type === "summary" && (
                          <Textarea
                            value={section.content ?? ""}
                            onChange={(e) => updateSectionContent(idx, e.target.value)}
                            className="min-h-24 text-sm"
                          />
                        )}

                        {/* Editable list sections (skills, competencies, education, certifications) */}
                        {section.type !== "contact" &&
                          section.type !== "summary" &&
                          section.type !== "experience" &&
                          (section.items ?? []).map((item, itemIdx) =>
                            typeof item === "string" ? (
                              <div key={itemIdx} className="mb-2">
                                <Textarea
                                  value={item}
                                  onChange={(e) => updateSectionItem(idx, itemIdx, e.target.value)}
                                  className="min-h-10 text-sm"
                                  rows={2}
                                />
                              </div>
                            ) : null,
                          )}

                        {/* Fallback: other-type sections with content but no items (e.g. References "Available upon request.") */}
                        {section.type === "other" &&
                          !(section.items ?? []).length &&
                          (section.content ?? "") !== "" && (
                            <Textarea
                              value={section.content ?? ""}
                              onChange={(e) => updateSectionContent(idx, e.target.value)}
                              className="min-h-10 text-sm"
                              rows={Math.max(2, (section.content ?? "").split("\n").length)}
                            />
                          )}

                        {/* Editable experience entries */}
                        {section.type === "experience" &&
                          (section.items ?? []).map((item, itemIdx) => {
                            if (typeof item !== "object" || item === null) return null;
                            const entry = item as Record<string, unknown>;
                            const title = String(entry["title"] ?? entry["role"] ?? "");
                            const company = String(
                              entry["company"] ?? entry["organisation"] ?? "",
                            );
                            const dates = String(entry["dates"] ?? entry["date"] ?? "");
                            const details = Array.isArray(entry["details"])
                              ? (entry["details"] as string[])
                              : Array.isArray(entry["bullets"])
                                ? (entry["bullets"] as string[])
                                : [];
                            return (
                              <div
                                key={itemIdx}
                                data-item-index={itemIdx}
                                className="mb-4 rounded-lg border border-border/40 p-3"
                              >
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <Label className="text-xs">Job title</Label>
                                    <Input
                                      value={title}
                                      onChange={(e) =>
                                        updateExperienceField(idx, itemIdx, "title", e.target.value)
                                      }
                                      className="text-sm"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">Company</Label>
                                    <Input
                                      value={company}
                                      onChange={(e) =>
                                        updateExperienceField(
                                          idx,
                                          itemIdx,
                                          "company",
                                          e.target.value,
                                        )
                                      }
                                      className="text-sm"
                                    />
                                  </div>
                                </div>
                                <div className="mt-2">
                                  <Label className="text-xs">Dates</Label>
                                  <Input
                                    value={dates}
                                    onChange={(e) =>
                                      updateExperienceField(idx, itemIdx, "dates", e.target.value)
                                    }
                                    className="text-sm"
                                  />
                                </div>
                                {details.map((d, bulletIdx) => (
                                  <div key={bulletIdx} className="mt-2">
                                    <Label className="text-xs">Bullet {bulletIdx + 1}</Label>
                                    <Textarea
                                      value={d}
                                      onChange={(e) =>
                                        updateExperienceBullet(
                                          idx,
                                          itemIdx,
                                          bulletIdx,
                                          e.target.value,
                                        )
                                      }
                                      className="min-h-10 text-sm"
                                      rows={2}
                                    />
                                  </div>
                                ))}
                              </div>
                            );
                          })}
                      </div>
                    ))
                  : generatedCv.content.sections.map((section, idx) => (
                      <CVSectionView key={idx} section={section} />
                    ))}
                {generatedCv.content.generation_notes && !isEditing && (
                  <p className="mt-4 text-xs text-muted-foreground italic border-t border-border/40 pt-3">
                    {generatedCv.content.generation_notes}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border/70 bg-gradient-to-br from-background to-primary/[0.02] p-6 text-sm text-muted-foreground">
                Upload a CV, paste the job description, then click <strong>Tailor CV</strong> to
                generate a structured, downloadable tailored CV.
              </div>
            )}
          </Card>
        </section>
      </main>
      <Footer />
    </div>
  );
}
