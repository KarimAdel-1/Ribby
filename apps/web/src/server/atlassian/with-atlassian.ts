import "server-only";
import { randomUUID } from "node:crypto";
import { recordAudit, withWorkspace, type Database, type Scope } from "@ii/database";
import {
  can,
  DomainError,
  errors,
  isDomainError,
  type CurrentUser,
  type Permission,
  type Role,
} from "@ii/shared";
import type { Logger } from "pino";
import { z } from "zod";
import { errorResponse, json, type RouteHandler, WITH_API } from "../api/with-api";
import { getDb } from "../db";
import { getEnv } from "../env";
import { getLogger } from "../logger";
import { authenticateForgeRequest, type ForgeIdentity } from "./fit";
import { provisionBridgeMember } from "./provision";

/**
 * withAtlassian: the entry point for /api/atlassian/v1 route handlers, the bridge's withApi.
 *
 *   1. authenticate the Forge Invocation Token (or the dev headers, never in production) → 401
 *   2. parse params and the JSON body                                       → 400 / 413 / 415
 *   3. find or create the workspace, user and membership for that identity (provision.ts)
 *   4. can(role, permission)                                                → 403
 *   5. hand the handler `inWorkspace`, which runs a function inside withWorkspace (RLS set, one
 *      transaction). Most handlers call it once; a handler that must start an AI run on rows it
 *      just wrote calls it twice, because runs start in their own transaction and the worker
 *      must not pick one up before those rows are committed.
 *   6. map domain errors to `{ error: { code, message } }`; unknown errors → 500 with a request ID
 *
 * Calls without a user (Forge triggers) are refused unless the route sets `allowApp`; they then
 * act as the installation's "Ribby for Jira" user and are audited as the app.
 */

export const WITH_ATLASSIAN = Symbol.for("ii.withAtlassian");

const DEFAULT_MAX_BODY_BYTES = 1_000_000;
const REQUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> };
type Schema = z.ZodType;
type Out<S> = S extends z.ZodType ? z.infer<S> : undefined;

export type InWorkspace = <T>(
  fn: (t: {
    scope: Scope;
    /** Undo a side effect outside the database if this transaction doesn't commit. */
    onRollback: (fn: () => void | Promise<void>) => void;
  }) => Promise<T>,
) => Promise<T>;

export type BridgeArgs<P, B> = {
  req: Request;
  requestId: string;
  log: Logger;
  params: Out<P>;
  body: Out<B>;
  identity: ForgeIdentity;
  db: Database;
  user: CurrentUser;
  workspace: { id: string; role: Role; membershipId: string };
  inWorkspace: InWorkspace;
};

export type BridgeOptions<P, B> = {
  permission: Permission;
  params?: P;
  body?: B;
  /** Larger bodies (a CV sent as base64). Default 1 MB. */
  maxBodyBytes?: number;
  /** Accept calls the app makes without a user (Forge triggers). */
  allowApp?: boolean;
  /** Read hints for provisioning from the body (display name, site address). */
  hints?: (body: Out<B>) => { displayName?: string | null; siteUrl?: string | null };
  handler: (a: BridgeArgs<P, B>) => Promise<unknown>;
};

async function readJson(req: Request, maxBytes: number): Promise<unknown> {
  // No body at all is fine for routes whose body is optional (the schema decides).
  if (!req.body) return undefined;
  const type = req.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type)) throw errors.unsupportedMediaType();
  if (Number(req.headers.get("content-length") ?? "0") > maxBytes) throw errors.payloadTooLarge();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw errors.payloadTooLarge();
    }
    chunks.push(value);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (text.trim() === "") return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw errors.validation({ in: "body", issues: [{ path: "", message: "Invalid JSON" }] });
  }
}

function parseWith(schema: Schema | undefined, input: unknown, where: string): unknown {
  if (!schema) return undefined;
  const result = schema.safeParse(input);
  if (!result.success) {
    throw errors.validation({
      in: where,
      issues: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  return result.data;
}

export function withAtlassian<
  P extends Schema | undefined = undefined,
  B extends Schema | undefined = undefined,
>(options: BridgeOptions<P, B>): RouteHandler {
  const handler = async (req: Request, ctx: RouteContext): Promise<Response> => {
    const started = performance.now();
    const incoming = req.headers.get("x-request-id");
    const requestId = incoming && REQUEST_ID_RE.test(incoming) ? incoming : randomUUID();
    const log = getLogger().child({ requestId });
    const fields: Record<string, unknown> = { method: req.method, path: new URL(req.url).pathname };
    let response: Response;
    try {
      const result = await run(req, ctx, requestId, log, fields);
      response = result instanceof Response ? result : json(result ?? {});
    } catch (err) {
      if (isDomainError(err)) {
        response = errorResponse(err);
      } else {
        log.error({ err, ...fields }, "unhandled error");
        response = json(
          { error: { code: "INTERNAL", message: "Something went wrong.", requestId } },
          { status: 500 },
        );
      }
    }
    response.headers.set("x-request-id", requestId);
    response.headers.set("cache-control", "no-store");
    log.info(
      { ...fields, status: response.status, durationMs: Math.round(performance.now() - started) },
      "atlassian request",
    );
    return response;
  };

  async function run(
    req: Request,
    ctx: RouteContext,
    requestId: string,
    log: Logger,
    fields: Record<string, unknown>,
  ): Promise<unknown> {
    const env = getEnv();
    // 1. Authenticate.
    const identity = await authenticateForgeRequest(req, {
      nodeEnv: env.NODE_ENV,
      appId: env.ATLASSIAN_FORGE_APP_ID,
      devSecret: env.ATLASSIAN_BRIDGE_DEV_SECRET,
    });
    if (!identity.accountId && !options.allowApp) {
      throw new DomainError("UNAUTHENTICATED", "This action needs a signed-in Atlassian user.");
    }
    fields.via = identity.via;

    // 2. Params and body.
    const params = parseWith(options.params, await ctx.params, "params") as Out<P>;
    const body = (
      options.body
        ? parseWith(
            options.body,
            await readJson(req, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES),
            "body",
          )
        : undefined
    ) as Out<B>;

    // 3. Workspace, user and membership.
    const db = getDb();
    const member = await provisionBridgeMember(db, identity, options.hints?.(body) ?? {});
    fields.workspaceId = member.workspaceId;
    fields.userId = member.user.id;

    // 4. Permission.
    if (!can(member.role, options.permission)) throw errors.forbidden();

    // 5. Handler.
    const context = { workspaceId: member.workspaceId, userId: member.user.id };
    let audited = false;
    const inWorkspace: InWorkspace = async (fn) => {
      const undo: (() => void | Promise<void>)[] = [];
      try {
        return await withWorkspace(db, context, async (scope) => {
          // App calls leave a trace of their own: the services' audit rows already name the
          // app's user, this one says which bridge call it made.
          if (!identity.accountId && !audited) {
            audited = true;
            await recordAudit(scope, {
              action: "atlassian.app_call",
              resourceType: "workspace",
              resourceId: member.workspaceId,
              metadata: { actor: "app", route: fields.path as string, method: req.method },
            });
          }
          return fn({ scope, onRollback: (f) => void undo.push(f) });
        });
      } catch (err) {
        audited = false;
        for (const f of undo) {
          try {
            await f();
          } catch (e) {
            log.error({ err: e }, "onRollback callback failed");
          }
        }
        throw err;
      }
    };
    return options.handler({
      req,
      requestId,
      log,
      params,
      body,
      identity,
      db,
      user: member.user,
      workspace: { id: member.workspaceId, role: member.role, membershipId: member.membershipId },
      inWorkspace,
    });
  }

  return Object.assign(handler, { [WITH_API]: true as const, [WITH_ATLASSIAN]: true as const });
}

/** Path params: Atlassian IDs are opaque short strings (Jira and Confluence use digits). */
export const atlassianId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, "Use the Atlassian ID");
