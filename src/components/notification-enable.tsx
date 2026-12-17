"use client";

import { useState } from "react";

function decodeBase64Url(value: string): Uint8Array {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export default function NotificationEnable() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function enableNotifications() {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("هذا المتصفح لا يدعم إشعارات الدفع.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("لم يتم منح إذن الإشعارات.");
        return;
      }

      const keyResponse = await fetch("/api/notifications/public-key", { cache: "no-store" });
      const keyData = await keyResponse.json();
      if (!keyResponse.ok || !keyData.publicKey) throw new Error("لم يتم إعداد مفتاح إشعارات VAPID على الخادم.");

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeBase64Url(keyData.publicKey) as BufferSource,
        });
      }

      const response = await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription),
      });
      if (!response.ok) throw new Error("تعذر حفظ اشتراك الإشعارات.");
      setStatus("تم تفعيل إشعارات المهام.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "تعذر تفعيل الإشعارات.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="module-card">
      <h3>إشعارات انتهاء المهام</h3>
      <p>فعّل إشعارات المتصفح ليصلك تنبيه عند اكتمال التفنيد أو الصياغة أثناء وجود التطبيق في الخلفية.</p>
      <button className="primary-button" type="button" onClick={enableNotifications} disabled={busy}>
        {busy ? "جارٍ تفعيل الإشعارات..." : "تفعيل الإشعارات"}
      </button>
      {status ? <p role="status">{status}</p> : null}
    </div>
  );
}
