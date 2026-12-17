"use client";

import { useCallback, useEffect, useState } from "react";
import VoiceTextarea from "@/components/voice-textarea";

type Operation = "edit" | "question" | "extract";
type ChatJob = {
  id: string;
  status: "queued" | "running" | "waiting" | "completed" | "partial" | "failed";
  result_text: string;
  operation?: Operation;
  user_message?: string;
};
type Props = { parentJobId: string; onApplied: (result: string) => void };

function isActive(status: ChatJob["status"]) {
  return status === "queued" || status === "running" || status === "waiting";
}

export default function JobChat({ parentJobId, onApplied }: Props) {
  const [operation, setOperation] = useState<Operation>("question");
  const [message, setMessage] = useState("");
  const [chats, setChats] = useState<ChatJob[]>([]);
  const [activeChat, setActiveChat] = useState<ChatJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadChats = useCallback(async () => {
    const response = await fetch("/api/jobs?jobType=chat&parentJobId=" + parentJobId, { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      const previous = (data.jobs || []) as ChatJob[];
      setChats(previous);
      setActiveChat((current) => current || previous.find((chat) => isActive(chat.status)) || null);
    }
  }, [parentJobId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadChats(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadChats]);

  const activeChatId = activeChat?.id;
  const activeChatStatus = activeChat?.status;

  useEffect(() => {
    if (!activeChatId || !activeChatStatus || !isActive(activeChatStatus)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      try {
        const response = await fetch("/api/jobs/" + activeChatId, { cache: "no-store" });
        const updated = await response.json() as ChatJob;
        if (!response.ok) throw new Error("تعذر تحديث الشات.");
        if (cancelled) return;
        setActiveChat(updated);
        if (isActive(updated.status)) timer = setTimeout(refresh, 2200);
        else void loadChats();
      } catch {
        if (!cancelled) timer = setTimeout(refresh, 5000);
      }
    }
    timer = setTimeout(refresh, 1200);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [activeChatId, activeChatStatus, loadChats]);

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/jobs/" + parentJobId + "/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, message }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر إرسال الرسالة.");
      setActiveChat({
        id: data.jobId, status: "queued", result_text: "", operation, user_message: message,
      });
      setMessage("");
      setNotice("تم إرسال الرسالة إلى المساعد القانوني.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر إرسال الرسالة.");
    } finally {
      setBusy(false);
    }
  }

  async function applyEdit() {
    if (!activeChat?.result_text || activeChat.operation !== "edit" || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/jobs/" + parentJobId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resultText: activeChat.result_text }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر اعتماد التعديل.");
      onApplied(activeChat.result_text);
      setNotice("تم تطبيق التعديل على النتيجة الأساسية وحفظه.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر اعتماد التعديل.");
    } finally {
      setBusy(false);
    }
  }

  async function copyChat() {
    if (!activeChat?.result_text) return;
    try { await navigator.clipboard.writeText(activeChat.result_text); }
    catch { setError("تعذر نسخ رسالة الشات."); }
  }

  return (
    <section className="module-card job-chat">
      <h3>الشات التفاعلي مع النتيجة</h3>
      <p className="voice-help">اسأل عن القضية، استخرج فقرة محددة، أو اطلب تعديلاً. لا يُعتمد التعديل على النتيجة إلا بعد الضغط على «اعتماد التعديل».</p>
      {chats.length > 0 ? (
        <div className="chat-history">
          {chats.map((chat) => (
            <button key={chat.id} type="button"
              className={activeChat?.id === chat.id ? "chat-history-item selected" : "chat-history-item"}
              onClick={() => setActiveChat(chat)}>
              {chat.operation === "edit" ? "تعديل" : chat.operation === "extract" ? "استخراج" : "سؤال"} — {chat.user_message || chat.id.slice(0, 8)}
            </button>
          ))}
        </div>
      ) : null}
      <form onSubmit={sendMessage}>
        <div className="field">
          <label htmlFor={"chat-operation-" + parentJobId}>نوع الطلب</label>
          <select id={"chat-operation-" + parentJobId} value={operation} onChange={(event) => setOperation(event.target.value as Operation)}>
            <option value="question">سؤال واستفسار</option>
            <option value="edit">تعديل النص وتطبيقه بعد المراجعة</option>
            <option value="extract">استخراج جزء من النتيجة</option>
          </select>
        </div>
        <VoiceTextarea id={"chat-message-" + parentJobId} label="رسالة المحامي" value={message}
          onChange={setMessage} rows={3} placeholder="اكتب سؤالك أو التعديل المطلوب..." required maxLength={12000} />
        <button className="primary-button" type="submit" disabled={busy || !message.trim()}>
          {busy ? "جارٍ الإرسال..." : "إرسال"}
        </button>
      </form>
      {activeChat ? (
        <div className="chat-response">
          <div className="job-status"><span>حالة الرد: {activeChat.status}</span></div>
          {isActive(activeChat.status) ? <p>جارٍ تنفيذ طلب الشات في الخلفية...</p> : null}
          {activeChat.status === "failed" ? <p className="error-message">تعذر إكمال طلب الشات.</p> : null}
          {activeChat.result_text ? (
            <>
              <pre className="legal-result" dir="rtl">{activeChat.result_text}</pre>
              <div className="editor-actions">
                <button type="button" className="ghost-light-button" onClick={copyChat}>نسخ الرد</button>
                {activeChat.operation === "edit" ? (
                  <button type="button" className="primary-button" disabled={busy} onClick={applyEdit}>اعتماد التعديل على النتيجة</button>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      {notice ? <p className="voice-help" role="status">{notice}</p> : null}
      {error ? <p className="error-message" role="alert">{error}</p> : null}
    </section>
  );
}
