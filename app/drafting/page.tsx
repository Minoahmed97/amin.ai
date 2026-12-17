import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import LegalWorkspace from "@/components/legal-workspace";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DraftingPage({
  searchParams,
}: {
  searchParams: Promise<{ caseId?: string }>;
}) {
  const cookieStore = await cookies();
  let valid = false;
  try { valid = verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value); } catch { valid = false; }
  if (!valid) redirect("/login");
  const params = await searchParams;
  const caseId = params.caseId && /^[0-9a-f-]{36}$/i.test(params.caseId) ? params.caseId : undefined;

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/"><div className="brand-mark">أ</div><div>
          <div className="brand-name">أمين</div><div className="brand-subtitle">واجهة الصياغة القانونية</div>
        </div></Link>
        <Link className="ghost-button" href="/cases">سجل القضايا</Link>
      </header>
      <section className="container">
        <div className="welcome">
          <div className="eyebrow">التنفيذ القانوني</div>
          <h1>الصياغة القانونية</h1>
          <p>اختر الصياغة الحرة أو تنفيذ حزمة تفنيد مكتملة. نوع المستند مفتوح، وتظل الوقائع والطلبات مقيدة بما أدخله المحامي.</p>
        </div>
        <LegalWorkspace mode="draft" caseId={caseId} />
      </section>
    </main>
  );
}
