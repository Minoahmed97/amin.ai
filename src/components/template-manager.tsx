"use client";

import { upload } from "@vercel/blob/client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Template = { id: string; title: string; original_name: string; created_at: string };

export default function TemplateManager() {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const response = await fetch("/api/templates", { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تحميل النماذج.");
    setTemplates(data.templates || []);
  }

  useEffect(() => {
    let mounted = true;
    fetch("/api/templates", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحميل النماذج.");
        if (mounted) setTemplates(data.templates || []);
      })
      .catch((cause) => { if (mounted) setError(cause instanceof Error ? cause.message : "تعذر تحميل النماذج."); });
    return () => { mounted = false; };
  }, []);

  async function addTemplate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = inputRef.current?.files?.[0];
    if (!file || !title.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("جارٍ رفع النموذج...");
    try {
      await upload("templates/" + file.name.replace(/[\\/]/g, "_"), file, {
        access: "private",
        handleUploadUrl: "/api/templates/upload",
        clientPayload: JSON.stringify({ title }),
        multipart: file.size > 4 * 1024 * 1024,
      });
      await new Promise((resolve) => setTimeout(resolve, 700));
      await load();
      setTitle("");
      if (inputRef.current) inputRef.current.value = "";
      setNotice("تم حفظ النموذج في الخزينة.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر رفع النموذج.");
      setNotice("");
    } finally {
      setBusy(false);
    }
  }

  async function removeTemplate(templateId: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/templates/" + templateId, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حذف النموذج.");
      await load();
      setNotice("تم حذف النموذج.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر حذف النموذج.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="module-card" onSubmit={addTemplate}>
        <h2>إضافة نموذج Word</h2>
        <div className="field">
          <label htmlFor="template-title">اسم النموذج</label>
          <input id="template-title" value={title} onChange={(event) => setTitle(event.target.value)}
            maxLength={200} required placeholder="مثال: مذكرة دفاع مدني" />
        </div>
        <div className="field">
          <label htmlFor="template-file">ملف Word (.doc أو .docx)</label>
          <input ref={inputRef} id="template-file" type="file" accept=".doc,.docx" required />
        </div>
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "جارٍ الحفظ..." : "إضافة إلى الخزينة"}
        </button>
        {notice ? <p role="status">{notice}</p> : null}
        {error ? <p className="error-message" role="alert">{error}</p> : null}
      </form>
      <div className="section-heading"><h2>النماذج المحفوظة</h2><span>{templates.length} نموذجاً</span></div>
      <div className="module-grid">
        {templates.map((template) => (
          <article className="module-card" key={template.id}>
            <div className="module-icon" aria-hidden="true">▤</div>
            <h3>{template.title}</h3>
            <p>{template.original_name}</p>
            <p><a href={"/api/templates/" + template.id}>تنزيل النموذج</a></p>
            <button className="ghost-light-button" type="button" disabled={busy}
              onClick={() => void removeTemplate(template.id)}>حذف</button>
          </article>
        ))}
      </div>
      {templates.length === 0 ? <div className="security-note">لم تُحفظ نماذج بعد. ارفع ملفات Word القديمة لإضافتها إلى الخزينة.</div> : null}
    </>
  );
}
