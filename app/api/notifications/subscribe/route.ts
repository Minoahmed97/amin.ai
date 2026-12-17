import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requestHasValidSession } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(4000),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(10).max(500),
  }).strict(),
}).strict();

export async function POST(request: Request) {
  if (!requestHasValidSession(request)) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });
  }
  const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "اشتراك الإشعارات غير صالح." }, { status: 400 });

  try {
    const endpointHash = createHash("sha256").update(parsed.data.endpoint).digest("hex");
    const sql = getDb();
    await sql`
      insert into push_subscriptions (endpoint_hash, subscription)
      values (${endpointHash}, ${JSON.stringify(parsed.data)}::jsonb)
      on conflict (endpoint_hash) do update set subscription = excluded.subscription
    `;
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "تعذر حفظ اشتراك الإشعارات." }, { status: 503 });
  }
}
