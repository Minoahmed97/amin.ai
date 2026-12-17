"use client";

import type { FormEvent } from "react";
import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type Props = { caseId: string };

export default function FileUploader({ caseId }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = inputRef.current?.files;
    if (!selected?.length || busy) return;

    setBusy(true);
    setError("");
    setStatus("جارٍ رفع الملفات وحفظها...");
    try {
      for (let index = 0; index < selected.length; index += 1) {
        const file = selected[index];
        const safeName = file.name.replace(/[\\/]/g, "_").slice(0, 180);
        await upload("cases/" + caseId + "/" + safeName, file, {
          access: "private",
          handleUploadUrl: "/api/files/upload",
          clientPayload: JSON.stringify({ caseId }),
          multipart: file.size > 4 * 1024 * 1024,
        });
        setStatus("تم حفظ " + (index + 1) + " من " + selected.length + " ملفات.");
      }
      if (inputRef.current) inputRef.current.value = "";
      setStatus("تم رفع الملفات. جارٍ بدء استخراج النصوص بالتتابع...");
      let started = false;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const response = await fetch("/api/cases/" + caseId + "/extract", { method: "POST" });
        const data = await response.json().catch(() => ({}));
        if (response.ok) {
          started = true;
          setStatus("تم حفظ الملفات وبدء استخراج النصوص في الخلفية.");
          break;
        }
        if (response.status !== 409) throw new Error(data.error || "تعذر بدء استخراج الملفات.");
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      if (!started) setStatus("تم حفظ الملفات. لا توجد ملفات معلقة للاستخراج أو أن المعالجة بدأت بالفعل.");
      router.refresh();
    } catch {
      setError("تعذر رفع أحد الملفات. الملفات التي اكتمل رفعها تظل محفوظة في القضية.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleUpload} className="module-card">
      <h3>إضافة أوراق القضية</h3>
      <p>صور أو PDF أو Word. تُرفع الملفات بالتتابع إلى مخزن خاص، وتُسجل في القضية فور اكتمال كل ملف.</p>
      <div className="field">
        <label htmlFor="case-files">اختيار الملفات</label>
        <input ref={inputRef} id="case-files" type="file" multiple
          accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,image/jpeg,image/png,image/webp,image/gif,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          required disabled={busy} />
      </div>
      <button className="primary-button" disabled={busy} type="submit">
        {busy ? "جارٍ الرفع..." : "رفع وحفظ الملفات"}
      </button>
      {status ? <p role="status">{status}</p> : null}
      {error ? <p className="error-message" role="alert">{error}</p> : null}
    </form>
  );
}
