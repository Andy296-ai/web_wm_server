import { z } from "zod";

export const LoginRequestSchema = z.object({
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const ConfigPutRequestSchema = z.object({
  text: z.string().min(1),
});
export type ConfigPutRequest = z.infer<typeof ConfigPutRequestSchema>;
