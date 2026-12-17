import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";

const createSchema = z.object({
  caseId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(250),
  documentType: z.string().trim().max(300).default("مستند قانوني"),
  body: z.string().max(300000),
}).strict();

export async function GET(request: Request) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const url = new URL(request.url);
  const caseId = url.searchParams.get("caseId");
  if (caseId && !z.string().uuid().safeParse(caseId).success) {
    return NextResponse.json({ error: "رقم القضية غير صالح." }, { status: 400 });
  }
  try {
    const sql = getDb();
    const documents = await sql`
      select id::text, case_id::text, title, document_type, created_at
      from legal_documents
      where (${caseId}::uuid is null or case_id = ${caseId}::uuid)
      order by created_at desc limit 100
    `;
    return NextResponse.json({ documents }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل المستندات." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "بيانات المستند غير صالحة." }, { status: 400 });

  try {
    const sql = getDb();
    if (parsed.data.caseId) {
      const cases = await sql`select id from cases where id = ${parsed.data.caseId}::uuid limit 1`;
      if (!cases.length) return NextResponse.json({ error: "ملف القضية غير موجود." }, { status: 404 });
    }
    const rows = await sql`
      insert into legal_documents (case_id, title, document_type, body)
      values (
        ${parsed.data.caseId ?? null}::uuid,
        ${parsed.data.title},
        ${parsed.data.documentType},
        ${parsed.data.body}
      )
      returning id::text, case_id::text, title, document_type, body, created_at
    `;
    return NextResponse.json(rows[0], { status: 201 });
  } catch {
    return NextResponse.json({ error: "تعذر حفظ المستند." }, { status: 503 });
  }
}
