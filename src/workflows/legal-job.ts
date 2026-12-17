import { neon } from "@neondatabase/serverless";
import { runGemini, type InlineImage } from "@/lib/gemini/client";
import { buildLegalPrompt } from "@/lib/legal-prompts";
import { notifyTaskCompletion } from "@/lib/push";

type LegalJobType = "deconstruct" | "draft" | "extract" | "chat";
type SourceMode = "free" | "deconstruct" | "files" | "chat";
type JobInput = { prompt: string; documentType?: string; images?: InlineImage[] };
type JobRow = { id: string; job_type: LegalJobType; source_mode: SourceMode; input_payload: JobInput };

function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL_MISSING");
  return neon(url);
}

async function loadLegalJob(jobId: string): Promise<JobRow | null> {
  "use step";
  const sql = db();
  const rows = await sql`
    select id::text, job_type, source_mode, input_payload
    from legal_jobs where id = ${jobId}::uuid limit 1
  `;
  return (rows[0] as unknown as JobRow | undefined) ?? null;
}

async function setLegalJobRunning(jobId: string): Promise<void> {
  "use step";
  const sql = db();
  await sql`
    update legal_jobs
    set status = 'running', error_code = null, updated_at = now()
    where id = ${jobId}::uuid and status not in ('completed','cancelled')
  `;
  await sql`
    insert into legal_job_events (job_id, event_type, details)
    values (${jobId}::uuid, 'started', '{}'::jsonb)
  `;
}

async function generateLegalSegment(
  jobId: string,
  purpose: "general" | "vision",
  prompt: string,
  images: InlineImage[] | undefined,
  segment: number
): Promise<{ needsContinuation: boolean; characters: number }> {
  "use step";
  const sql = db();
  const result = await runGemini({ purpose, prompt, images });
  const needsContinuation = result.text.includes("[استكمال مطلوب]");
  const cleanText = result.text.replace(/\s*\[استكمال مطلوب\]\s*$/u, "").trimEnd();
  await sql`
    update legal_jobs
    set result_text = case
          when ${segment} = 0 then ${cleanText}
          else result_text || chr(10) || ${cleanText}
        end,
        progress = jsonb_build_object(
          'segment', ${segment + 1},
          'model', ${result.model},
          'keyIndex', ${result.keyIndex},
          'continuationRequired', ${needsContinuation}
        ),
        updated_at = now()
    where id = ${jobId}::uuid
  `;
  await sql`
    insert into legal_job_events (job_id, event_type, details)
    values (
      ${jobId}::uuid,
      'segment_completed',
      jsonb_build_object('segment', ${segment + 1}, 'characters', length(${cleanText}), 'model', ${result.model})
    )
  `;
  return { needsContinuation, characters: cleanText.length };
}

async function readLegalJobResult(jobId: string): Promise<string> {
  "use step";
  const sql = db();
  const rows = await sql`select result_text from legal_jobs where id = ${jobId}::uuid`;
  return String((rows[0] as { result_text?: string } | undefined)?.result_text || "");
}

async function completeLegalJob(jobId: string, status: "completed" | "partial"): Promise<void> {
  "use step";
  const sql = db();
  await sql`
    update legal_jobs
    set status = ${status}, completed_at = now(), updated_at = now()
    where id = ${jobId}::uuid
  `;
  await sql`
    insert into legal_job_events (job_id, event_type, details)
    values (${jobId}::uuid, ${status}, '{}'::jsonb)
  `;
}

async function failLegalJob(jobId: string): Promise<void> {
  "use step";
  const sql = db();
  await sql`
    update legal_jobs
    set status = 'failed', error_code = 'WORKFLOW_STEP_FAILED', updated_at = now()
    where id = ${jobId}::uuid and status <> 'completed'
  `;
  await sql`
    insert into legal_job_events (job_id, event_type, details)
    values (${jobId}::uuid, 'failed', '{"code":"WORKFLOW_STEP_FAILED"}'::jsonb)
  `;
}

async function recordAuxiliaryFailure(jobId: string, operation: string): Promise<void> {
  "use step";
  const sql = db();
  await sql`
    insert into legal_job_events (job_id, event_type, details)
    values (
      ${jobId}::uuid,
      'auxiliary_step_failed',
      jsonb_build_object('operation', ${operation})
    )
  `;
}

async function finalizeCaseArtifacts(jobId: string): Promise<void> {
  "use step";
  const sql = db();
  const rows = await sql`
    select id::text, case_id::text, job_type, input_payload, result_text
    from legal_jobs where id = ${jobId}::uuid limit 1
  `;
  const job = rows[0] as {
    id: string; case_id: string | null; job_type: LegalJobType;
    input_payload: { documentType?: string }; result_text: string;
  } | undefined;
  if (!job || !job.case_id) return;

  if (job.job_type === "draft") {
    const title = job.input_payload.documentType || "الصياغة القانونية النهائية";
    const documentType = job.input_payload.documentType || "مستند قانوني";
    await sql`
      insert into legal_documents (case_id, job_id, title, document_type, body)
      values (${job.case_id}::uuid, ${job.id}::uuid, ${title}, ${documentType}, ${job.result_text})
      on conflict (job_id) where job_id is not null
      do update set body = excluded.body, title = excluded.title, document_type = excluded.document_type
    `;
    return;
  }

  if (job.job_type === "deconstruct") {
    const caseRows = await sql`select summary from cases where id = ${job.case_id}::uuid limit 1`;
    const previousSummary = String((caseRows[0] as { summary?: string } | undefined)?.summary || "");
    const report = job.result_text.length > 26000
      ? job.result_text.slice(0, 13000) + "\\n[مقتطف من وسط التقرير محذوف لتقليل طول الملخص]\\n" + job.result_text.slice(-13000)
      : job.result_text;
    const summaryResult = await runGemini({
      purpose: "general",
      prompt: [
        "حدّث ملخصاً سياقياً موجزاً لملف قضية مصرية بناءً على ملخص سابق وتقرير تفنيد جديد.",
        "لا تضف أي واقعة أو طلب أو مادة قانونية أو حكم قضائي غير وارد صراحة في النصوص المقدمة.",
        "احتفظ بأسماء الأطراف والتواريخ والأرقام والطلبات والنقاط الإجرائية الهامة كما وردت.",
        "ميّز المعلومات غير المؤكدة أو المتعارضة بوضوح، ولا تعتبر الاستنتاج واقعة ثابتة.",
        "اكتب ملخصاً يصلح كسياق لمتابعة القضية، بحد أقصى 2500 كلمة.",
        "",
        "الملخص السابق:",
        previousSummary || "لا يوجد ملخص سابق.",
        "",
        "تقرير التفنيد الجديد:",
        report,
      ].join("\\n"),
    });
    await sql`
      update cases
      set summary = ${summaryResult.text},
          summary_updated_at = now(),
          updated_at = now()
      where id = ${job.case_id}::uuid
    `;
  }
}

export async function legalJobWorkflow(jobId: string) {
  "use workflow";
  try {
    const job = await loadLegalJob(jobId);
    if (!job) throw new Error("LEGAL_JOB_NOT_FOUND");
    await setLegalJobRunning(jobId);

    const input = job.input_payload;
    const basePrompt = buildLegalPrompt({
      jobType: job.job_type,
      sourceMode: job.source_mode,
      prompt: input.prompt,
      documentType: input.documentType,
    });
    const purpose = job.job_type === "extract" ? "vision" : "general";
    const maxSegments = 6;
    let continuationRequired = true;
    let segment = 0;
    let priorText = "";

    while (continuationRequired && segment < maxSegments) {
      const prompt = segment === 0
        ? basePrompt
        : [
            "استكمل النص القانوني السابق من آخر كلمة دون إعادة ما سبق أو تلخيصه.",
            "لا تغير أسماء الأطراف أو الوقائع أو الطلبات أو المراجع.",
            "عند اكتمال النص تماماً لا تضع علامة الاستكمال.",
            "النص السابق حتى الآن:",
            priorText.slice(-9000),
            "ابدأ من الموضع التالي مباشرة:",
          ].join("\n\n");

      const result = await generateLegalSegment(
        jobId,
        purpose,
        prompt,
        segment === 0 ? input.images : undefined,
        segment
      );
      continuationRequired = result.needsContinuation;
      segment += 1;
      if (continuationRequired) priorText = await readLegalJobResult(jobId);
    }

    const finalStatus = continuationRequired ? "partial" : "completed";
    await completeLegalJob(jobId, finalStatus);
    if (finalStatus === "completed") {
      try {
        await finalizeCaseArtifacts(jobId);
      } catch {
        await recordAuxiliaryFailure(jobId, "case-artifacts");
      }
      try {
        await notifyTaskCompletion(jobId, "اكتملت المهمة القانونية", "أصبحت نتيجة المهمة محفوظة وجاهزة للعرض داخل أمين.");
      } catch {
        await recordAuxiliaryFailure(jobId, "push-notification");
      }
    }
    return { jobId, status: finalStatus, segments: segment };
  } catch (error) {
    await failLegalJob(jobId);
    throw error;
  }
}
