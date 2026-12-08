import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Briefcase,
  FileSpreadsheet,
  Layers3,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { isAuthenticated } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { getAdminMe } from "@/lib/admin-csv";
import { fetchPlatformStats, type PlatformStats } from "@/lib/admin";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin Portal — Jobyn AI" },
      {
        name: "description",
        content: "Manage jobs, candidates, and applications via the live backend data.",
      },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (!(await isAuthenticated())) {
          setLoading(false);
          return;
        }
        let me;
        try {
          me = await getAdminMe();
        } catch (err) {
          if (err instanceof ApiError && err.status === 403) {
            setSignedIn(true);
            setIsAdmin(false);
            setLoading(false);
            return;
          }
          throw err;
        }
        if (me.role !== "admin") {
          setSignedIn(true);
          setIsAdmin(false);
          setLoading(false);
          return;
        }
        setSignedIn(true);
        setIsAdmin(true);
        const statsData = await fetchPlatformStats();
        if (!active) return;
        setStats(statsData);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Unable to load admin data.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!loading && !signedIn) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Navbar />
        <main className="flex-1">
          <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
            <Alert variant="destructive">
              <ShieldCheck className="h-4 w-4" />
              <AlertTitle>Administrator access required</AlertTitle>
              <AlertDescription>
                Sign in to view the admin dashboard.
                <Link to="/auth" className="ml-2 font-medium text-primary underline">
                  Go to sign in
                </Link>
              </AlertDescription>
            </Alert>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  if (!loading && signedIn && !isAdmin) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Navbar />
        <main className="flex-1">
          <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
            <Alert variant="destructive">
              <ShieldAlert className="h-4 w-4" />
              <AlertTitle>Access denied</AlertTitle>
              <AlertDescription>
                You do not have administrator access to this page.
              </AlertDescription>
            </Alert>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="flex-1">
        <section className="border-b border-border/60 bg-gradient-to-b from-primary/[0.04] to-background">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-sm font-medium text-primary">Admin portal</p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  Platform overview
                </h1>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link to="/admin/jobs">
                  <Button>
                    <Briefcase className="mr-2 h-4 w-4" /> Vacancy management
                  </Button>
                </Link>
                <Link to="/admin/vacancies">
                  <Button>
                    <ArrowUpRight className="mr-2 h-4 w-4" /> Vacancy import
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          {error && (
            <Alert variant="destructive">
              <AlertTitle>Could not load the admin dashboard</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">Total users</p>
                <Users className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-3 text-3xl font-semibold text-foreground">
                {loading ? "…" : (stats?.total_users ?? "—")}
              </p>
              {!loading && stats && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {stats.active_users} active · {stats.admin_users} admin
                </p>
              )}
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">Jobs</p>
                <Briefcase className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-3 text-3xl font-semibold text-foreground">
                {loading ? "…" : (stats?.total_jobs ?? "—")}
              </p>
              {!loading && stats && (
                <p className="mt-1 text-xs text-muted-foreground">{stats.active_jobs} active</p>
              )}
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">Applications</p>
                <Layers3 className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-3 text-3xl font-semibold text-foreground">
                {loading ? "…" : (stats?.total_applications ?? "—")}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">CV tailoring sessions</p>
                <FileSpreadsheet className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-3 text-3xl font-semibold text-foreground">
                {loading ? "…" : (stats?.cv_tailoring_sessions ?? "—")}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">Tailored CVs generated</p>
                <FileSpreadsheet className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-3 text-3xl font-semibold text-foreground">
                {loading ? "…" : (stats?.tailored_cvs_generated ?? "—")}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">CSV imports</p>
                <FileSpreadsheet className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-3 text-3xl font-semibold text-foreground">
                {loading ? "…" : (stats?.csv_imports_total ?? "—")}
              </p>
            </Card>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
