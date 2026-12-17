import { cookies } from "next/headers";
import CaseRename from "@/components/case-rename";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import FileUploader from "@/components/file-uploader";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function CaseDetailPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const cookieStore = await cookies();
  let valid = false;
  try { valid = verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value); } catch { valid = false; }
  if (!valid) redirect("/login");

  const { caseId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(caseId)) notFound();

  let caseRecord: { id: string; title: string; summary: string } | undefined;
  let files: { id: string; original_name: string; mime_type: string; extraction_status: string }[] = [];
  try {
    const sql = getDb();
    const cases = await sql`select id::text, title, summary from cases where id = ${caseId}::uuid limit 1`;
    caseRecord = cases[0] as typeof caseRecord;
    if (caseRecord) {
      files = await sql`
        select id::text, original_name, mime_type, extraction_status
        from case_files where case_id = ${caseId}::uuid order by created_at desc
      ` as unknown as typeof files;
    }
  } catch {
    return (
      <main className="auth-wrap"><section className="auth-card">
        <h1>تعذر تحميل القضية</h1><p>تحقق من اتصال قاعدة البيانات وإعداد المخطط.</p>
        <Link href="/cases">العودة إلى سجل القضايا</Link>
      </section></main>
    );
  }
  if (!caseRecord) notFound();

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/cases">
          <div className="brand-mark">أ</div>
          <div><div className="brand-name">أمين</div><div className="brand-subtitle">ملف القضية</div></div>
        </Link>
        <Link className="ghost-button" href="/cases">كل القضايا</Link>
      </header>
      <section className="container">
        <div className="welcome">
          <div className="eyebrow">ملف القضية المحفوظ</div>
          <h1>{caseRecord.title}</h1>
          <p>{caseRecord.summary || "سيظهر هنا ملخص القضية بعد بدء التحليل."}</p>
        </div>
        <div className="topbar-actions">
          <Link className="ghost-button" href={"/deconstruct?caseId=" + caseId}>فتح التفنيد</Link>
          <Link className="ghost-button" href={"/drafting?caseId=" + caseId}>فتح الصياغة</Link>
        </div>
        <CaseRename caseId={caseId} currentTitle={caseRecord.title} />
        <FileUploader caseId={caseId} />
        <div className="section-heading"><h2>الأوراق المحفوظة</h2><span>{files.length} ملفاً</span></div>
        {files.length === 0 ? <div className="security-note">لم تُرفع أوراق لهذه القضية بعد.</div> : (
          <div className="module-grid">
            {files.map((file) => (
              <article className="module-card" key={file.id}>
                <div className="module-icon" aria-hidden="true">▤</div>
                <h3>{file.original_name}</h3>
                <p>{file.mime_type}</p>
                <span className="status-note">حالة الاستخراج: {file.extraction_status}</span>
                <p><a href={"/api/files/" + file.id} target="_blank" rel="noreferrer">فتح الملف</a></p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
