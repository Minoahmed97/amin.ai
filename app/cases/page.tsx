import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import CaseManager from "@/components/case-manager";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

type CaseItem = { id: string; title: string; summary: string; created_at: string };

export default async function CasesPage() {
  const cookieStore = await cookies();
  let valid = false;
  try { valid = verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value); } catch { valid = false; }
  if (!valid) redirect("/login");

  let cases: CaseItem[] = [];
  let databaseUnavailable = false;
  try {
    const sql = getDb();
    cases = await sql`
      select id::text, title, summary, created_at
      from cases order by updated_at desc limit 200
    ` as unknown as CaseItem[];
  } catch {
    databaseUnavailable = true;
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <div className="brand-mark">أ</div>
          <div><div className="brand-name">أمين</div><div className="brand-subtitle">سجل القضايا المتداولة</div></div>
        </Link>
        <Link className="ghost-button" href="/">الصفحة الرئيسية</Link>
      </header>
      <section className="container">
        <div className="welcome">
          <div className="eyebrow">ملفات العمل القانونية</div>
          <h1>سجل القضايا المتداولة</h1>
          <p>كل قضية لها ملف مستقل تُحفظ فيه الأوراق والوقائع والنتائج وسجل العمل، لتستطيع الرجوع إليها دون إعادة رفع المستندات.</p>
        </div>
        {databaseUnavailable
          ? <div className="error-message">قاعدة البيانات غير متصلة بعد. اربط DATABASE_URL ونفّذ database/schema.sql.</div>
          : <CaseManager cases={cases} />}
      </section>
    </main>
  );
}
