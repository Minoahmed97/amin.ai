import { NextResponse } from "next/server";
import { z } from "zod";
import { start } from "workflow/api";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";
import { legalJobWorkflow } from "@/workflows/legal-job";

export const runtime = "nodejs";
export const maxDuration = 30;

const requestSchema = z.object({
  jobType: z.enum(["deconstruct", "draft", "extract", "chat"]),
  sourceMode: z.enum(["free", "deconstruct", "files", "chat"]),
  caseId: z.string().uuid().optional(),
  prompt: z.string().trim().min(1).max(120000),
  documentType: z.string().trim().max(300).optional(),
}).strict();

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

  try {
    const sql = getDb();
    const rows = await sql`
      insert into legal_jobs (case_id, job_type, source_mode, status, input_payload)
      values (
        ${parsed.data.caseId ?? null}::uuid,
        ${parsed.data.jobType},
        ${parsed.data.sourceMode},
        'queued',
        ${JSON.stringify({
          prompt: parsed.data.prompt,
          documentType: parsed.data.documentType,
        })}::jsonb
      )
      returning id::text
    `;
    const jobId = String((rows[0] as { id: string }).id);

    const run = await start(legalJobWorkflow, [jobId]);
    await sql`
      update legal_jobs set workflow_run_id = ${run.runId}, updated_at = now()
      where id = ${jobId}::uuid
    `;
    return NextResponse.json({ jobId, runId: run.runId, status: "queued" }, { status: 202 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "JOB_START_FAILED";
    const safeCode = code === "DATABASE_URL_MISSING" ? code : "JOB_START_FAILED";
    return NextResponse.json({ error: "تعذر بدء المهمة.", code: safeCode }, { status: 503 });
  }
}
