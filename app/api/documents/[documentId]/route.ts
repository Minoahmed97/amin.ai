import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";
const idSchema = z.string().uuid();
const updateSchema = z.object({
  title: z.string().trim().min(1).max(250),
  documentType: z.string().trim().max(300),
  body: z.string().max(300000),
}).strict();

export async function GET(
  request: Request,
  context: { params: Promise<{ documentId: string }> }
) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { documentId } = await context.params;
  if (!idSchema.safeParse(documentId).success) return NextResponse.json({ error: "رقم المستند غير صالح." }, { status: 400 });
  try {
    const sql = getDb();
    const rows = await sql`
      select id::text, case_id::text, title, document_type, body, created_at
      from legal_documents where id = ${documentId}::uuid limit 1
    `;
    if (!rows.length) return NextResponse.json({ error: "المستند غير موجود." }, { status: 404 });
    return NextResponse.json(rows[0], { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل المستند." }, { status: 503 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ documentId: string }> }
) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });
  const { documentId } = await context.params;
  if (!idSchema.safeParse(documentId).success) return NextResponse.json({ error: "رقم المستند غير صالح." }, { status: 400 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "بيانات التحديث غير صالحة." }, { status: 400 });
  try {
    const sql = getDb();
    const rows = await sql`
      update legal_documents
      set title = ${parsed.data.title},
          document_type = ${parsed.data.documentType},
          body = ${parsed.data.body}
      where id = ${documentId}::uuid
      returning id::text, case_id::text, title, document_type, body, created_at
    `;
    if (!rows.length) return NextResponse.json({ error: "المستند غير موجود." }, { status: 404 });
    return NextResponse.json(rows[0]);
  } catch {
    return NextResponse.json({ error: "تعذر تحديث المستند." }, { status: 503 });
  }
}
