import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { ZodType } from "zod";
import { errorBody } from "./errors.js";

/** zValidator that answers invalid input with the shared error shape. */
export const validate = <Target extends keyof ValidationTargets, Schema extends ZodType>(
  target: Target,
  schema: Schema,
) =>
  zValidator(target, schema, (result, c) => {
    if (result.success) return;
    const issue = result.error.issues[0];
    const message = issue ? `${issue.path.join(".") || target}: ${issue.message}` : "Invalid request";
    return c.json(errorBody("BAD_REQUEST", message), 400);
  });
