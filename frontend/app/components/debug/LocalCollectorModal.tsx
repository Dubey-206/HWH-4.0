"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, FolderLock, PauseCircle, PlayCircle, ShieldAlert, Trash2, UploadCloud } from "lucide-react";
import {
  debugApi,
  type DebugLanguage,
  type DebugModeType,
  type DebugProject,
} from "../../lib/debugApi";
import { Field, Sheet } from "@/components/ui/corbel-sales-dashboard";

interface LocalCollectorModalProps {
  open: boolean;
  projects: DebugProject[];
  onClose: () => void;
  onProjectRegistered: (project: DebugProject) => void;
  onProjectUpdated: (project: DebugProject) => void;
  onProjectDeleted: (projectId: string) => void;
  onUploadComplete: (message: string) => void;
}

export function LocalCollectorModal({
  open,
  projects,
  onClose,
  onProjectRegistered,
  onProjectUpdated,
  onProjectDeleted,
  onUploadComplete,
}: LocalCollectorModalProps) {
  const [name, setName] = useState("sample-payment-api");
  const [service, setService] = useState("checkout-api");
  const [environment, setEnvironment] = useState("dev");
  const [language, setLanguage] = useState<DebugLanguage>("nodejs");
  const [mode, setMode] = useState<DebugModeType>("app");
  const [relPath, setRelPath] = useState("logs/app.log");
  const [projError, setProjError] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadMode, setUploadMode] = useState<DebugModeType>("dev");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);

  const matchedProject = projects.find((p) => p.service === service && p.environment === environment);
  const projectFlag = matchedProject ? ` --project-id "${matchedProject.project_id}"` : "";
  const cliCommand = `python collector/runbookdrift_collector.py --project-dir "W:\\Hackathons\\HWH-4.0\\sample_app" --log-file "${relPath}" --service "${service}" --app "${name}" --env "${environment}"${projectFlag} --from-start`;

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setIsRegistering(true);
    setProjError(null);
    try {
      const created = await debugApi.registerProject({
        name,
        service,
        environment,
        language,
        mode,
        allowed_log_relpath: relPath,
      });
      onProjectRegistered(created);
    } catch (err) {
      setProjError(err instanceof Error ? err.message : "Failed to register project.");
    } finally {
      setIsRegistering(false);
    }
  };

  const handleToggleProject = async (proj: DebugProject) => {
    try {
      const updated = await debugApi.updateProject(proj.project_id, {
        monitoring_enabled: !(proj.monitoring_enabled ?? true),
      });
      onProjectUpdated(updated);
    } catch (err) {
      setProjError(err instanceof Error ? err.message : "Failed to toggle monitoring.");
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await debugApi.deleteProject(projectId);
      onProjectDeleted(projectId);
    } catch (err) {
      setProjError(err instanceof Error ? err.message : "Failed to remove project.");
    }
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setIsUploading(true);
    setUploadError(null);
    try {
      const res = await debugApi.uploadLogFile({
        file: selectedFile,
        mode: uploadMode,
        application: name,
        service,
        environment,
      });
      onUploadComplete(
        `Uploaded ${selectedFile.name}: ${res.ingested_count} event(s), ${res.redaction_count} secret(s) redacted.`
      );
      setSelectedFile(null);
      onClose();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={
        <div className="flex items-center gap-2">
          <FolderLock className="h-5 w-5 text-[var(--cb-primary)]" aria-hidden="true" />
          <span>External App Registration, Collector Health & Log Upload</span>
        </div>
      }
      footer={
        <button type="button" onClick={onClose} className="cb-btn">
          Close
        </button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Scoped Collector Registration & Health */}
        <form onSubmit={handleRegister} className="cb-pane flex flex-col gap-3 p-4">
          <h3 className="text-sm font-bold">1. Register Monitored Application / Local Project</h3>
          <div className="rounded-[12px] bg-[var(--cb-warn-soft)] p-3 text-xs text-[var(--cb-warn)]">
            <div className="flex items-center gap-1.5 font-bold">
              <ShieldAlert className="h-4 w-4" />
              Read-Only Security Boundary
            </div>
            <p className="mt-1">
              No silent disk scanning and no process wrapping. Enforces strict project-dir containment, rejects symlinks/junctions, and excludes <code>.env*</code>, keys, and binary files.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Application / Project Name">
              <input className="cb-input text-xs" value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field label="Target Service">
              <input className="cb-input font-mono text-xs" value={service} onChange={(e) => setService(e.target.value)} required />
            </Field>
            <Field label="Environment">
              <input className="cb-input font-mono text-xs" value={environment} onChange={(e) => setEnvironment(e.target.value)} required />
            </Field>
            <Field label="Runtime Format">
              <select
                className="cb-input text-xs"
                value={language}
                onChange={(e) => setLanguage(e.target.value as DebugLanguage)}
              >
                <option value="nodejs">Node.js</option>
                <option value="python">Python</option>
                <option value="generic">Generic</option>
              </select>
            </Field>
            <Field label="Monitoring Mode">
              <select
                className="cb-input text-xs"
                value={mode}
                onChange={(e) => setMode(e.target.value as DebugModeType)}
              >
                <option value="app">External Application</option>
                <option value="dev">Local Developer Env</option>
              </select>
            </Field>
            <Field label="Relative Log File (.log / .txt / .json)" err={projError}>
              <input
                className="cb-input font-mono text-xs"
                value={relPath}
                onChange={(e) => setRelPath(e.target.value)}
                placeholder="logs/app.log"
                required
              />
            </Field>
          </div>

          <button type="submit" disabled={isRegistering} className="cb-btn cb-btn-ink">
            {isRegistering ? "Registering..." : "Register Monitored Application"}
          </button>

          <div className="cb-well rounded-[14px] p-3 text-xs">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="font-bold">Continuous Persistent Collector CLI</span>
              <button type="button" onClick={handleCopyCli} className="cb-btn cb-btn-sm !h-7 !px-2.5 !text-[10.5px]">
                {copiedCli ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedCli ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="sre-scroll overflow-x-auto font-mono text-[10.5px] whitespace-pre-wrap">
              {cliCommand}
            </pre>
          </div>

          {projects.length > 0 && (
            <div className="text-xs">
              <div className="cb-faint mb-1.5 font-semibold">Registered Applications & Collector Health ({projects.length})</div>
              <ul className="space-y-1.5">
                {projects.map((p) => (
                  <li key={p.project_id} className="cb-well flex flex-wrap items-center justify-between gap-2 rounded-[12px] p-2.5 font-mono text-[11px]">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            p.monitoring_status === "online"
                              ? "bg-[var(--cb-up)]"
                              : p.monitoring_status === "paused"
                                ? "bg-[var(--cb-warn)]"
                                : "bg-[var(--cb-down)]"
                          }`}
                        />
                        <span>{p.name}</span>
                        <span className="cb-faint">({p.service} · {p.environment})</span>
                      </div>
                      <div className="cb-faint mt-0.5 text-[10px]">
                        status: {p.monitoring_status ?? "registered"} · events: {p.events_ingested_count ?? 0} · source: {p.allowed_log_relpath}
                      </div>
                      {p.last_error && (
                        <div className="mt-0.5 text-[10px] text-[var(--cb-down)]">err: {p.last_error}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleProject(p)}
                        title={p.monitoring_enabled ?? true ? "Pause monitoring" : "Resume monitoring"}
                        className="cb-btn cb-btn-sm !h-7 !px-2"
                      >
                        {p.monitoring_enabled ?? true ? (
                          <PauseCircle className="h-3.5 w-3.5 text-[var(--cb-warn)]" />
                        ) : (
                          <PlayCircle className="h-3.5 w-3.5 text-[var(--cb-up)]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProject(p.project_id)}
                        title="Remove registered application"
                        className="cb-btn cb-btn-sm !h-7 !px-2"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[var(--cb-down)]" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>

        {/* Direct File Upload */}
        <form onSubmit={handleUpload} className="cb-pane flex flex-col gap-3 p-4">
          <h3 className="text-sm font-bold">2. Direct Log File Upload (Validated & Redacted)</h3>
          <p className="cb-muted text-xs leading-relaxed">
            Upload an explicit UTF-8 <code>.log</code>, <code>.txt</code>, <code>.json</code>, or <code>.ndjson</code> file (max 512 KB). Secrets are redacted before storage.
          </p>

          <Field label="Monitoring Mode">
            <select
              className="cb-input text-xs"
              value={uploadMode}
              onChange={(e) => setUploadMode(e.target.value as DebugModeType)}
            >
              <option value="app">External Application</option>
              <option value="dev">Local Developer Environment</option>
            </select>
          </Field>

          <Field label="Select Log File" err={uploadError}>
            <input
              type="file"
              accept=".log,.txt,.json,.ndjson,.out,.err"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="cb-input !h-auto py-2 text-xs"
            />
          </Field>

          <button type="submit" disabled={!selectedFile || isUploading} className="cb-btn cb-btn-ink mt-auto">
            <UploadCloud className="h-4 w-4" />
            {isUploading ? "Validating & Ingesting..." : "Upload & Analyze Log File"}
          </button>
        </form>
      </div>
    </Sheet>
  );
}
