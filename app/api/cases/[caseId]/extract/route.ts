import { NextResponse } from "next/server";
import { z } from "zod";
import { start } from "workflow/api";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";
import { caseFileExtractionWorkflow } from "@/workflows/case-file-extraction";

export const runtime = "nodejs";
export const maxDuration = 30;
const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ caseId: string }> }
) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { caseId } = await context.params;
  if (!uuidSchema.safeParse(caseId).success) return NextResponse.json({ error: "رقم القضية غير صالح." }, { status: 400 });
  try {
    const sql = getDb();
    const cases = await sql`
      select id::text, title, summary, facts, requests
      from cases where id = ${caseId}::uuid limit 1
    `;
    const record = cases[0] as {
      id: string; title: string; summary: string; facts: string; requests: string;
    } | undefined;
    if (!record) return NextResponse.json({ error: "القضية غير موجودة." }, { status: 404 });

    const fileRows = await sql`
      select id::text, original_name, extraction_status, extracted_text
      from case_files where case_id = ${caseId}::uuid
      order by created_at asc
    `;
    const extractedText = (fileRows as Array<{ original_name: string; extraction_status: string; extracted_text: string }>)
      .filter((file) => file.extraction_status === "completed" && file.extracted_text.trim())
      .map((file) => "المستند: " + file.original_name + "\n" + file.extracted_text)
      .join("\n\n");

    return NextResponse.json({
      case: record,
      files: fileRows,
      extractedText,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل نصوص القضية." }, { status: 503 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ caseId: string }> }
) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });
  const { caseId } = await context.params;
  if (!uuidSchema.safeParse(caseId).success) return NextResponse.json({ error: "رقم القضية غير صالح." }, { status: 400 });

  let sql: ReturnType<typeof getDb> | undefined;
  let jobId: string | undefined;
  try {
    sql = getDb();
    const cases = await sql`select id from cases where id = ${caseId}::uuid limit 1`;
    if (!cases.length) return NextResponse.json({ error: "القضية غير موجودة." }, { status: 404 });

    const active = await sql`
      select id::text, workflow_run_id, status from legal_jobs
      where case_id = ${caseId}::uuid and job_type = 'extract'
        and status in ('queued','running','waiting')
      order by created_at desc limit 1
    `;
    if (active.length) {
      return NextResponse.json({ jobId: (active[0] as { id: string }).id, status: "running" }, { status: 202 });
    }

    const pending = await sql`
      select count(*)::int as total from case_files
      where case_id = ${caseId}::uuid and extraction_status in ('pending','failed')
    `;
    const pendingCount = Number((pending[0] as { total?: number } | undefined)?.total || 0);
    if (pendingCount === 0) {
      return NextResponse.json({ error: "لا توجد ملفات معلقة للاستخراج." }, { status: 409 });
    }

    const created = await sql`
      insert into legal_jobs (case_id, job_type, source_mode, status, input_payload)
      values (
        ${caseId}::uuid, 'extract', 'files', 'queued',
        ${JSON.stringify({ prompt: "استخراج أوراق القضية", pendingFiles: pendingCount })}::jsonb
      )
      returning id::text
    `;
    jobId = String((created[0] as { id: string }).id);
    const run = await start(caseFileExtractionWorkflow, [caseId, jobId]);
    await sql`
      update legal_jobs set workflow_run_id = ${run.runId}, updated_at = now()
      where id = ${jobId}::uuid
    `;
    return NextResponse.json({ jobId, runId: run.runId, status: "queued", pendingFiles: pendingCount }, { status: 202 });
  } catch {
    if (jobId && sql) {
      await sql`update legal_jobs set status = 'failed', error_code = 'EXTRACTION_START_FAILED', updated_at = now() where id = ${jobId}::uuid`.catch(() => undefined);
    }
    return NextResponse.json({ error: "تعذر بدء استخراج الملفات." }, { status: 503 });
  }
}
