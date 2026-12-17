import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import DocumentEditor from "@/components/document-editor";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function EditorPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; caseId?: string }>;
}) {
  const cookieStore = await cookies();
  let valid = false;
  try { valid = verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value); } catch { valid = false; }
  if (!valid) redirect("/login");

  const params = await searchParams;
  let saved: { id: string; case_id: string | null; title: string; document_type: string; body: string } | undefined;
  if (params.id && /^[0-9a-f-]{36}$/i.test(params.id)) {
    try {
      const sql = getDb();
      const rows = await sql`
        select id::text, case_id::text, title, document_type, body
        from legal_documents where id = ${params.id}::uuid limit 1
      `;
      saved = rows[0] as typeof saved;
    } catch { saved = undefined; }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/"><div className="brand-mark">أ</div><div>
          <div className="brand-name">أمين</div><div className="brand-subtitle">محرر المستندات</div>
        </div></Link>
        <Link className="ghost-button" href="/">الرئيسية</Link>
      </header>
      <section className="container editor-container">
        <div className="welcome">
          <div className="eyebrow">مساحة تحرير المستند القانوني</div>
          <h1>محرر المستندات</h1>
          <p>حرر النص داخل ورقة A4، واضبط الخط والمحاذاة والهوامش. أمر الطباعة يتيح حفظ نسخة PDF من نافذة الطباعة في المتصفح.</p>
        </div>
        <DocumentEditor
          documentId={saved?.id}
          initialTitle={saved?.title || "مستند قانوني"}
          initialType={saved?.document_type || "مستند قانوني"}
          initialBody={saved?.body || ""}
          initialCaseId={saved?.case_id || params.caseId || null}
        />
      </section>
    </main>
  );
}
