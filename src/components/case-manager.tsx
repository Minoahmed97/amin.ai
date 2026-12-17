"use client";

import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type CaseItem = { id: string; title: string; summary: string; created_at: string };

export default function CaseManager({ cases }: { cases: CaseItem[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function createCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء القضية.");
      router.push("/cases/" + data.id);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إنشاء القضية.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="module-card" onSubmit={createCase}>
        <h2>فتح ملف قضية جديد</h2>
        <div className="field">
          <label htmlFor="case-title">اسم القضية</label>
          <input id="case-title" value={title} onChange={(event) => setTitle(event.target.value)}
            maxLength={200} placeholder="مثال: دعوى مستحقات وظيفية" required />
        </div>
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "جارٍ إنشاء الملف..." : "إنشاء ملف القضية"}
        </button>
        {error ? <p className="error-message" role="alert">{error}</p> : null}
      </form>

      <div className="section-heading"><h2>القضايا المحفوظة</h2><span>{cases.length} ملفاً</span></div>
      {cases.length === 0 ? (
        <div className="security-note">لا توجد قضايا محفوظة حتى الآن. أنشئ ملف قضية جديداً للبدء.</div>
      ) : (
        <div className="module-grid">
          {cases.map((item) => (
            <Link className="module-card" href={"/cases/" + item.id} key={item.id}>
              <div className="module-icon" aria-hidden="true">▣</div>
              <h3>{item.title}</h3>
              <p>{item.summary || "لم يُنشأ ملخص القضية بعد."}</p>
              <span className="status-note">فتح ملف القضية</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
