import { get } from "@vercel/blob";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";
const idSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  if (!requestHasValidSession(request)) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  }
  const { fileId } = await context.params;
  if (!idSchema.safeParse(fileId).success) {
    return NextResponse.json({ error: "رقم الملف غير صالح." }, { status: 400 });
  }

  try {
    const sql = getDb();
    const rows = await sql`
      select original_name, mime_type, blob_pathname
      from case_files where id = ${fileId}::uuid limit 1
    `;
    const file = rows[0] as { original_name: string; mime_type: string; blob_pathname: string } | undefined;
    if (!file) return NextResponse.json({ error: "الملف غير موجود." }, { status: 404 });

    const blob = await get(file.blob_pathname, { access: "private" });
    if (!blob || blob.statusCode !== 200) {
      return NextResponse.json({ error: "تعذر استرجاع الملف." }, { status: 404 });
    }
    return new NextResponse(blob.stream, {
      headers: {
        "Content-Type": file.mime_type || blob.blob.contentType,
        "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(file.original_name),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "تعذر استرجاع الملف." }, { status: 503 });
  }
}
