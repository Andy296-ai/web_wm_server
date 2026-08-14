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

export const ClientWsMessageSchema = z.discriminatedUnion("type", [
  PtySpawnMessageSchema,
  PtyAttachMessageSchema,
  PtyDataMessageSchema,
  PtyResizeMessageSchema,
  PtyKillMessageSchema,
  SysmonSubscribeMessageSchema,
  SysmonUnsubscribeMessageSchema,
  SysmonKillMessageSchema,
]);
export type ClientWsMessage = z.infer<typeof ClientWsMessageSchema>;

export const ServerWsMessageSchema = z.discriminatedUnion("type", [
  PtyDataMessageSchema,
  PtyExitMessageSchema,
  SysmonStatsMessageSchema,
  SysmonKillResultMessageSchema,
]);
export type ServerWsMessage = z.infer<typeof ServerWsMessageSchema>;
export type ProcessInfo = z.infer<typeof ProcessInfoSchema>;
