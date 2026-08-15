import { z } from "zod";

export const LoginRequestSchema = z.object({
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const ConfigPutRequestSchema = z.object({
  text: z.string().min(1),
});
export type ConfigPutRequest = z.infer<typeof ConfigPutRequestSchema>;

// ---- /api/fs ----

/** A path relative to the FS jail root, e.g. "docs/notes.txt" or "" for the root itself. Never
 * starts with "/" or contains "..". */
const RelPathSchema = z.string();

export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  mtimeMs: number;
  /** Name starts with "." — filtering these is a client-side concern; the server always lists
   * everything. */
  hidden: boolean;
}

export interface FsListResponse {
  path: string;
  entries: FsEntry[];
}

export const FsPathQuerySchema = z.object({ path: RelPathSchema.default("") });

export interface FsReadResponse {
  text: string;
}

export const FsWriteRequestSchema = z.object({
  path: RelPathSchema,
  text: z.string(),
});

export const FsMkdirRequestSchema = z.object({
  path: RelPathSchema.min(1),
});

export const FsRenameRequestSchema = z.object({
  from: RelPathSchema.min(1),
  to: RelPathSchema.min(1),
});

export const FsDeleteQuerySchema = z.object({
  path: RelPathSchema.min(1),
});

export const FsUploadQuerySchema = z.object({
  path: RelPathSchema.min(1),
});

export const FsSearchQuerySchema = z.object({ q: z.string().min(1) });

export interface FsSearchResponse {
  entries: FsEntry[];
}

// ---- /api/docker (only if the Docker socket is actually reachable) ----

export interface DockerStatusResponse {
  available: boolean;
}

export interface DockerContainer {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
}

export interface DockerContainersResponse {
  containers: DockerContainer[];
}

export interface DockerImage {
  id: string;
  tags: string[];
  sizeBytes: number;
}

export interface DockerImagesResponse {
  images: DockerImage[];
}

export interface DockerLogsResponse {
  text: string;
}

// ---- /api/git (path relative to the FS jail root) ----

export const GitPathQuerySchema = z.object({ path: RelPathSchema.default("") });

export interface GitFileChange {
  path: string;
  status: string;
}

export interface GitStatusResponse {
  isRepo: boolean;
  branch: string;
  staged: GitFileChange[];
  unstaged: GitFileChange[];
  untracked: string[];
}

export const GitDiffQuerySchema = z.object({
  path: RelPathSchema.default(""),
  file: z.string().optional(),
  staged: z
    .string()
    .optional()
    .transform((v) => v === "1"),
});

export interface GitDiffResponse {
  diff: string;
}

export const GitFileActionRequestSchema = z.object({
  path: RelPathSchema.default(""),
  file: z.string().min(1),
});

export const GitCommitRequestSchema = z.object({
  path: RelPathSchema.default(""),
  message: z.string().min(1),
});

export interface GitLogEntry {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
}

export interface GitLogResponse {
  entries: GitLogEntry[];
}

export const GitPushRequestSchema = z.object({ path: RelPathSchema.default("") });

export interface GitPushResponse {
  output: string;
}

// ---- /api/archive ----

/** A bare filename, no `/` or `..` — always resolved as a direct child of `dirPath` (itself
 * jail-checked separately), so it can never smuggle its own path traversal. */
const BareNameSchema = z
  .string()
  .min(1)
  .refine((v) => !v.includes("/") && !v.includes("\\") && v !== "." && v !== "..", {
    message: "expected a bare filename, not a path",
  });

export const ArchiveFormatSchema = z.enum(["zip", "tar.gz"]);
export type ArchiveFormat = z.infer<typeof ArchiveFormatSchema>;

export const ArchiveCreateRequestSchema = z.object({
  dirPath: RelPathSchema.default(""),
  sourceName: BareNameSchema,
  destName: BareNameSchema,
  format: ArchiveFormatSchema,
});

export const ArchiveExtractRequestSchema = z.object({
  dirPath: RelPathSchema.default(""),
  archiveName: BareNameSchema,
});

export interface ArchiveExtractResponse {
  destPath: string;
}

export interface ArchiveStatusResponse {
  zip: boolean;
  unzip: boolean;
}

// ---- /api/systemd (read-only — see docs/decisions.md) ----

export interface SystemdUnit {
  unit: string;
  load: string;
  active: string;
  sub: string;
  description: string;
}

export interface SystemdUnitsResponse {
  units: SystemdUnit[];
}

export const SystemdUnitQuerySchema = z.object({ unit: z.string().min(1) });

export interface SystemdStatusResponse {
  text: string;
}

// ---- /api/weather (proxies Open-Meteo, no API key — see docs/decisions.md) ----

export const WeatherQuerySchema = z.object({ location: z.string().min(1) });

export interface WeatherResponse {
  locationName: string;
  tempC: number;
  weatherCode: number;
  description: string;
  windKph: number;
}

// ---- /api/transcode (TRANSCODE=1 only) ----

export const TranscodePlaylistQuerySchema = z.object({
  path: RelPathSchema.min(1),
});

export const TranscodeSegmentQuerySchema = z.object({
  path: RelPathSchema.min(1),
  /** Segment filename as emitted into the rewritten playlist, e.g. "seg000.ts" — validated
   * against a strict pattern server-side before touching the filesystem. */
  seg: z.string().min(1),
});
