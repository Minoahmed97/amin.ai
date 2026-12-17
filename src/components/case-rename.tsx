"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function CaseRename({ caseId, currentTitle }: { caseId: string; currentTitle: string }) {
  const router = useRouter();
  const [title, setTitle] = useState(currentTitle);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/cases?caseId=" + caseId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر إعادة التسمية.");
      setEditing(false);
      setNotice("تم تحديث اسم القضية.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إعادة التسمية.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="module-card case-rename">
      {editing ? (
        <form onSubmit={save}>
          <div className="field">
            <label htmlFor="case-rename">تغيير اسم القضية</label>
            <input id="case-rename" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required />
          </div>
          <div className="topbar-actions">
            <button className="primary-button" type="submit" disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ الاسم"}</button>
            <button className="ghost-light-button" type="button" onClick={() => { setTitle(currentTitle); setEditing(false); }}>إلغاء</button>
          </div>
        </form>
      ) : (
        <div className="topbar-actions">
          <span>اسم ملف القضية: <strong>{currentTitle}</strong></span>
          <button className="ghost-light-button" type="button" onClick={() => setEditing(true)}>تغيير الاسم</button>
        </div>
      )}
      {notice ? <p className="voice-help" role="status">{notice}</p> : null}
      {error ? <p className="error-message" role="alert">{error}</p> : null}
    </div>
  );
}
