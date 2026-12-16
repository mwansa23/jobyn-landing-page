import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Sparkles,
  TrendingUp,
  X,
  Building2,
  Shield,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { VacancyDetailSheet } from "@/components/VacancyDetailSheet";
import { fetchUserMatches, type MatchResultRead } from "@/lib/applications";

export const Route = createFileRoute("/matches")({
  head: () => ({
    meta: [
      { title: "Job Matches — Jobyn AI" },
      {
        name: "description",
        content:
          "AI-ranked job matches with explanations: matching skills, missing skills, and why each role fits your CV.",
      },
      { property: "og:title", content: "Job Matches — Jobyn AI" },
      {
        property: "og:description",
        content: "See personalized job matches with AI explanations for each recommendation.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MatchesPage,
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseScore(raw: string | null): number | null {
  if (raw === null || raw === undefined) return null;
  const n = parseFloat(raw);
  if (isNaN(n)) return null;
  return n <= 1 ? Math.round(n * 100) : Math.round(n);
}

// ── Skeleton card ─────────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <Card className="overflow-hidden border-border/70 p-6 sm:p-8">
      <div className="flex items-start gap-4">
        <Skeleton className="h-12 w-12 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <Skeleton className="h-7 w-24 rounded-full" />
      </div>
      <Skeleton className="mt-5 h-1.5 w-full" />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-full" />
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-full" />
        </div>
      </div>
    </Card>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

function MatchesPage() {
  const navigate = useNavigate();
  const [matches, setMatches] = useState<MatchResultRead[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "error" | "empty" | "success">(
    "loading",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const loadMatches = useCallback(async () => {
    setLoadState("loading");
    setMatches([]);
    setErrorMessage(null);
    try {
      const response = await fetchUserMatches({ limit: 50 });
      setMatches(response.items);
      setLoadState(response.items.length > 0 ? "success" : "empty");
    } catch (err) {
      setLoadState("error");
      setErrorMessage(
        err instanceof Error ? err.message : "Unable to load matches. Please try again.",
      );
    }
  }, []);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="flex-1">
        <section className="border-b border-border/60 bg-gradient-to-b from-primary/[0.04] to-background">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
            <div className="flex items-center gap-2 text-sm font-medium text-primary">
              <Sparkles className="h-4 w-4" /> AI Job Matching
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
              Roles hand-picked for your profile
            </h1>
            <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
              Each match is scored and explained. See exactly which skills line up — and which ones
              would take you to the next level.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          {/* ── Loading state ───────────────────────────────────────────── */}
          {loadState === "loading" && (
            <div className="grid gap-6">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          )}

          {/* ── Error state ─────────────────────────────────────────────── */}
          {loadState === "error" && (
            <div className="flex flex-col items-center gap-4 py-16">
              <Alert variant="destructive" className="max-w-lg">
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
              <Button
                variant="outline"
                onClick={() => void loadMatches()}
              >
                Try again
              </Button>
            </div>
          )}

          {/* ── Empty state ─────────────────────────────────────────────── */}
          {loadState === "empty" && (
            <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
              <Sparkles className="h-12 w-12 text-muted-foreground/40" />
              <p className="text-lg font-medium text-foreground">No matches yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Your personalised job matches will appear here once the AI matching process has run.
                Upload your CV and check back soon.
              </p>
            </div>
          )}

          {/* ── Match cards ─────────────────────────────────────────────── */}
          {loadState === "success" && (
            <>
              <div className="grid gap-6">
                {matches.map((match) => {
                  const score = parseScore(match.match_score);
                  const matchedSkills = match.matched_skills?.slice(0, 5) ?? [];
                  const missingSkills = match.missing_skills?.slice(0, 5) ?? [];

                  return (
                    <Card
                      key={match.job_id}
                      className="overflow-hidden border-border/70 p-6 transition-all hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5 sm:p-8 cursor-pointer"
                      onClick={() => setSelectedJobId(match.job_id)}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-4">
                          <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary">
                            <Building2 className="h-6 w-6" />
                          </div>
                          <div>
                            {/* Vacancy identity — populated from the backend's eagerly
                                loaded job relationship.  Rendered only when present;
                                never fabricated if the backend returns null. */}
                            {match.job_title ? (
                              <p className="text-sm font-semibold text-foreground leading-snug">
                                {match.job_title}
                              </p>
                            ) : (
                              <p className="text-sm text-muted-foreground italic">
                                Vacancy details unavailable
                              </p>
                            )}
                            {match.company_name && (
                              <p className="text-xs font-medium text-primary mt-0.5">
                                {match.company_name}
                              </p>
                            )}
                            {match.job_location && (
                              <p className="text-xs text-muted-foreground mt-0.5">
                                {match.job_location}
                              </p>
                            )}
                            {match.matcher_type && (
                              <Badge
                                variant="outline"
                                className="mt-1.5 rounded-full border-primary/30 bg-primary/5 px-2.5 py-0.5 text-xs font-medium text-primary"
                              >
                                {match.matcher_type === "ai"
                                  ? "AI"
                                  : match.matcher_type === "deterministic"
                                    ? "Deterministic"
                                    : match.matcher_type}
                              </Badge>
                            )}
                          </div>
                        </div>

                        {score !== null && (
                          <div className="flex items-center gap-1 rounded-full bg-[color:var(--emerald-soft)] px-3 py-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                            <TrendingUp className="h-3.5 w-3.5" /> {score}% match
                          </div>
                        )}
                      </div>

                      {score !== null && <Progress value={score} className="mt-5 h-1.5" />}

                      {/* Why this job? */}
                      {match.summary && (
                        <div className="mt-6 rounded-xl border border-primary/15 bg-gradient-to-br from-primary/[0.04] to-[color:var(--emerald-soft)]/40 p-4">
                          <div className="flex items-start gap-3">
                            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                              <Sparkles className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                                Why this job?
                              </p>
                              <p className="mt-1 text-sm text-foreground">{match.summary}</p>
                            </div>
                          </div>
                        </div>
                      )}

                      {(matchedSkills.length > 0 || missingSkills.length > 0) && (
                        <div className="mt-5 grid gap-4 sm:grid-cols-2">
                          {matchedSkills.length > 0 && (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                Matching skills
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {matchedSkills.map((s) => (
                                  <Badge
                                    key={s}
                                    className="rounded-full bg-[color:var(--emerald-soft)] px-2.5 py-0.5 text-xs font-medium text-emerald-700 hover:bg-[color:var(--emerald-soft)] dark:text-emerald-300"
                                  >
                                    <Check className="mr-1 h-3 w-3" /> {s}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}
                          {missingSkills.length > 0 && (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                Skills to grow
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {missingSkills.map((s) => (
                                  <Badge
                                    key={s}
                                    variant="outline"
                                    className="rounded-full border-amber-500/40 bg-amber-500/5 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300"
                                  >
                                    <X className="mr-1 h-3 w-3" /> {s}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="mt-6 flex flex-wrap gap-3">
                        <Button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedJobId(match.job_id);
                          }}
                        >
                          View details
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>

              <div className="mt-10 flex items-start gap-3 rounded-xl border border-border/70 bg-surface/60 p-5 text-sm text-muted-foreground">
                <Shield className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <p>
                  Matches are AI-generated from your CV and public job data. We recommend a quick
                  human review before applying to any role.
                </p>
              </div>
            </>
          )}

          {/* ── Vacancy detail drawer ────────────────────────────────────── */}
          <VacancyDetailSheet
            jobId={selectedJobId}
            onClose={() => setSelectedJobId(null)}
            onTailorCV={(jobId) => {
              void navigate({ href: `/cv-tailoring?jobId=${encodeURIComponent(jobId)}` });
            }}
            onTailorCoverLetter={(jobId) => {
              void navigate({ href: `/cover-letter?jobId=${encodeURIComponent(jobId)}` });
            }}
            matchResult={matches.find((m) => m.job_id === selectedJobId)}
          />
        </section>
      </main>
      <Footer />
    </div>
  );
}
