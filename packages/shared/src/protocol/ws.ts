import { z } from "zod";

const SessionIdSchema = z.string().min(1);
const SizeFields = { cols: z.number().int().positive(), rows: z.number().int().positive() };

/** Opens a brand-new PTY session with id `id`. `cwd`, if given, is a path relative to the FS
 * jail root (WEBSOS_ROOT) — resolved server-side the same way /api/fs paths are — used by the
 * file manager's "open terminal here". Once spawned the shell itself is NOT jailed (SPEC only
 * mandates jailing the FS API); `cwd` is just its starting directory. */
export const PtySpawnMessageSchema = z.object({
  type: z.literal("pty:spawn"),
  id: SessionIdSchema,
  cwd: z.string().optional(),
  ...SizeFields,
});

/**
 * Re-attaches to a session that's still alive on the server (e.g. after a WS reconnect),
 * replaying any buffered output since it was last attached. Not in SPEC.md's literal 4-message
 * list — see docs/decisions.md ("PTY reconnect protocol").
 */
export const PtyAttachMessageSchema = z.object({
  type: z.literal("pty:attach"),
  id: SessionIdSchema,
  ...SizeFields,
});

/** Bidirectional: client keystrokes going in, PTY output coming back. */
export const PtyDataMessageSchema = z.object({
  type: z.literal("pty:data"),
  id: SessionIdSchema,
  data: z.string(),
});

export const PtyResizeMessageSchema = z.object({
  type: z.literal("pty:resize"),
  id: SessionIdSchema,
  ...SizeFields,
});

/** Client → server: explicitly terminate a session (e.g. its window was closed). */
export const PtyKillMessageSchema = z.object({
  type: z.literal("pty:kill"),
  id: SessionIdSchema,
});

/** Server → client: the underlying process has exited (naturally or via pty:kill). */
export const PtyExitMessageSchema = z.object({
  type: z.literal("pty:exit"),
  id: SessionIdSchema,
  exitCode: z.number().int().optional(),
  signal: z.number().int().optional(),
});

/** Starts (or restarts) periodic `sysmon:stats` pushes to this socket — one subscription per
 * socket, not per-session like PTY (there's only one system to watch). */
export const SysmonSubscribeMessageSchema = z.object({ type: z.literal("sysmon:subscribe") });
export const SysmonUnsubscribeMessageSchema = z.object({ type: z.literal("sysmon:unsubscribe") });

/** Restricted server-side to processes owned by the server's own OS user, re-checked at kill
 * time regardless of what the client-supplied snapshot claimed — see docs/decisions.md. */
export const SysmonKillMessageSchema = z.object({
  type: z.literal("sysmon:kill"),
  pid: z.number().int().positive(),
});

const ProcessInfoSchema = z.object({
  pid: z.number().int().positive(),
  name: z.string(),
  cpuPercent: z.number(),
  memKb: z.number(),
  ownedByCurrentUser: z.boolean(),
});

export const SysmonStatsMessageSchema = z.object({
  type: z.literal("sysmon:stats"),
  cpuPercent: z.number(),
  memTotalKb: z.number(),
  memUsedKb: z.number(),
  uptimeSec: z.number(),
  netRxBps: z.number(),
  netTxBps: z.number(),
  disks: z.array(z.object({ mount: z.string(), totalKb: z.number(), usedKb: z.number() })),
  processes: z.array(ProcessInfoSchema),
});

export const SysmonKillResultMessageSchema = z.object({
  type: z.literal("sysmon:killResult"),
  pid: z.number().int().positive(),
  ok: z.boolean(),
  error: z.string().optional(),
});

/** Starts a real `tail -f` on `path` (FS-jail-relative, resolved server-side the same way
 * `pty:spawn`'s `cwd` is) — one session per `id`, so a client can tail several files at once
 * (unlike sysmon's single shared stream, there's no "the one log" the way there's "the one
 * system"). */
export const LogtailStartMessageSchema = z.object({
  type: z.literal("logtail:start"),
  id: SessionIdSchema,
  path: z.string(),
});
export const LogtailStopMessageSchema = z.object({
  type: z.literal("logtail:stop"),
  id: SessionIdSchema,
});

export const LogtailDataMessageSchema = z.object({
  type: z.literal("logtail:data"),
  id: SessionIdSchema,
  data: z.string(),
});
/** Sent once, right after a failed start (bad path, file missing, jail escape) OR if `tail`
 * itself exits later (file removed, permission revoked mid-stream) — either way, the session is
 * gone server-side by the time this arrives. */
export const LogtailEndMessageSchema = z.object({
  type: z.literal("logtail:end"),
  id: SessionIdSchema,
  error: z.string().optional(),
});

export const ClientWsMessageSchema = z.discriminatedUnion("type", [
  PtySpawnMessageSchema,
  PtyAttachMessageSchema,
  PtyDataMessageSchema,
  PtyResizeMessageSchema,
  PtyKillMessageSchema,
  SysmonSubscribeMessageSchema,
  SysmonUnsubscribeMessageSchema,
  SysmonKillMessageSchema,
  LogtailStartMessageSchema,
  LogtailStopMessageSchema,
]);
export type ClientWsMessage = z.infer<typeof ClientWsMessageSchema>;

export const ServerWsMessageSchema = z.discriminatedUnion("type", [
  PtyDataMessageSchema,
  PtyExitMessageSchema,
  SysmonStatsMessageSchema,
  SysmonKillResultMessageSchema,
  LogtailDataMessageSchema,
  LogtailEndMessageSchema,
]);
export type ServerWsMessage = z.infer<typeof ServerWsMessageSchema>;
export type ProcessInfo = z.infer<typeof ProcessInfoSchema>;
