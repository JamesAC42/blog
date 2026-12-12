import "server-only";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";

/** JSON error in the shape of ApiError. */
export function fail(error: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store" } });
}
export function ok<T>(body: T, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Parse a JSON body with a schema; returns the value or a 400 response. */
export async function body<T>(request: Request, schema: ZodType<T>): Promise<{ data: T } | { res: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { res: fail("the request body is not JSON", 400) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { res: invalid(parsed.error) };
  return { data: parsed.data };
}

export function invalid(err: ZodError) {
  return fail("some values are not valid", 400, { issues: err.issues.map((i) => ({ path: i.path, message: i.message })) });
}

/** Wrap a handler body: zod errors become 400, anything else a logged 500 with a generic message. */
export async function guard(name: string, fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ZodError) return invalid(e);
    console.error(`[admin] ${name} failed: ${e instanceof Error ? e.message : String(e)}`);
    return fail("the server could not do that. try again", 500);
  }
}
