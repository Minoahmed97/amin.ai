import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";

const createSchema = z.object({ title: z.string().trim().min(1).max(200) }).strict();

export async function GET(request: Request) {
  if (!requestHasValidSession(request)) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  }
  try {
    const sql = getDb();
    const rows = await sql`
      select id::text, title, summary, created_at, updated_at
      from cases order by updated_at desc limit 200
    `;
    return NextResponse.json({ cases: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل سجل القضايا." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!requestHasValidSession(request)) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });
  }
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "اسم القضية غير صالح." }, { status: 400 });
  }
  try {
    const sql = getDb();
    const rows = await sql`
      insert into cases (title) values (${parsed.data.title})
      returning id::text, title, summary, created_at, updated_at
    `;
    return NextResponse.json(rows[0], { status: 201 });
  } catch {
    return NextResponse.json({ error: "تعذر إنشاء ملف القضية." }, { status: 503 });
  }
}
