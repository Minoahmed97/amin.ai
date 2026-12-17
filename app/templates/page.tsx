import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import TemplateManager from "@/components/template-manager";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const cookieStore = await cookies();
  let valid = false;
  try { valid = verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value); } catch { valid = false; }
  if (!valid) redirect("/login");

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/"><div className="brand-mark">أ</div><div>
          <div className="brand-name">أمين</div><div className="brand-subtitle">خزينة النماذج السابقة</div>
        </div></Link>
        <Link className="ghost-button" href="/">الرئيسية</Link>
      </header>
      <section className="container">
        <div className="welcome">
          <div className="eyebrow">أسلوب المحامي الشخصي</div>
          <h1>خزينة النماذج السابقة</h1>
          <p>احفظ نماذج Word القانونية وقوالبك للرجوع إليها. تظل الترويسة جزءاً من ملف القالب ولا تُستخدم في تحليل أسلوب الكتابة.</p>
        </div>
        <TemplateManager />
      </section>
    </main>
  );
}
