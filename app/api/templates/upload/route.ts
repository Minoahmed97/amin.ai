import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";
const payloadSchema = z.object({ title: z.string().trim().min(1).max(200) }).strict();

export async function POST(request: Request) {
  if (!requestHasValidSession(request)) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  }
  let body: HandleUploadBody;
  try { body = await request.json() as HandleUploadBody; }
  catch { return NextResponse.json({ error: "بيانات الرفع غير صالحة." }, { status: 400 }); }

  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const parsed = payloadSchema.safeParse(JSON.parse(clientPayload || "null"));
        if (!parsed.success) throw new Error("INVALID_TEMPLATE_METADATA");
        const normalized = pathname.replace(/\\/g, "/");
        if (!normalized.startsWith("templates/") || normalized.includes("..")) {
          throw new Error("INVALID_TEMPLATE_PATH");
        }
        const extension = normalized.slice(normalized.lastIndexOf(".")).toLowerCase();
        if (extension !== ".docx" && extension !== ".doc") throw new Error("TEMPLATE_MUST_BE_WORD");
        return {
          allowedContentTypes: [
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/octet-stream",
          ],
          maximumSizeInBytes: 25 * 1024 * 1024,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ title: parsed.data.title }),
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const metadata = payloadSchema.safeParse(JSON.parse(tokenPayload || "null"));
        if (!metadata.success) throw new Error("INVALID_TEMPLATE_CALLBACK");
        const sql = getDb();
        await sql`
          insert into writing_templates (title, original_name, blob_pathname)
          values (${metadata.data.title}, ${blob.pathname.split("/").pop() || metadata.data.title}, ${blob.pathname})
          on conflict (blob_pathname) do nothing
        `;
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = message.includes("INVALID_") || message.includes("TEMPLATE_") ? 400 : 503;
    return NextResponse.json({ error: "تعذر رفع النموذج.", code: status === 400 ? message : "TEMPLATE_UPLOAD_FAILED" }, { status });
  }
}
