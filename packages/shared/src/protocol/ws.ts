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

export const ClientWsMessageSchema = z.discriminatedUnion("type", [
  PtySpawnMessageSchema,
  PtyAttachMessageSchema,
  PtyDataMessageSchema,
  PtyResizeMessageSchema,
  PtyKillMessageSchema,
]);
export type ClientWsMessage = z.infer<typeof ClientWsMessageSchema>;

export const ServerWsMessageSchema = z.discriminatedUnion("type", [
  PtyDataMessageSchema,
  PtyExitMessageSchema,
]);
export type ServerWsMessage = z.infer<typeof ServerWsMessageSchema>;
