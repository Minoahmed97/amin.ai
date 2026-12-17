import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requestHasValidSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!requestHasValidSession(request)) {
    return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  }
  try {
    const sql = getDb();
    const templates = await sql`
      select id::text, title, original_name, created_at
      from writing_templates order by created_at desc limit 200
    `;
    return NextResponse.json({ templates }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "تعذر تحميل خزينة النماذج." }, { status: 503 });
  }
}
