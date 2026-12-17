import { NextResponse } from "next/server";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions, validateLoginCredentials } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "طلب غير مسموح." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "بيانات الطلب غير صالحة." }, { status: 400 });
  }

  const data = body as { username?: unknown; password?: unknown };
  if (typeof data.username !== "string" || typeof data.password !== "string" ||
      data.username.length > 120 || data.password.length > 256) {
    return NextResponse.json({ error: "بيانات الدخول غير صحيحة." }, { status: 400 });
  }

  try {
    const accepted = validateLoginCredentials(data.username, data.password);
    if (!accepted) {
      return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, { status: 401 });
    }
    const response = NextResponse.json({ success: true });
    response.cookies.set(SESSION_COOKIE, createSessionToken(data.username), sessionCookieOptions);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_ENV_NOT_CONFIGURED") {
      return NextResponse.json({ error: "لم يتم إعداد بيانات الدخول على الخادم بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر إنشاء جلسة آمنة. راجع إعدادات الخادم." }, { status: 503 });
  }
}
