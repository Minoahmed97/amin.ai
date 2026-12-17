import { NextResponse } from "next/server";
import { z } from "zod";
import { start } from "workflow/api";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";
import { legalJobWorkflow } from "@/workflows/legal-job";

export const runtime = "nodejs";
export const maxDuration = 30;

const inputSchema = z.object({
  operation: z.enum(["edit", "question", "extract"]),
  message: z.string().trim().min(1).max(12000),
}).strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });

  const { jobId } = await context.params;
  if (!z.string().uuid().safeParse(jobId).success) return NextResponse.json({ error: "رقم المهمة غير صالح." }, { status: 400 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "رسالة الشات غير صالحة." }, { status: 400 });

  let sql: ReturnType<typeof getDb> | undefined;
  let chatJobId: string | undefined;
  try {
    sql = getDb();
    const rows = await sql`
      select id::text, case_id::text, job_type, status, result_text
      from legal_jobs
      where id = ${jobId}::uuid limit 1
    `;
    const source = rows[0] as {
      id: string; case_id: string | null; job_type: string; status: string; result_text: string;
    } | undefined;
    if (!source || !["deconstruct", "draft"].includes(source.job_type)) {
      return NextResponse.json({ error: "المهمة الأصلية غير صالحة للشات." }, { status: 404 });
    }
    if (source.status !== "completed" || !source.result_text.trim()) {
      return NextResponse.json({ error: "لا يمكن فتح الشات قبل اكتمال النتيجة." }, { status: 409 });
    }

    const instructions = parsed.data.operation === "edit"
      ? [
          "طلب المحامي هو تعديل النص القانوني أدناه.",
          "نفذ التعديل المحدد فقط مع المحافظة على باقي النص والوقائع والطلبات والمراجع كما هي.",
          "أخرج النص الكامل بعد التعديل فقط دون مقدمة أو شرح أو عناوين خارج المستند.",
          "لا تختلق واقعة أو مادة قانونية أو حكمًا قضائيًا. إن كان الطلب يتطلب واقعة أو مرجعًا غير موجود، اتركه كما هو أو ضع موضع نقص واضحًا.",
        ]
      : parsed.data.operation === "extract"
        ? [
            "استخرج من النص القانوني أدناه الجزء الذي طلبه المحامي فقط.",
            "لا تضف شرحاً أو معلومات ليست في النص.",
            "إذا لم يوجد الجزء المطلوب فقل ذلك بوضوح.",
          ]
        : [
            "أجب عن سؤال المحامي بالاستناد إلى النص القانوني أدناه فقط.",
            "ميّز ما ورد في النص عما يحتاج إلى تحقق خارجي، ولا تخترع مراجع أو وقائع.",
          ];
    const prompt = [
      "وظيفة الشات: " + parsed.data.operation,
      ...instructions,
      "",
      "طلب المحامي:",
      parsed.data.message,
      "",
      "النص القانوني المرتبط بالمحادثة:",
      source.result_text,
    ].join("\n");

    const created = await sql`
      insert into legal_jobs (case_id, job_type, source_mode, status, input_payload)
      values (
        ${source.case_id}::uuid, 'chat', 'chat', 'queued',
        ${JSON.stringify({
          prompt,
          parentJobId: source.id,
          operation: parsed.data.operation,
          userMessage: parsed.data.message,
        })}::jsonb
      )
      returning id::text
    `;
    chatJobId = String((created[0] as { id: string }).id);
    const run = await start(legalJobWorkflow, [chatJobId]);
    await sql`
      update legal_jobs set workflow_run_id = ${run.runId}, updated_at = now()
      where id = ${chatJobId}::uuid
    `;
    return NextResponse.json({ jobId: chatJobId, runId: run.runId, status: "queued" }, { status: 202 });
  } catch {
    if (chatJobId && sql) {
      await sql`
        update legal_jobs set status = 'failed', error_code = 'CHAT_START_FAILED', updated_at = now()
        where id = ${chatJobId}::uuid
      `.catch(() => undefined);
    }
    return NextResponse.json({ error: "تعذر بدء طلب الشات." }, { status: 503 });
  }
}
