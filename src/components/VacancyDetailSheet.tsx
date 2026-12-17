import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  Building2,
  Calendar,
  Check,
  Clock,
  DollarSign,
  FileText,
  Loader2,
  MapPin,
  RefreshCw,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import {
  createApplication,
  fetchJobById,
  type JobRead,
  type MatchResultRead,
} from "@/lib/applications";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface VacancyDetailSheetProps {
  /** Non-null = drawer open and fetches that job; null = drawer closed. */
  jobId: string | null;
  /** Called when the user dismisses the drawer. */
  onClose: () => void;
  /** Called with the current jobId when "Tailor my CV" is clicked. */
  onTailorCV: (jobId: string) => void;
  /** Called with the current jobId when "Generate cover letter" is clicked. */
  onTailorCoverLetter: (jobId: string) => void;
  /**
   * Optional match context from the Matches page.
   * When present, a match score / skills section is rendered at the top.
   */
  matchResult?: MatchResultRead;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatEnumLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatDateRelative(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (isNaN(date.getTime())) return null;
  const now = Date.now();
  const diff = now - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days < 1) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function formatDateAbsolute(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function formatSalary(
  min: string | null,
  max: string | null,
  currency: string,
): string | null {
  const hasMin = min !== null && min !== undefined && min !== "";
  const hasMax = max !== null && max !== undefined && max !== "";
  if (!hasMin && !hasMax) return null;
  const symbol = currency === "USD" ? "$" : currency === "GBP" ? "£" : currency === "EUR" ? "€" : `${currency} `;
  const fmt = (val: string) => {
    const n = parseFloat(val);
    if (isNaN(n)) return val;
    if (n >= 1000) return `${symbol}${(n / 1000).toFixed(0)}k`;
    return `${symbol}${n.toFixed(0)}`;
  };
  if (hasMin && hasMax) return `${fmt(min!)} – ${fmt(max!)}`;
  if (hasMin) return `From ${fmt(min!)}`;
  return `Up to ${fmt(max!)}`;
}

function matchScoreNumber(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const n = parseFloat(raw);
  if (isNaN(n)) return null;
  // Scores may be 0–1 (fractional) or 0–100 (percentage)
  return n <= 1 ? Math.round(n * 100) : Math.round(n);
}

// ─── Loading skeleton ─────────────────────────────────────────────────────────

function LoadingSkeleton() {
  return (
    <div className="space-y-5 p-6" aria-label="Loading vacancy details">
      <div className="flex items-start gap-4">
        <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
      <Separator />
      <div className="space-y-2">
        <Skeleton className="h-4 w-1/4" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-5/6" />
      </div>
      <div className="flex gap-2 pt-2">
        <Skeleton className="h-9 flex-1" />
        <Skeleton className="h-9 flex-1" />
      </div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

type FetchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "success"; job: JobRead };

export function VacancyDetailSheet({
  jobId,
  onClose,
  onTailorCV,
  onTailorCoverLetter,
  matchResult,
}: VacancyDetailSheetProps) {
  const [fetchState, setFetchState] = useState<FetchState>({ status: "idle" });

  // Load (or reload) whenever jobId changes to a non-null value.
  useEffect(() => {
    if (!jobId) {
      // Sheet is closing — reset so stale data never flashes on next open.
      setFetchState({ status: "idle" });
      return;
    }

    let cancelled = false;
    setFetchState({ status: "loading" });

    void (async () => {
      try {
        const job = await fetchJobById(jobId);
        if (cancelled) return;
        if (job === null) {
          setFetchState({ status: "not_found" });
        } else {
          setFetchState({ status: "success", job });
        }
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Unable to load vacancy details.";
        setFetchState({ status: "error", message });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [jobId]);

  const retry = () => {
    if (!jobId) return;
    // Re-trigger by cycling through "loading" explicitly.
    setFetchState({ status: "loading" });
    void (async () => {
      try {
        const job = await fetchJobById(jobId);
        if (job === null) {
          setFetchState({ status: "not_found" });
        } else {
          setFetchState({ status: "success", job });
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unable to load vacancy details.";
        setFetchState({ status: "error", message });
      }
    })();
  };

  const isOpen = jobId !== null;

  // ── Track-application state ────────────────────────────────────────────────
  // Reset when jobId changes so each new vacancy starts with a fresh button.
  const [tracking, setTracking] = useState(false);
  const [trackResult, setTrackResult] = useState<
    "idle" | "tracked" | "already_tracked" | "error"
  >("idle");

  // Reset tracking state whenever the selected vacancy changes.
  useEffect(() => {
    setTracking(false);
    setTrackResult("idle");
  }, [jobId]);

  const handleTrack = async () => {
    if (!jobId || tracking || trackResult === "tracked" || trackResult === "already_tracked") {
      return;
    }
    setTracking(true);
    try {
      await createApplication({ job_id: jobId });
      setTrackResult("tracked");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // UniqueConstraint violation — user is already tracking this vacancy.
        setTrackResult("already_tracked");
      } else {
        setTrackResult("error");
      }
    } finally {
      setTracking(false);
    }
  };

  // ── Match score data (only used when matchResult is provided) ──────────────
  const scoreNum = matchResult ? matchScoreNumber(matchResult.match_score) : null;
  const matchedSkills = matchResult?.matched_skills?.slice(0, 5) ?? [];
  const missingSkills = matchResult?.missing_skills?.slice(0, 5) ?? [];

  return (
    <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col p-0 sm:max-w-xl"
      >
        {/* ── Loading ────────────────────────────────────────────────────── */}
        {fetchState.status === "loading" && (
          <>
            <SheetHeader className="sr-only">
              <SheetTitle>Loading vacancy details</SheetTitle>
              <SheetDescription>Fetching vacancy information, please wait.</SheetDescription>
            </SheetHeader>
            <LoadingSkeleton />
          </>
        )}

        {/* ── Not found ──────────────────────────────────────────────────── */}
        {fetchState.status === "not_found" && (
          <>
            <SheetHeader className="sr-only">
              <SheetTitle>Vacancy not available</SheetTitle>
              <SheetDescription>This vacancy is no longer available.</SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
              <div className="grid h-14 w-14 place-items-center rounded-full bg-muted">
                <Briefcase className="h-7 w-7 text-muted-foreground" />
              </div>
              <p className="text-sm text-muted-foreground">
                This vacancy is no longer available.
              </p>
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        )}

        {/* ── Error ──────────────────────────────────────────────────────── */}
        {fetchState.status === "error" && (
          <>
            <SheetHeader className="sr-only">
              <SheetTitle>Error loading vacancy</SheetTitle>
              <SheetDescription>Unable to load vacancy details.</SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
              <Alert variant="destructive" className="max-w-sm">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Unable to load vacancy details.</AlertTitle>
                <AlertDescription className="text-xs text-muted-foreground">
                  {fetchState.message}
                </AlertDescription>
              </Alert>
              <Button
                variant="outline"
                size="sm"
                onClick={retry}
                aria-label="Retry loading vacancy details"
              >
                <RefreshCw className="mr-2 h-4 w-4" /> Try again
              </Button>
            </div>
          </>
        )}

        {/* ── Success ────────────────────────────────────────────────────── */}
        {fetchState.status === "success" && (() => {
          const { job } = fetchState;
          const salary = formatSalary(job.salary_min, job.salary_max, job.salary_currency);
          const employmentLabel = formatEnumLabel(job.employment_type);
          const experienceLabel = formatEnumLabel(job.experience_level);
          const datePosted = formatDateRelative(job.date_posted);
          const deadline = formatDateAbsolute(job.deadline);
          const showModerationBadge =
            job.moderation_status && job.moderation_status !== "approved";

          return (
            <>
              {/* Fixed header */}
              <SheetHeader className="border-b border-border/60 px-6 py-5">
                <div className="flex items-start gap-4">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Building2 className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1 pr-6">
                    <SheetTitle className="text-lg font-semibold leading-snug text-foreground">
                      {job.title}
                    </SheetTitle>
                    <SheetDescription className="mt-0.5 text-sm font-medium text-primary">
                      {job.company_name}
                    </SheetDescription>

                    {/* Meta row */}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {job.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" /> {job.location}
                        </span>
                      )}
                      {employmentLabel && (
                        <span className="flex items-center gap-1">
                          <Briefcase className="h-3.5 w-3.5" /> {employmentLabel}
                        </span>
                      )}
                      {experienceLabel && (
                        <span className="flex items-center gap-1">
                          <TrendingUp className="h-3.5 w-3.5" /> {experienceLabel}
                        </span>
                      )}
                      {salary && (
                        <span className="flex items-center gap-1">
                          <DollarSign className="h-3.5 w-3.5" /> {salary}
                        </span>
                      )}
                      {datePosted && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" /> {datePosted}
                        </span>
                      )}
                      {deadline && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" /> Deadline: {deadline}
                        </span>
                      )}
                    </div>

                    {showModerationBadge && (
                      <Badge
                        variant="outline"
                        className="mt-2 border-amber-500/40 bg-amber-500/5 text-xs text-amber-700 dark:text-amber-300"
                      >
                        {formatEnumLabel(job.moderation_status)}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Match score (only when matchResult provided) */}
                {matchResult && scoreNum !== null && (
                  <div className="mt-4 rounded-xl border border-primary/15 bg-gradient-to-br from-primary/[0.04] to-background p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        <Sparkles className="h-4 w-4 text-primary" /> Match score
                      </div>
                      <span className="text-sm font-bold text-primary">{scoreNum}%</span>
                    </div>
                    <Progress value={scoreNum} className="mt-2 h-1.5" />

                    {matchResult.summary && (
                      <p className="mt-2 text-xs text-muted-foreground">{matchResult.summary}</p>
                    )}

                    {(matchedSkills.length > 0 || missingSkills.length > 0) && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {matchedSkills.length > 0 && (
                          <div>
                            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                              Matching skills
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {matchedSkills.map((skill) => (
                                <Badge
                                  key={skill}
                                  className="rounded-full bg-[color:var(--emerald-soft)] px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-[color:var(--emerald-soft)] dark:text-emerald-300"
                                >
                                  <Check className="mr-1 h-3 w-3" /> {skill}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}
                        {missingSkills.length > 0 && (
                          <div>
                            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                              Skills to grow
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {missingSkills.map((skill) => (
                                <Badge
                                  key={skill}
                                  variant="outline"
                                  className="rounded-full border-amber-500/40 bg-amber-500/5 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300"
                                >
                                  <X className="mr-1 h-3 w-3" /> {skill}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </SheetHeader>

              {/* Scrollable body */}
              <ScrollArea className="flex-1">
                <div className="space-y-6 px-6 py-5">
                  {/* Description */}
                  <section aria-labelledby="vds-description-heading">
                    <h3
                      id="vds-description-heading"
                      className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      <FileText className="h-3.5 w-3.5" /> Description
                    </h3>
                    <div className="mt-3 rounded-xl border border-border/60 bg-muted/20 p-4">
                      {job.description ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                          {job.description}
                        </p>
                      ) : (
                        <p className="text-sm italic text-muted-foreground">
                          No description available.
                        </p>
                      )}
                    </div>
                  </section>

                  {/* Attribution */}
                  {job.attribution && (
                    <>
                      <Separator />
                      <p className="text-xs text-muted-foreground">{job.attribution}</p>
                    </>
                  )}

                  {/* Source + apply URL */}
                  {(job.source_name ?? job.apply_url) && (
                    <Separator />
                  )}

                  {job.source_name && (
                    <p className="text-xs text-muted-foreground">
                      Source:{" "}
                      <span className="font-medium text-foreground">{job.source_name}</span>
                    </p>
                  )}

                  {job.apply_url && job.apply_url.trim() !== "" && (
                    <a
                      href={job.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Apply externally for ${job.title} at ${job.company_name} (opens in new tab)`}
                      className={cn(
                        "inline-flex w-full items-center justify-center gap-2 rounded-md border border-border/70",
                        "bg-background px-4 py-2.5 text-sm font-medium text-foreground",
                        "transition-colors hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
                      )}
                    >
                      Apply externally <ArrowUpRight className="h-4 w-4 shrink-0" />
                    </a>
                  )}
                </div>
              </ScrollArea>

              {/* Fixed footer — action buttons */}
              <SheetFooter className="border-t border-border/60 px-6 py-4">
                <div className="flex w-full flex-col gap-3">
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button
                      className="flex-1"
                      onClick={() => onTailorCV(jobId!)}
                      aria-label={`Tailor my CV for ${job.title} at ${job.company_name}`}
                    >
                      <TrendingUp className="mr-2 h-4 w-4" /> Tailor my CV
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={() => onTailorCoverLetter(jobId!)}
                      aria-label={`Generate cover letter for ${job.title} at ${job.company_name}`}
                    >
                      <FileText className="mr-2 h-4 w-4" /> Generate cover letter
                    </Button>
                  </div>
                  {/* Track Application — creates an application record for this vacancy */}
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => void handleTrack()}
                    disabled={
                      tracking ||
                      trackResult === "tracked" ||
                      trackResult === "already_tracked"
                    }
                    aria-label={`Track application for ${job.title} at ${job.company_name}`}
                  >
                    {tracking ? (
                      <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Tracking…</>
                    ) : trackResult === "tracked" ? (
                      <><Check className="mr-2 h-4 w-4" /> Application tracked</>
                    ) : trackResult === "already_tracked" ? (
                      <><Check className="mr-2 h-4 w-4" /> Already tracking</>
                    ) : (
                      <><Briefcase className="mr-2 h-4 w-4" /> Track application</>
                    )}
                  </Button>
                  {trackResult === "already_tracked" && (
                    <p className="text-xs text-muted-foreground text-center">
                      You are already tracking an application for this vacancy.
                    </p>
                  )}
                  {trackResult === "error" && (
                    <p className="text-xs text-destructive text-center">
                      Unable to track application. Please try again.
                    </p>
                  )}
                </div>
              </SheetFooter>
            </>
          );
        })()}

        {/* ── Idle (sheet just mounted but not yet open) ─────────────────── */}
        {fetchState.status === "idle" && (
          <>
            <SheetHeader className="sr-only">
              <SheetTitle>Vacancy details</SheetTitle>
              <SheetDescription>Select a vacancy to view its details here.</SheetDescription>
            </SheetHeader>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
