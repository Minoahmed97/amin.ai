import { NextResponse } from "next/server";
import { z } from "zod";
import { start } from "workflow/api";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";
import { legalJobWorkflow } from "@/workflows/legal-job";

export const runtime = "nodejs";
export const maxDuration = 30;

const jobTypes = ["deconstruct", "draft", "extract", "chat"] as const;
const requestSchema = z.object({
  jobType: z.enum(jobTypes),
  sourceMode: z.enum(["free", "deconstruct", "files", "chat"]),
  caseId: z.string().uuid().optional(),
  sourceJobId: z.string().uuid().optional(),
  prompt: z.string().trim().min(1).max(120000),
  documentType: z.string().trim().max(300).optional(),
}).strict();

export async function GET(request: Request) {
  if (!requestHasValidSession(request)) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  }
  const url = new URL(request.url);
  const requestedType = url.searchParams.get("jobType");
  const requestedCase = url.searchParams.get("caseId");
  const parentJobId = url.searchParams.get("parentJobId");
  const validType = requestedType ? z.enum(jobTypes).safeParse(requestedType) : { success: true as const, data: null };
  if (!validType.success) return NextResponse.json({ error: "نوع المهمة غير صالح." }, { status: 400 });
  if (requestedCase && !z.string().uuid().safeParse(requestedCase).success) return NextResponse.json({ error: "رقم القضية غير صالح." }, { status: 400 });
  if (parentJobId && !z.string().uuid().safeParse(parentJobId).success) return NextResponse.json({ error: "رقم المهمة الأصلية غير صالح." }, { status: 400 });

  try {
    const sql = getDb();
    const jobs = await sql`
      select id::text, case_id::text, job_type, source_mode, status,
             result_text, progress, error_code, updated_at, completed_at,
             input_payload->>'parentJobId' as parent_job_id,
             input_payload->>'operation' as operation,
             input_payload->>'userMessage' as user_message
      from legal_jobs
      where (${validType.data}::text is null or job_type = ${validType.data}::text)
        and (${requestedCase}::uuid is null or case_id = ${requestedCase}::uuid)
        and (${parentJobId}::uuid is null or input_payload->>'parentJobId' = ${parentJobId})
      order by created_at desc limit 30
    `;
    return NextResponse.json({ jobs }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل المهام السابقة." }, { status: 503 });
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

  const raw = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "بيانات المهمة غير صالحة.", issues: parsed.error.issues }, { status: 400 });
  }
  if ((parsed.data.sourceMode === "deconstruct") !== Boolean(parsed.data.sourceJobId) ||
      (parsed.data.sourceMode === "deconstruct" && parsed.data.jobType !== "draft")) {
    return NextResponse.json({ error: "يجب تحديد تقرير التفنيد عند استخدام مسار التنفيذ." }, { status: 400 });
  }

  let jobId: string | undefined;
  let sql: ReturnType<typeof getDb> | undefined;
  try {
    sql = getDb();
    let prompt = parsed.data.prompt;

    // Bring only the rolling case summary and documents added after the last summary.
    // Earlier file text is not resent on every follow-up, preventing prompt inflation.
    if (parsed.data.caseId && parsed.data.sourceMode !== "deconstruct") {
      const caseRows = await sql`
        select summary, summary_updated_at
        from cases where id = ${parsed.data.caseId}::uuid limit 1
      `;
      const caseContext = caseRows[0] as { summary?: string; summary_updated_at?: string | null } | undefined;
      if (!caseContext) return NextResponse.json({ error: "ملف القضية غير موجود." }, { status: 404 });
      if (parsed.data.jobType === "deconstruct") {
        const unfinished = await sql`
          select count(*)::int as total from case_files
          where case_id = ${parsed.data.caseId}::uuid
            and extraction_status in ('pending','processing')
        `;
        if (Number((unfinished[0] as { total?: number } | undefined)?.total || 0) > 0) {
          return NextResponse.json({ error: "لا يزال استخراج بعض الملفات جارياً. انتظر اكتماله ثم ابدأ التفنيد." }, { status: 409 });
        }
      }
      let newFileText = "";
      if (parsed.data.jobType === "deconstruct") {
        const fileRows = await sql`
          select original_name, extracted_text
          from case_files
          where case_id = ${parsed.data.caseId}::uuid
            and extraction_status = 'completed'
            and (${caseContext.summary_updated_at ?? null}::timestamptz is null
              or coalesce(extracted_at, created_at) > ${caseContext.summary_updated_at ?? null}::timestamptz)
          order by created_at asc
        `;
        newFileText = (fileRows as Array<{ original_name: string; extracted_text: string }>)
          .map((file) => "المستند الجديد: " + file.original_name + "\\n" + file.extracted_text)
          .join("\\n\\n");
      }
      prompt = [
        caseContext.summary ? "ملخص سياق القضية المعتمد حتى آخر تحديث:\\n" + caseContext.summary : "",
        newFileText ? "النصوص المستخرجة من المستندات الجديدة فقط:\\n" + newFileText : "",
        parsed.data.prompt,
      ].filter(Boolean).join("\\n\\n");
    }

    if (parsed.data.sourceMode === "deconstruct" && parsed.data.sourceJobId) {
      const sourceRows = await sql`
        select result_text, case_id::text
        from legal_jobs
        where id = ${parsed.data.sourceJobId}::uuid
          and job_type = 'deconstruct' and status = 'completed'
        limit 1
      `;
      const source = sourceRows[0] as { result_text: string; case_id: string | null } | undefined;
      if (!source || !source.result_text.trim()) return NextResponse.json({ error: "تقرير التفنيد المحدد غير مكتمل أو غير موجود." }, { status: 409 });
      if (parsed.data.caseId && source.case_id !== parsed.data.caseId) return NextResponse.json({ error: "تقرير التفنيد لا ينتمي إلى ملف القضية المحدد." }, { status: 409 });
      prompt = [
        "حزمة التنفيذ القانونية المعتمدة من واجهة التفنيد (مصدرها التقرير المحدد، ويجب تنفيذها كما هي دون إعادة تحليل القضية):",
        source.result_text, "", "تعليمات المحامي الإضافية للصياغة:", parsed.data.prompt,
      ].join("\n");
    }

    const rows = await sql`
      insert into legal_jobs (case_id, job_type, source_mode, status, input_payload)
      values (
        ${parsed.data.caseId ?? null}::uuid,
        ${parsed.data.jobType},
        ${parsed.data.sourceMode},
        'queued',
        ${JSON.stringify({ prompt, documentType: parsed.data.documentType, sourceJobId: parsed.data.sourceJobId })}::jsonb
      )
      returning id::text
    `;
    jobId = String((rows[0] as { id: string }).id);

    const run = await start(legalJobWorkflow, [jobId]);
    await sql`update legal_jobs set workflow_run_id = ${run.runId}, updated_at = now() where id = ${jobId}::uuid`;
    return NextResponse.json({ jobId, runId: run.runId, status: "queued" }, { status: 202 });
  } catch (error) {
    if (jobId && sql) {
      await sql`update legal_jobs set status = 'failed', error_code = 'JOB_START_FAILED', updated_at = now() where id = ${jobId}::uuid and status = 'queued'`.catch(() => undefined);
    }
    const code = error instanceof Error ? error.message : "JOB_START_FAILED";
    return NextResponse.json({ error: "تعذر بدء المهمة.", code: code === "DATABASE_URL_MISSING" ? code : "JOB_START_FAILED" }, { status: 503 });
  }
}
