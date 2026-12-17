import { get, del } from "@vercel/blob";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";
const idSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ templateId: string }> }
) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { templateId } = await context.params;
  if (!idSchema.safeParse(templateId).success) return NextResponse.json({ error: "رقم النموذج غير صالح." }, { status: 400 });

  try {
    const sql = getDb();
    const rows = await sql`
      select title, original_name, blob_pathname from writing_templates
      where id = ${templateId}::uuid limit 1
    `;
    const template = rows[0] as { title: string; original_name: string; blob_pathname: string } | undefined;
    if (!template) return NextResponse.json({ error: "النموذج غير موجود." }, { status: 404 });
    const blob = await get(template.blob_pathname, { access: "private" });
    if (!blob || blob.statusCode !== 200) return NextResponse.json({ error: "تعذر فتح النموذج." }, { status: 404 });
    return new NextResponse(blob.stream, {
      headers: {
        "Content-Type": blob.blob.contentType || "application/octet-stream",
        "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(template.original_name),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "تعذر فتح النموذج." }, { status: 503 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ templateId: string }> }
) {
  if (!requestHasValidSession(request)) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });
  const { templateId } = await context.params;
  if (!idSchema.safeParse(templateId).success) return NextResponse.json({ error: "رقم النموذج غير صالح." }, { status: 400 });

  try {
    const sql = getDb();
    const rows = await sql`
      select blob_pathname from writing_templates where id = ${templateId}::uuid limit 1
    `;
    const template = rows[0] as { blob_pathname: string } | undefined;
    if (!template) return NextResponse.json({ error: "النموذج غير موجود." }, { status: 404 });
    await del(template.blob_pathname, { access: "private" });
    await sql`delete from writing_templates where id = ${templateId}::uuid`;
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "تعذر حذف النموذج." }, { status: 503 });
  }
}
