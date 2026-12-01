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
  Upload,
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
  ext: "pdf" | "jpg" | "jpeg" | "png" | "docx";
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
  type: "upload" | "cv_upload" | "cover_letter_upload";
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
  if (type === "cv_upload") return "Uploaded CV";
  if (type === "cover_letter_upload") return "Uploaded Cover Letter";
  return "Upload";
}

function DocIcon({ type, ext }: { type: DocEntry["type"]; ext?: SupportingDoc["ext"] }) {
  if (type === "cover_letter") return <FileText className="h-4 w-4 text-primary" />;
  if (type === "cv") return <FileText className="h-4 w-4 text-green-600" />;
  if (type === "cv_upload") return <FileText className="h-4 w-4 text-green-500" />;
  if (type === "cover_letter_upload") return <FileText className="h-4 w-4 text-primary/70" />;
  if (ext === "jpg" || ext === "jpeg" || ext === "png")
    return <Image className="h-4 w-4 text-blue-500" />;
  return <FileText className="h-4 w-4 text-muted-foreground" />;
}

const SUPPORTED_EXTS = ["pdf", "jpg", "jpeg", "png", "docx"] as const;
// Only PDF and DOCX accepted for CV/cover letter replacement
const CV_EXTS = ["pdf", "docx"] as const;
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

  // Track which generated entries have been removed so we can offer to restore them.
  const [removedGenerated, setRemovedGenerated] = useState<Set<"cl" | "cv">>(new Set());

  const [busy, setBusy] = useState<"building" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);

  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadFilename, setDownloadFilename] = useState("Application_Package.pdf");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Hidden file inputs for CV and cover letter replacement
  const cvReplaceInputRef = useRef<HTMLInputElement>(null);
  const clReplaceInputRef = useRef<HTMLInputElement>(null);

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

  // File upload handler for supporting documents
  function handleFiles(files: FileList | null) {
    if (!files) return;
    const errors: string[] = [];
    const newDocs: SupportingDoc[] = [];

    for (const file of Array.from(files)) {
      const parts = file.name.split(".");
      const ext = (parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "") as SupportingDoc["ext"];

      if (!(SUPPORTED_EXTS as readonly string[]).includes(ext)) {
        errors.push(
          `"${file.name}": unsupported type (${ext || "unknown"}). Use PDF, DOCX, JPG, JPEG, or PNG.`,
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

  // Handle CV or cover letter replacement upload
  function handleReplaceFile(
    files: FileList | null,
    replaceType: "cv" | "cover_letter",
    insertAfterGeneratedId: "cv" | "cl",
  ) {
    if (!files || files.length === 0) return;
    const file = files[0];
    const parts = file.name.split(".");
    const ext = (parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "") as SupportingDoc["ext"];

    if (!(CV_EXTS as readonly string[]).includes(ext)) {
      setUploadErrors([
        `"${file.name}": only PDF and DOCX are accepted for CV and cover letter replacements.`,
      ]);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadErrors([`"${file.name}": file size exceeds the 10 MB limit.`]);
      return;
    }

    setUploadErrors([]);

    const newDoc: SupportingDoc = {
      id: crypto.randomUUID(),
      name: file.name,
      originalName: file.name,
      file,
      sizeBytes: file.size,
      ext,
      included: true,
    };

    const uploadType: UploadEntry["type"] =
      replaceType === "cv" ? "cv_upload" : "cover_letter_upload";

    const newEntry: UploadEntry = {
      id: newDoc.id,
      type: uploadType,
      name: file.name,
      included: true,
      uploadRef: newDoc,
    };

    setUploadedDocs((prev) => [...prev, newDoc]);

    // Replace the generated entry in-place with the uploaded one, and mark it removed.
    setDocList((prev) => {
      const idx = prev.findIndex((e) => e.id === insertAfterGeneratedId);
      if (idx >= 0) {
        const next = [...prev];
        next.splice(idx, 1, newEntry);
        return next;
      }
      return [...prev, newEntry];
    });
    setRemovedGenerated((prev) => new Set(prev).add(insertAfterGeneratedId));
  }

  // Restore a generated entry (CV or cover letter) back to the list.
  function restoreGenerated(id: "cl" | "cv") {
    const type = id === "cl" ? "cover_letter" : "cv";
    const name = id === "cl" ? "Cover Letter" : "Tailored CV";
    const entry: GeneratedEntry = { id, type, name, included: true };
    setDocList((prev) => {
      // Insert at beginning for cover letter, after cover letter for CV (if present).
      if (id === "cl") return [entry, ...prev];
      const clIdx = prev.findIndex((e) => e.id === "cl");
      if (clIdx >= 0) {
        const next = [...prev];
        next.splice(clIdx + 1, 0, entry);
        return next;
      }
      return [entry, ...prev];
    });
    setRemovedGenerated((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  // Remove a generated entry without deleting backend data.
  function removeGenerated(id: "cl" | "cv") {
    setDocList((prev) => prev.filter((e) => e.id !== id));
    setRemovedGenerated((prev) => new Set(prev).add(id));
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

      // Map cv_upload / cover_letter_upload → "upload" for the backend
      // (the backend handles all uploaded files via _validate_and_convert_supporting_doc).
      const orderList = docList.map((e) => {
        const backendType =
          e.type === "cv_upload" || e.type === "cover_letter_upload" ? "upload" : e.type;
        return {
          name: e.type === "upload" || e.type === "cv_upload" || e.type === "cover_letter_upload"
            ? (e as UploadEntry).uploadRef.originalName
            : e.name,
          type: backendType,
          included: e.included,
        };
      });
      formData.append("document_order", JSON.stringify(orderList));

      for (const entry of docList) {
        if (
          (entry.type === "upload" ||
            entry.type === "cv_upload" ||
            entry.type === "cover_letter_upload") &&
          entry.included
        ) {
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
  const isGeneratedEntry = (e: DocEntry): e is GeneratedEntry =>
    e.type === "cover_letter" || e.type === "cv";

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />
      {/* Hidden file inputs for replacement uploads */}
      <input
        ref={cvReplaceInputRef}
        type="file"
        accept=".pdf,.docx"
        className="sr-only"
        onChange={(e) => {
          handleReplaceFile(e.target.files, "cv", "cv");
          if (cvReplaceInputRef.current) cvReplaceInputRef.current.value = "";
        }}
      />
      <input
        ref={clReplaceInputRef}
        type="file"
        accept=".pdf,.docx"
        className="sr-only"
        onChange={(e) => {
          handleReplaceFile(e.target.files, "cover_letter", "cl");
          if (clReplaceInputRef.current) clReplaceInputRef.current.value = "";
        }}
      />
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

              {/* Restore buttons for removed generated entries */}
              {(removedGenerated.has("cl") || removedGenerated.has("cv")) && (
                <div className="flex flex-wrap gap-2">
                  {removedGenerated.has("cl") && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-2"
                      onClick={() => restoreGenerated("cl")}
                    >
                      <Plus className="h-4 w-4" /> Add Tailored Cover Letter
                    </Button>
                  )}
                  {removedGenerated.has("cv") && hasCv && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-2"
                      onClick={() => restoreGenerated("cv")}
                    >
                      <Plus className="h-4 w-4" /> Add Tailored CV
                    </Button>
                  )}
                </div>
              )}

              {/* Upload card */}
              <Card className="p-5">
                <Label className="mb-1 block text-sm font-semibold">Supporting Documents</Label>
                <p className="mb-3 text-xs text-muted-foreground">
                  Certificates, transcripts, recommendation letters, and other supporting
                  materials. Accepted: PDF, DOCX, JPG, JPEG, PNG — max 10 MB each.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.jpg,.jpeg,.png"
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
                    Generated documents can be replaced with your own file or removed without deleting the original.
                  </p>
                  <ul className="space-y-2">
                    {docList.map((entry, idx) => {
                      const isEditing = editingId === entry.id;
                      const up = entry.type === "upload" || entry.type === "cv_upload" || entry.type === "cover_letter_upload"
                        ? (entry as UploadEntry)
                        : null;
                      const isGenerated = isGeneratedEntry(entry);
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
                            {isGenerated && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                                title="Replace with your own file (PDF or DOCX)"
                                aria-label="Replace with upload"
                                onClick={() => {
                                  if (entry.id === "cv") cvReplaceInputRef.current?.click();
                                  else clReplaceInputRef.current?.click();
                                }}
                              >
                                <Upload className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {isGenerated && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                                aria-label="Remove"
                                onClick={() => removeGenerated(entry.id as "cl" | "cv")}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {!isGenerated && (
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
                      const up = entry.type === "upload" || entry.type === "cv_upload" || entry.type === "cover_letter_upload"
                        ? (entry as UploadEntry)
                        : null;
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
