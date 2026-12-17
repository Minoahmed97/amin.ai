import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";
const idSchema = z.string().uuid();
const updateSchema = z.object({ resultText: z.string().min(1).max(300000) }).strict();

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  if (!requestHasValidSession(request)) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  }
  const { jobId } = await context.params;
  if (!idSchema.safeParse(jobId).success) {
    return NextResponse.json({ error: "رقم المهمة غير صالح." }, { status: 400 });
  }
  try {
    const sql = getDb();
    const rows = await sql`
      select id::text, case_id::text, job_type, source_mode, status,
             result_text, progress, error_code, created_at, updated_at, completed_at
      from legal_jobs where id = ${jobId}::uuid limit 1
    `;
    if (!rows.length) return NextResponse.json({ error: "المهمة غير موجودة." }, { status: 404 });
    return NextResponse.json(rows[0], { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر استرجاع حالة المهمة." }, { status: 503 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });
  const { jobId } = await context.params;
  if (!idSchema.safeParse(jobId).success) return NextResponse.json({ error: "رقم المهمة غير صالح." }, { status: 400 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "النص البديل غير صالح." }, { status: 400 });

  try {
    const sql = getDb();
    const rows = await sql`
      update legal_jobs
      set result_text = ${parsed.data.resultText},
          progress = coalesce(progress, '{}'::jsonb) || '{"editedByChat":true}'::jsonb,
          updated_at = now()
      where id = ${jobId}::uuid and job_type in ('deconstruct','draft') and status = 'completed'
      returning id::text, result_text
    `;
    if (!rows.length) return NextResponse.json({ error: "لا يمكن تعديل هذه المهمة أو أنها لم تكتمل." }, { status: 409 });
    await sql`
      insert into legal_job_events (job_id, event_type, details)
      values (${jobId}::uuid, 'edited_by_chat', '{}'::jsonb)
    `;
    return NextResponse.json({ success: true, result: rows[0] });
  } catch {
    return NextResponse.json({ error: "تعذر اعتماد التعديل." }, { status: 503 });
  }
}
