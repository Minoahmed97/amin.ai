import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";
const idSchema = z.string().uuid();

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
