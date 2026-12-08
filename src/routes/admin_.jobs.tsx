import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { isAuthenticated } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { getAdminMe } from "@/lib/admin-csv";
import {
  listAdminVacancies,
  updateAdminVacancy,
  deactivateAdminVacancy,
  restoreAdminVacancy,
  type AdminVacancy,
} from "@/lib/admin-vacancies";

export const Route = createFileRoute("/admin_/jobs")({
  head: () => ({
    meta: [
      { title: "Vacancy Management — Jobyn AI Admin" },
      { name: "description", content: "Edit, deactivate and restore vacancies." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminVacanciesManagementPage,
});

type Access = "checking" | "signed-out" | "forbidden" | "admin" | "error";

function AdminVacanciesManagementPage() {
  const [access, setAccess] = useState<Access>("checking");
  const [accessError, setAccessError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void isAuthenticated()
      .then((authenticated) => {
        if (!active) return;
        if (!authenticated) {
          setAccess("signed-out");
          return;
        }
        return getAdminMe()
          .then((me) => {
            if (active) setAccess(me.role === "admin" && me.is_active ? "admin" : "forbidden");
          })
          .catch((err: unknown) => {
            if (!active) return;
            if (err instanceof ApiError && err.status === 401) setAccess("signed-out");
            else if (err instanceof ApiError && err.status === 403) setAccess("forbidden");
            else {
              setAccessError(
                err instanceof Error ? err.message : "Could not verify your account.",
              );
              setAccess("error");
            }
          });
      })
      .catch(() => {
        if (active) {
          setAccessError("Could not check the current session.");
          setAccess("error");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="flex-1">
        <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
          <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-medium text-primary">Admin</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
                Vacancy Management
              </h1>
              <p className="mt-2 text-muted-foreground">
                Edit, deactivate and restore vacancy listings.
              </p>
            </div>
            <Link to="/admin/vacancies">
              <Button variant="outline" size="sm">
                <RefreshCw className="mr-2 h-4 w-4" /> CSV Import
              </Button>
            </Link>
          </div>

          {access === "checking" && <Skeleton className="h-64 w-full" />}
          {access === "signed-out" && (
            <Alert>
              <ShieldAlert className="h-4 w-4" />
              <AlertTitle>Please sign in</AlertTitle>
              <AlertDescription>
                Sign in with an administrator account to manage vacancies.{" "}
                <Link to="/auth" className="font-medium text-primary underline">
                  Sign in
                </Link>
              </AlertDescription>
            </Alert>
          )}
          {access === "forbidden" && (
            <Alert variant="destructive">
              <ShieldAlert className="h-4 w-4" />
              <AlertTitle>Administrator access required</AlertTitle>
              <AlertDescription>
                Your account does not have permission to manage vacancies.
              </AlertDescription>
            </Alert>
          )}
          {access === "error" && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Could not verify your account</AlertTitle>
              <AlertDescription>
                {accessError ?? "Please try again shortly."}
              </AlertDescription>
            </Alert>
          )}
          {access === "admin" && <VacancyManagementWorkspace />}
        </section>
      </main>
      <Footer />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main workspace
// ---------------------------------------------------------------------------

function VacancyManagementWorkspace() {
  const [vacancies, setVacancies] = useState<AdminVacancy[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [q, setQ] = useState("");
  const [filterActive, setFilterActive] = useState<boolean | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listKey, setListKey] = useState(0);

  const LIMIT = 20;

  const refresh = useCallback(() => setListKey((k) => k + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    listAdminVacancies({ q: q || undefined, is_active: filterActive, offset, limit: LIMIT })
      .then((res) => {
        if (!alive) return;
        setVacancies(res.items);
        setTotal(res.total);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "Could not load vacancies.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [q, filterActive, offset, listKey]);

  return (
    <div className="space-y-6">
      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            placeholder="Search title or company…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
            className="max-w-xs"
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={filterActive === undefined ? "default" : "outline"}
              onClick={() => { setFilterActive(undefined); setOffset(0); }}
            >
              All
            </Button>
            <Button
              size="sm"
              variant={filterActive === true ? "default" : "outline"}
              onClick={() => { setFilterActive(true); setOffset(0); }}
            >
              Active
            </Button>
            <Button
              size="sm"
              variant={filterActive === false ? "default" : "outline"}
              onClick={() => { setFilterActive(false); setOffset(0); }}
            >
              Inactive
            </Button>
          </div>
          <Button size="sm" variant="ghost" onClick={refresh} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <span className="ml-auto text-xs text-muted-foreground">
            {total} total
          </span>
        </div>
      </Card>

      {/* Error */}
      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Loading skeleton */}
      {loading && !vacancies && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      )}

      {/* List */}
      {vacancies && (
        <div className="space-y-3">
          {vacancies.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-12">
              No vacancies found.
            </p>
          )}
          {vacancies.map((vacancy) => (
            <VacancyRow key={vacancy.id} vacancy={vacancy} onChanged={refresh} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {vacancies && total > LIMIT && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Page {Math.floor(offset / LIMIT) + 1} of {Math.ceil(total / LIMIT)}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - LIMIT))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={offset + LIMIT >= total}
              onClick={() => setOffset((o) => o + LIMIT)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Individual vacancy row (read mode + edit mode)
// ---------------------------------------------------------------------------

type VacancyRowProps = {
  vacancy: AdminVacancy;
  onChanged: () => void;
};

function VacancyRow({ vacancy, onChanged }: VacancyRowProps) {
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowSuccess, setRowSuccess] = useState<string | null>(null);

  const handleDeactivate = async () => {
    setBusy(true);
    setRowError(null);
    setRowSuccess(null);
    try {
      await deactivateAdminVacancy(vacancy.id);
      setRowSuccess("Vacancy deactivated.");
      setConfirmDelete(false);
      onChanged();
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Could not deactivate vacancy.");
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    setRowError(null);
    setRowSuccess(null);
    try {
      await restoreAdminVacancy(vacancy.id);
      setRowSuccess("Vacancy restored.");
      onChanged();
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Could not restore vacancy.");
    } finally {
      setBusy(false);
    }
  };

  if (mode === "edit") {
    return (
      <EditForm
        vacancy={vacancy}
        onSaved={() => { setMode("view"); onChanged(); }}
        onCancel={() => setMode("view")}
      />
    );
  }

  return (
    <Card className={`p-4 ${!vacancy.is_active ? "opacity-60" : ""}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        {/* Logo + details */}
        <div className="flex gap-3">
          <CompanyLogo url={vacancy.company_logo_url} name={vacancy.company_name} />
          <div>
            <p className="font-semibold text-foreground leading-tight">{vacancy.title}</p>
            <p className="text-sm text-muted-foreground">{vacancy.company_name}</p>
            {vacancy.location && (
              <p className="text-xs text-muted-foreground">{vacancy.location}</p>
            )}
            <div className="mt-1 flex flex-wrap gap-1">
              {vacancy.employment_type && (
                <Badge variant="secondary" className="text-xs">{vacancy.employment_type}</Badge>
              )}
              {vacancy.category && (
                <Badge variant="outline" className="text-xs">{vacancy.category}</Badge>
              )}
              <Badge
                variant={vacancy.is_active ? "default" : "destructive"}
                className="text-xs"
              >
                {vacancy.is_active ? "Active" : "Inactive"}
              </Badge>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2">
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => { setMode("edit"); setRowError(null); setRowSuccess(null); }}
                aria-label="Edit vacancy"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>

              {vacancy.is_active && !confirmDelete && (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Deactivate vacancy"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}

              {confirmDelete && (
                <div className="flex items-center gap-1">
                  <span className="text-xs text-destructive">Deactivate?</span>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => void handleDeactivate()}
                  >
                    Yes
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmDelete(false)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}

              {!vacancy.is_active && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleRestore()}
                  aria-label="Restore vacancy"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span className="ml-1 text-xs">Restore</span>
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {rowError && (
        <p className="mt-2 text-xs text-destructive">{rowError}</p>
      )}
      {rowSuccess && (
        <p className="mt-2 flex items-center gap-1 text-xs text-emerald-600">
          <CheckCircle2 className="h-3.5 w-3.5" /> {rowSuccess}
        </p>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Inline edit form
// ---------------------------------------------------------------------------

type EditFormProps = {
  vacancy: AdminVacancy;
  onSaved: () => void;
  onCancel: () => void;
};

type EditFields = {
  title: string;
  company_name: string;
  description: string;
  location: string;
  employment_type: string;
  category: string;
  company_logo_url: string;
  external_url: string;
};

function EditForm({ vacancy, onSaved, onCancel }: EditFormProps) {
  const [fields, setFields] = useState<EditFields>({
    title: vacancy.title ?? "",
    company_name: vacancy.company_name ?? "",
    description: vacancy.description ?? "",
    location: vacancy.location ?? "",
    employment_type: vacancy.employment_type ?? "",
    category: vacancy.category ?? "",
    company_logo_url: vacancy.company_logo_url ?? "",
    external_url: vacancy.external_url ?? "",
  });
  const [logoError, setLogoError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const original = useRef<EditFields>({
    title: vacancy.title ?? "",
    company_name: vacancy.company_name ?? "",
    description: vacancy.description ?? "",
    location: vacancy.location ?? "",
    employment_type: vacancy.employment_type ?? "",
    category: vacancy.category ?? "",
    company_logo_url: vacancy.company_logo_url ?? "",
    external_url: vacancy.external_url ?? "",
  });

  const set = (key: keyof EditFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFields((prev) => ({ ...prev, [key]: e.target.value }));
    if (key === "company_logo_url") setLogoError(false);
  };

  const setEnumValue = (key: "employment_type" | "category", value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    if (fields.title.trim() === "") {
      setSaveError("Title is required.");
      setSaving(false);
      return;
    }
    if (fields.company_name.trim() === "") {
      setSaveError("Company is required.");
      setSaving(false);
      return;
    }
    // Build patch with only changed fields
    const patch: Record<string, unknown> = {};
    const keys = Object.keys(fields) as (keyof EditFields)[];
    for (const k of keys) {
      const newVal = fields[k].trim() === "" ? null : fields[k].trim();
      const oldVal = original.current[k].trim() === "" ? null : original.current[k].trim();
      if (newVal !== oldVal) {
        patch[k] = newVal;
      }
    }
    if (Object.keys(patch).length === 0) {
      onCancel();
      return;
    }
    try {
      await updateAdminVacancy(vacancy.id, patch);
      onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-4 border-primary/40">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
        <Pencil className="h-4 w-4 text-primary" /> Edit vacancy
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <LabelledInput label="Title *" value={fields.title} onChange={set("title")} />
        <LabelledInput label="Company *" value={fields.company_name} onChange={set("company_name")} />
        <LabelledInput label="Location" value={fields.location} onChange={set("location")} />
        <LabelledEnumSelect
          label="Employment type"
          value={fields.employment_type}
          options={EMPLOYMENT_TYPES}
          labels={EMPLOYMENT_TYPE_LABELS}
          onChange={(v) => setEnumValue("employment_type", v)}
        />
        <LabelledEnumSelect
          label="Category"
          value={fields.category}
          options={JOB_CATEGORIES}
          labels={CATEGORY_LABELS}
          onChange={(v) => setEnumValue("category", v)}
        />
        <LabelledInput label="Apply URL" value={fields.external_url} onChange={set("external_url")} />
        <div className="sm:col-span-2">
          <LabelledInput
            label="Company logo URL"
            value={fields.company_logo_url}
            onChange={set("company_logo_url")}
            placeholder="https://…"
          />
          {fields.company_logo_url && !logoError && (
            <div className="mt-2 flex items-center gap-2">
              <img
                src={fields.company_logo_url}
                alt="Logo preview"
                className="h-10 w-10 rounded object-contain border border-border"
                onError={() => setLogoError(true)}
              />
              <span className="text-xs text-muted-foreground">Logo preview</span>
            </div>
          )}
          {logoError && (
            <p className="mt-1 text-xs text-destructive">Could not load logo — URL may be invalid.</p>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-foreground mb-1">Description</label>
          <textarea
            value={fields.description}
            onChange={set("description")}
            rows={4}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
      </div>

      {saveError && (
        <Alert variant="destructive" className="mt-3">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{saveError}</AlertDescription>
        </Alert>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={() => void handleSave()} disabled={saving}>
          {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…</> : "Save changes"}
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

// Exact backend enum values (backend/models/enums.py).
const EMPLOYMENT_TYPES: readonly string[] = [
  "full_time",
  "part_time",
  "contract",
  "internship",
  "freelance",
];

const JOB_CATEGORIES: readonly string[] = [
  "accounting_finance",
  "administration",
  "agriculture",
  "business_management",
  "customer_service",
  "education",
  "engineering",
  "healthcare",
  "human_resources",
  "ict_technology",
  "legal",
  "marketing_communications",
  "ngo_development",
  "project_management",
  "research",
  "sales",
  "security",
  "skilled_trades",
  "internships_graduate",
  "other",
];

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  full_time: "Full time",
  part_time: "Part time",
  contract: "Contract",
  internship: "Internship",
  freelance: "Freelance",
};

const CATEGORY_LABELS: Record<string, string> = {
  accounting_finance: "Accounting & Finance",
  administration: "Administration",
  agriculture: "Agriculture",
  business_management: "Business & Management",
  customer_service: "Customer Service",
  education: "Education",
  engineering: "Engineering",
  healthcare: "Healthcare",
  human_resources: "Human Resources",
  ict_technology: "ICT & Technology",
  legal: "Legal",
  marketing_communications: "Marketing & Communications",
  ngo_development: "NGO & Development",
  project_management: "Project Management",
  research: "Research",
  sales: "Sales",
  security: "Security",
  skilled_trades: "Skilled Trades",
  internships_graduate: "Internships & Graduate",
  other: "Other",
};

// Sentinel for the "(none)" option; maps to an empty string in the edit state
// so the existing empty-string-to-null PATCH semantics apply.
const ENUM_NONE = "__none__";

function LabelledEnumSelect({
  label,
  value,
  options,
  labels,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  labels: Record<string, string>;
  onChange: (value: string) => void;
}) {
  const isKnown = value === "" || options.includes(value);
  return (
    <div>
      <label className="block text-xs font-medium text-foreground mb-1">{label}</label>
      <Select
        value={value === "" ? ENUM_NONE : value}
        onValueChange={(v) => onChange(v === ENUM_NONE ? "" : v)}
      >
        <SelectTrigger>
          <SelectValue placeholder="(none)" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ENUM_NONE}>(none)</SelectItem>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {labels[option] ?? option}
            </SelectItem>
          ))}
          {!isKnown && (
            <SelectItem value={value} disabled>
              {value} (unrecognised value)
            </SelectItem>
          )}
        </SelectContent>
      </Select>
    </div>
  );
}

function LabelledInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-foreground mb-1">{label}</label>
      <Input value={value} onChange={onChange} placeholder={placeholder} />
    </div>
  );
}

function CompanyLogo({ url, name }: { url: string | null; name: string }) {
  const [errored, setErrored] = useState(false);

  if (!url || errored) {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
        <Briefcase className="h-5 w-5" />
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={`${name} logo`}
      className="h-10 w-10 shrink-0 rounded object-contain border border-border"
      onError={() => setErrored(true)}
    />
  );
}
