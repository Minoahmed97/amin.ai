"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import VoiceTextarea from "@/components/voice-textarea";
import JobChat from "@/components/job-chat";

type Mode = "deconstruct" | "draft";
type JobStatus = "queued" | "running" | "waiting" | "completed" | "partial" | "failed" | "cancelled";
type LegalJob = {
  id: string;
  job_type: string;
  source_mode: string;
  status: JobStatus;
  result_text: string;
  progress?: { segment?: number; continuationRequired?: boolean } | null;
  updated_at: string;
  error_code?: string | null;
};
type Props = { mode: Mode; caseId?: string };

function isActive(status: JobStatus) {
  return status === "queued" || status === "running" || status === "waiting";
}

export default function LegalWorkspace({ mode, caseId }: Props) {
  const router = useRouter();
  const [facts, setFacts] = useState("");
  const [requests, setRequests] = useState("");
  const [extractedDocuments, setExtractedDocuments] = useState("");
  const [draftText, setDraftText] = useState("");
  const [documentType, setDocumentType] = useState("");
  const [draftMode, setDraftMode] = useState<"free" | "deconstruct">("free");
  const [sourceJobId, setSourceJobId] = useState("");
  const [sourceJobs, setSourceJobs] = useState<LegalJob[]>([]);
  const [activeJob, setActiveJob] = useState<LegalJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadRecentJobs = useCallback(async () => {
    const params = new URLSearchParams({ jobType: mode });
    if (caseId) params.set("caseId", caseId);
    const response = await fetch("/api/jobs?" + params.toString(), { cache: "no-store" });
    if (!response.ok) throw new Error("تعذر تحميل المهام السابقة.");
    const data = await response.json();
    setActiveJob((data.jobs?.[0] as LegalJob | undefined) || null);
  }, [mode, caseId]);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      try {
        await loadRecentJobs();
        if (mode === "deconstruct" && caseId) {
          const caseResponse = await fetch("/api/cases/" + caseId + "/extract", { cache: "no-store" });
          const caseData = await caseResponse.json().catch(() => ({}));
          if (alive && caseResponse.ok) {
            setExtractedDocuments(caseData.extractedText || "");
            setRequests(caseData.case?.requests || "");
          }
        }
        if (mode === "draft") {
          const params = new URLSearchParams({ jobType: "deconstruct" });
          if (caseId) params.set("caseId", caseId);
          const response = await fetch("/api/jobs?" + params.toString(), { cache: "no-store" });
          const data = await response.json().catch(() => ({}));
          if (alive && response.ok) {
            const candidates = (data.jobs || []) as LegalJob[];
            setSourceJobs(candidates.filter((job) => job.status === "completed"));
            setSourceJobId(candidates.find((job) => job.status === "completed")?.id || "");
          }
        }
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : "تعذر تحميل البيانات.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    void load();
    return () => { alive = false; };
  }, [loadRecentJobs, mode, caseId]);

  const activeJobId = activeJob?.id;
  const activeJobStatus = activeJob?.status;

  useEffect(() => {
    if (!activeJobId || !activeJobStatus || !isActive(activeJobStatus)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function refreshJob() {
      try {
        const response = await fetch("/api/jobs/" + activeJobId, { cache: "no-store" });
        if (!response.ok) throw new Error("تعذر تحديث حالة المهمة.");
        const updated = await response.json() as LegalJob;
        if (cancelled) return;
        setActiveJob(updated);
        if (isActive(updated.status)) timer = setTimeout(refreshJob, 2200);
        else router.refresh();
      } catch {
        if (!cancelled) timer = setTimeout(refreshJob, 5000);
      }
    }

    timer = setTimeout(refreshJob, 1200);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [activeJobId, activeJobStatus, router]);

  async function submitJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (mode === "deconstruct" && !facts.trim() && !extractedDocuments.trim()) {
      setError("أدخل الوقائع أو استخرج نصوص المستندات أولاً.");
      return;
    }
    if (mode === "draft" && draftMode === "free" && !draftText.trim()) {
      setError("أدخل النص أو الوقائع التي ستُبنى عليها الصياغة.");
      return;
    }
    if (mode === "draft" && draftMode === "deconstruct" && !sourceJobId) {
      setError("اختر تقرير تفنيد مكتمل لنقل حزمته إلى الصياغة.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const prompt = mode === "deconstruct"
        ? "الوقائع والأوراق المقدمة:\n" + facts + "\n\nطلبات المحامي:\n" +
          (requests.trim() || "لم يحدد المحامي طلبات محددة؛ استخرج ما يلزم من الأوراق دون إضافة طلبات من عندك.")
        : draftMode === "deconstruct"
          ? "نفّذ حزمة التفنيد المحددة كما هي، دون إضافة طلبات أو وقائع أو إعادة تحليل."
          : draftText;
      const sourceMode = mode === "deconstruct" ? "files" : draftMode;
      const response = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobType: mode,
          sourceMode,
          caseId,
          sourceJobId: mode === "draft" && draftMode === "deconstruct" ? sourceJobId : undefined,
          prompt,
          documentType: mode === "draft" ? documentType : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر بدء المهمة.");
      setActiveJob({
        id: data.jobId, job_type: mode, source_mode: sourceMode, status: "queued",
        result_text: "", updated_at: new Date().toISOString(),
      });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر بدء المهمة.");
    } finally {
      setBusy(false);
    }
  }

  async function copyResult() {
    if (!activeJob?.result_text) return;
    try {
      await navigator.clipboard.writeText(activeJob.result_text);
    } catch {
      setError("تعذر النسخ من هذا المتصفح.");
    }
  }

  async function moveResultToEditor() {
    if (!activeJob?.result_text || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId,
          title: mode === "deconstruct" ? "ناتج التفنيد القانوني" : (documentType || "الصياغة القانونية النهائية"),
          documentType: mode === "deconstruct" ? "تقرير تفنيد" : (documentType || "مستند قانوني"),
          body: activeJob.result_text,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر نقل النتيجة إلى المحرر.");
      router.push("/editor?id=" + data.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر نقل النتيجة إلى المحرر.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="workspace-layout">
      <form onSubmit={submitJob} className="module-card workspace-form">
        <h2>{mode === "deconstruct" ? "مدخلات التفنيد" : "مدخلات الصياغة القانونية"}</h2>
        {mode === "deconstruct" ? (
          <>
            {extractedDocuments ? (
              <details className="extracted-panel" open>
                <summary>النصوص المستخرجة من الملفات المحفوظة</summary>
                <pre className="extracted-text" dir="rtl">{extractedDocuments}</pre>
              </details>
            ) : null}
            <VoiceTextarea id="facts" label="وقائع أو تعليمات إضافية من المحامي" value={facts} onChange={setFacts}
              placeholder="أضف الوقائع التي تريد إيضاحها أو تصحيحها..." rows={7} />
            <VoiceTextarea id="requests" label="الطلبات" value={requests} onChange={setRequests}
              placeholder="اكتب طلباتك، أو اتركها فارغة ليحدد النظام ما تدعمه الأوراق..." rows={4} />
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor="draft-mode">مسار الصياغة</label>
              <select id="draft-mode" value={draftMode}
                onChange={(event) => setDraftMode(event.target.value as "free" | "deconstruct")}>
                <option value="free">الصياغة الحرة</option>
                <option value="deconstruct">تنفيذ حزمة التفنيد</option>
              </select>
            </div>
            {draftMode === "deconstruct" ? (
              <div className="field">
                <label htmlFor="source-job">تقرير التفنيد المعتمد</label>
                <select id="source-job" value={sourceJobId} onChange={(event) => setSourceJobId(event.target.value)}>
                  <option value="">اختر تقريراً مكتملاً</option>
                  {sourceJobs.map((job) => (
                    <option key={job.id} value={job.id}>{job.id.slice(0, 8)} — مكتمل</option>
                  ))}
                </select>
                <p className="voice-help">هذا المسار ينقل حزمة التفنيد المختارة دون إعادة تحليل الوقائع.</p>
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="document-type">نوع العمل القضائي المطلوب (مفتوح)</label>
              <input id="document-type" value={documentType} onChange={(event) => setDocumentType(event.target.value)}
                placeholder="مثال: صحيفة دعوى، مذكرة دفاع، إنذار، مرافعة جنائية شفوية..." maxLength={300} />
            </div>
            <VoiceTextarea id="draft-text" label="النص والوقائع وتعليمات المحامي"
              value={draftText} onChange={setDraftText}
              placeholder="أدخل الوقائع والمستندات المستخرجة وتعليمات الصياغة..." rows={10} required />
          </>
        )}
        <button className="primary-button" type="submit" disabled={busy || loading}>
          {busy ? "جارٍ إرسال المهمة..." : mode === "deconstruct" ? "ابدأ التفنيد" : "ابدأ الصياغة"}
        </button>
        {error ? <p className="error-message" role="alert">{error}</p> : null}
      </form>

      <section className="module-card workspace-result">
        <div className="section-heading">
          <h2>{mode === "deconstruct" ? "تقرير التفنيد" : "نص الصياغة القانونية"}</h2>
          {activeJob?.result_text ? (
            <div className="topbar-actions">
              <button className="ghost-light-button" type="button" onClick={copyResult}>نسخ النتيجة</button>
              <button className="ghost-light-button" type="button" onClick={moveResultToEditor} disabled={busy}>نقل للمحرر</button>
            </div>
          ) : null}
        </div>
        {loading ? <p>جارٍ استرجاع آخر نتيجة محفوظة...</p> : null}
        {!loading && !activeJob ? <p className="voice-help">لا توجد نتيجة سابقة لهذه الواجهة حتى الآن.</p> : null}
        {activeJob ? (
          <>
            <div className="job-status">
              <span>الحالة: {activeJob.status}</span>
              {activeJob.progress?.segment ? <span>المقطع: {activeJob.progress.segment}</span> : null}
            </div>
            {activeJob.status === "failed" ? <p className="error-message">تعذر إكمال المهمة. لم تُحذف مدخلاتها المحفوظة.</p> : null}
            {activeJob.status === "partial" ? <p className="security-note">حُفظ الجزء المنجز، لكن الاستكمال لم يكتمل بعد.</p> : null}
            {activeJob.result_text
              ? <pre className="legal-result" dir="rtl">{activeJob.result_text}</pre>
              : isActive(activeJob.status)
                ? <p>المهمة تعمل في الخلفية. يمكنك مغادرة الصفحة والعودة لاحقاً؛ النتيجة تُسترجع من الخادم.</p>
                : null}
          </>
        ) : null}
        {activeJob?.status === "completed" && activeJob.result_text ? (
          <JobChat
            parentJobId={activeJob.id}
            onApplied={(result) => setActiveJob((current) => current ? { ...current, result_text: result } : current)}
          />
        ) : null}
      </section>
    </div>
  );
}
