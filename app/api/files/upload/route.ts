import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";
export const maxDuration = 30;

const uploadPayloadSchema = z.object({ caseId: z.string().uuid() }).strict();
const allowedTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
const allowedExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".pdf", ".doc", ".docx"]);

export async function POST(request: Request) {
  let body: HandleUploadBody;
  try {
    body = await request.json() as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "بيانات رفع الملف غير صالحة." }, { status: 400 });
  }

  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!requestHasValidSession(request)) throw new Error("UNAUTHORIZED_UPLOAD");

        let rawPayload: unknown;
        try { rawPayload = JSON.parse(clientPayload || ""); } catch { throw new Error("INVALID_UPLOAD_CONTEXT"); }
        const parsed = uploadPayloadSchema.safeParse(rawPayload);
        if (!parsed.success) throw new Error("INVALID_UPLOAD_CONTEXT");

        const normalizedPath = pathname.replace(/\\/g, "/");
        const prefix = "cases/" + parsed.data.caseId + "/";
        if (!normalizedPath.startsWith(prefix)) throw new Error("INVALID_UPLOAD_PATH");
        const originalName = normalizedPath.slice(prefix.length);
        if (!originalName || originalName.includes("/") || originalName.includes("..")) {
          throw new Error("INVALID_UPLOAD_FILENAME");
        }
        const extension = originalName.includes(".")
          ? originalName.slice(originalName.lastIndexOf(".")).toLowerCase()
          : "";
        if (!allowedExtensions.has(extension)) throw new Error("FILE_TYPE_NOT_ALLOWED");

        const sql = getDb();
        const cases = await sql`select id from cases where id = ${parsed.data.caseId}::uuid limit 1`;
        if (!cases.length) throw new Error("CASE_NOT_FOUND");

        return {
          access: "private",
          allowedContentTypes: allowedTypes,
          maximumSizeInBytes: 50 * 1024 * 1024,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({
            caseId: parsed.data.caseId,
            originalName,
          }),
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        let metadata: unknown;
        try { metadata = JSON.parse(tokenPayload || ""); } catch { throw new Error("INVALID_UPLOAD_CALLBACK"); }
        const parsed = z.object({
          caseId: z.string().uuid(),
          originalName: z.string().min(1).max(255),
        }).safeParse(metadata);
        if (!parsed.success) throw new Error("INVALID_UPLOAD_CALLBACK");

        const sql = getDb();
        await sql`
          insert into case_files
            (case_id, original_name, mime_type, byte_size, blob_pathname, extraction_status)
          values (
            ${parsed.data.caseId}::uuid,
            ${parsed.data.originalName},
            ${blob.contentType || "application/octet-stream"},
            0,
            ${blob.pathname},
            'pending'
          )
          on conflict (blob_pathname) do nothing
        `;
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const status = code === "UNAUTHORIZED_UPLOAD" ? 401 :
      code === "CASE_NOT_FOUND" ? 404 :
      code.includes("FILE_TYPE") || code.includes("INVALID_") ? 400 : 503;
    return NextResponse.json({ error: "تعذر إتمام رفع الملف.", code: status === 503 ? "UPLOAD_FAILED" : code }, { status });
  }
}
