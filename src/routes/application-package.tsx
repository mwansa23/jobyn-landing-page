import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileText,
  Image,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ApiError } from "@/lib/api";
import {
  buildOrderedApplicationPackage,
  fetchLatestTailoredCv,
  loadGeneratedArtifact,
} from "@/lib/applications";

export const Route = createFileRoute("/application-package")({
  head: () => ({
    meta: [
      { title: "Application Package Builder — Jobyn AI" },
      {
        name: "description",
        content:
          "Combine the tailored CV, cover letter, and supporting documents into a single downloadable application PDF.",
      },
    ],
  }),
  component: ApplicationPackagePage,
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type SupportingDoc = {
  id: string;
  name: string;
  originalName: string;
  file: File;
  sizeBytes: number;
  ext: "pdf" | "jpg" | "jpeg" | "png";
  included: boolean;
};

type GeneratedEntry = {
  id: "cl" | "cv";
  type: "cover_letter" | "cv";
  name: string;
  included: boolean;
};

type UploadEntry = {
  id: string;
  type: "upload";
  name: string;
  included: boolean;
  uploadRef: SupportingDoc;
};

type DocEntry = GeneratedEntry | UploadEntry;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function typeLabel(type: DocEntry["type"]): string {
  if (type === "cover_letter") return "Cover Letter";
  if (type === "cv") return "Tailored CV";
  return "Upload";
}

function DocIcon({ type, ext }: { type: DocEntry["type"]; ext?: SupportingDoc["ext"] }) {
  if (type === "cover_letter") return <FileText className="h-4 w-4 text-primary" />;
  if (type === "cv") return <FileText className="h-4 w-4 text-green-600" />;
  if (ext === "jpg" || ext === "jpeg" || ext === "png")
    return <Image className="h-4 w-4 text-blue-500" />;
  return <FileText className="h-4 w-4 text-muted-foreground" />;
}

const SUPPORTED_EXTS = ["pdf", "jpg", "jpeg", "png"] as const;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function ApplicationPackagePage() {
  const [coverLetter, setCoverLetter] = useState("");
  const [hasCv, setHasCv] = useState(false);
  const [cvId, setCvId] = useState<string | null>(null);
  const [cvWarning, setCvWarning] = useState<string | null>(null);

  const [docList, setDocList] = useState<DocEntry[]>([]);
  const [uploadedDocs, setUploadedDocs] = useState<SupportingDoc[]>([]);

  const [busy, setBusy] = useState<"building" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);

  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadFilename, setDownloadFilename] = useState("Application_Package.pdf");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);

  // On mount: check for tailored CV and load saved cover letter
  useEffect(() => {
    void (async () => {
      const savedCl =
        loadGeneratedArtifact("jobyn.cover_letter") ??
        (typeof window !== "undefined"
          ? window.sessionStorage.getItem("jobyn.cover_letter")
          : null) ??
        "";
      if (savedCl) setCoverLetter(savedCl);

      let cvFound = false;
      let foundId: string | null = null;
      try {
        const cv = await fetchLatestTailoredCv();
        if (cv) {
          cvFound = true;
          foundId = cv.id;
        } else {
          setCvWarning(
            "No tailored CV found. Generate one in the CV Tailoring Studio to include it.",
          );
        }
      } catch {
        setCvWarning(
          "Could not check for a tailored CV. You can still build a package without it.",
        );
      }

      setHasCv(cvFound);
      setCvId(foundId);

      const initial: DocEntry[] = [];
      if (savedCl.trim()) {
        initial.push({ id: "cl", type: "cover_letter", name: "Cover Letter", included: true });
      }
      if (cvFound) {
        initial.push({ id: "cv", type: "cv", name: "Tailored CV", included: true });
      }
      setDocList(initial);
    })();
  }, []);

  // File upload handler
  function handleFiles(files: FileList | null) {
    if (!files) return;
    const errors: string[] = [];
    const newDocs: SupportingDoc[] = [];

    for (const file of Array.from(files)) {
      const parts = file.name.split(".");
      const ext = (parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "") as SupportingDoc["ext"];

      if (!(SUPPORTED_EXTS as readonly string[]).includes(ext)) {
        errors.push(
          `"${file.name}": unsupported type (${ext || "unknown"}). Use PDF, JPG, JPEG, or PNG.`,
        );
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        errors.push(`"${file.name}": file size exceeds the 10 MB limit.`);
        continue;
      }
      newDocs.push({
        id: crypto.randomUUID(),
        name: file.name,
        originalName: file.name,
        file,
        sizeBytes: file.size,
        ext,
        included: true,
      });
    }

    setUploadErrors(errors);
    if (newDocs.length > 0) {
      setUploadedDocs((prev) => [...prev, ...newDocs]);
      setDocList((prev) => [
        ...prev,
        ...newDocs.map<UploadEntry>((d) => ({
          id: d.id,
          type: "upload",
          name: d.name,
          included: true,
          uploadRef: d,
        })),
      ]);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function moveUp(id: string) {
    setDocList((prev) => {
      const idx = prev.findIndex((e) => e.id === id);
      if (idx <= 0) return prev;
      const next = [...prev];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return next;
    });
  }

  function moveDown(id: string) {
    setDocList((prev) => {
      const idx = prev.findIndex((e) => e.id === id);
      if (idx < 0 || idx >= prev.length - 1) return prev;
      const next = [...prev];
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
      return next;
    });
  }

  function toggleInclude(id: string) {
    setDocList((prev) =>
      prev.map((e) => (e.id === id ? { ...e, included: !e.included } : e)),
    );
  }

  function startRename(entry: DocEntry) {
    setEditingId(entry.id);
    setEditingName(entry.name);
  }

  function confirmRename(id: string) {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    setDocList((prev) => prev.map((e) => (e.id === id ? { ...e, name: trimmed } : e)));
    if (id !== "cl" && id !== "cv") {
      setUploadedDocs((prev) => prev.map((d) => (d.id === id ? { ...d, name: trimmed } : d)));
    }
    setEditingId(null);
    setEditingName("");
  }

  function removeUpload(id: string) {
    setDocList((prev) => prev.filter((e) => e.id !== id));
    setUploadedDocs((prev) => prev.filter((d) => d.id !== id));
  }

  async function handleBuild() {
    setError(null);
    setDownloadUrl(null);

    const included = docList.filter((e) => e.included);
    if (included.length === 0) {
      setError("Select at least one document to include in the package.");
      return;
    }

    setBusy("building");
    try {
      const formData = new FormData();
      const hasCoverLetter = included.some((e) => e.type === "cover_letter");
      const hasCvIncluded = included.some((e) => e.type === "cv");

      if (hasCoverLetter) formData.append("cover_letter", coverLetter);
      formData.append("include_cv", hasCvIncluded && hasCv ? "true" : "false");
      if (cvId) formData.append("cv_id", cvId);

      const orderList = docList.map((e) => ({
        name: e.type === "upload" ? (e as UploadEntry).uploadRef.originalName : e.name,
        type: e.type,
        included: e.included,
      }));
      formData.append("document_order", JSON.stringify(orderList));

      for (const entry of docList) {
        if (entry.type === "upload" && entry.included) {
          const up = entry as UploadEntry;
          formData.append("supporting_documents", up.uploadRef.file, up.uploadRef.originalName);
        }
      }

      const { blob, filename } = await buildOrderedApplicationPackage(formData);
      if (downloadUrl) window.URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(window.URL.createObjectURL(blob));
      setDownloadFilename(filename);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to build the application package. Please try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  const includedDocs = docList.filter((e) => e.included);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      <main className="flex-1">
        <section className="border-b border-border/60 bg-gradient-to-b from-primary/[0.04] to-background">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
            <div className="flex items-center gap-2 text-sm font-medium text-primary">
              <Sparkles className="h-4 w-4" /> Application Package Builder
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
              Package your story for one job.
            </h1>
            <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
              Combine your tailored CV, cover letter, and supporting documents into a single
              professionally ordered PDF ready for submission.
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[1fr_380px]">

            {/* Left column */}
            <div className="space-y-6">
              {cvWarning && (
                <p className="rounded-md border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:border-yellow-700 dark:bg-yellow-950 dark:text-yellow-300">
                  {cvWarning}
                </p>
              )}

              {/* Upload card */}
              <Card className="p-5">
                <Label className="mb-1 block text-sm font-semibold">Supporting Documents</Label>
                <p className="mb-3 text-xs text-muted-foreground">
                  Certificates, transcripts, recommendation letters, and other supporting
                  materials. Accepted: PDF, JPG, JPEG, PNG — max 10 MB each.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="sr-only"
                  onChange={(e) => handleFiles(e.target.files)}
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Plus className="h-4 w-4" /> Add Supporting Documents
                </Button>
                {uploadErrors.length > 0 && (
                  <ul className="mt-3 space-y-1">
                    {uploadErrors.map((msg, i) => (
                      <li key={i} className="text-xs text-destructive">{msg}</li>
                    ))}
                  </ul>
                )}
              </Card>

              {/* Document order list */}
              {docList.length > 0 && (
                <Card className="p-5">
                  <p className="mb-1 text-sm font-semibold text-foreground">Document Order</p>
                  <p className="mb-4 text-xs text-muted-foreground">
                    Use arrows to reorder. Toggle the checkbox to include or exclude. Click the pencil to rename.
                  </p>
                  <ul className="space-y-2">
                    {docList.map((entry, idx) => {
                      const isEditing = editingId === entry.id;
                      const up = entry.type === "upload" ? (entry as UploadEntry) : null;
                      return (
                        <li
                          key={entry.id}
                          className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5"
                        >
                          <Checkbox
                            checked={entry.included}
                            onCheckedChange={() => toggleInclude(entry.id)}
                            aria-label={`Include ${entry.name}`}
                          />
                          <span className="shrink-0">
                            <DocIcon type={entry.type} ext={up?.uploadRef.ext} />
                          </span>
                          <div className="min-w-0 flex-1">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <Input
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") confirmRename(entry.id);
                                    if (e.key === "Escape") setEditingId(null);
                                  }}
                                  className="h-7 text-sm"
                                  autoFocus
                                />
                                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => confirmRename(entry.id)}>OK</Button>
                                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setEditingId(null)}><X className="h-3 w-3" /></Button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`truncate text-sm font-medium ${!entry.included ? "text-muted-foreground line-through" : "text-foreground"}`}>
                                  {entry.name}
                                </span>
                                <Badge variant="secondary" className="shrink-0 text-xs">{typeLabel(entry.type)}</Badge>
                                {up && <Badge variant="outline" className="shrink-0 text-xs">{up.uploadRef.ext.toUpperCase()}</Badge>}
                                {up && <span className="text-xs text-muted-foreground">{formatBytes(up.uploadRef.sizeBytes)}</span>}
                              </div>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" disabled={idx === 0} onClick={() => moveUp(entry.id)} aria-label="Move up">
                              <ArrowUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" disabled={idx === docList.length - 1} onClick={() => moveDown(entry.id)} aria-label="Move down">
                              <ArrowDown className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => startRename(entry)} aria-label="Rename">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            {entry.type === "upload" && (
                              <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive" onClick={() => removeUpload(entry.id)} aria-label="Remove">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              )}

              {/* Error banner */}
              {error && (
                <p className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  {error}
                </p>
              )}

              {/* Generate button */}
              <Button
                className="w-full gap-2"
                size="lg"
                onClick={() => void handleBuild()}
                disabled={busy === "building" || docList.filter((e) => e.included).length === 0}
              >
                {busy === "building" ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /> Building package...</>
                ) : (
                  <><Download className="h-4 w-4" /> Generate Application Package</>
                )}
              </Button>
            </div>

            {/* Right column: summary + download */}
            <div className="space-y-6">
              <Card className="p-5">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
                  <CheckCircle2 className="h-4 w-4 text-primary" /> Package Composition
                </div>
                {includedDocs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No documents selected. Add or include documents to build your package.
                  </p>
                ) : (
                  <ol className="space-y-1.5">
                    {includedDocs.map((entry, i) => {
                      const up = entry.type === "upload" ? (entry as UploadEntry) : null;
                      return (
                        <li key={entry.id} className="flex items-center gap-2 text-sm">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {i + 1}
                          </span>
                          <DocIcon type={entry.type} ext={up?.uploadRef.ext} />
                          <span className="truncate text-foreground">{entry.name}</span>
                          <Badge variant="outline" className="ml-auto shrink-0 text-xs">
                            {up ? up.uploadRef.ext.toUpperCase() : typeLabel(entry.type).split(" ")[0]}
                          </Badge>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </Card>

              {downloadUrl && (
                <Card className="p-5">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-green-700 dark:text-green-400">
                    <CheckCircle2 className="h-4 w-4" /> Package ready
                  </div>
                  <p className="mb-4 text-xs text-muted-foreground">
                    Your application package has been generated successfully.
                  </p>
                  <a
                    href={downloadUrl}
                    download={downloadFilename}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    <Download className="h-4 w-4" />
                    Download {downloadFilename}
                  </a>
                </Card>
              )}

              {!hasCv && !cvWarning && (
                <Card className="p-5">
                  <p className="text-sm font-semibold text-foreground">Tailored CV</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Generate a tailored CV in the CV Tailoring Studio and it will automatically
                    appear here.
                  </p>
                </Card>
              )}
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
