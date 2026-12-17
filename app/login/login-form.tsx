"use client";

import { FormEvent, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "تعذر تسجيل الدخول. تحقق من بيانات الدخول.");
        return;
      }
      const requested = searchParams.get("next");
      const destination = requested && requested.startsWith("/") && !requested.startsWith("//")
        ? requested
        : "/";
      router.replace(destination);
      router.refresh();
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="username">اسم المستخدم</label>
        <input id="username" name="username" autoComplete="username" value={username}
          onChange={(event) => setUsername(event.target.value)} required maxLength={120} />
      </div>
      <div className="field">
        <label htmlFor="password">كلمة المرور</label>
        <input id="password" name="password" type="password" autoComplete="current-password"
          value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={256} />
      </div>
      <button className="primary-button" type="submit" disabled={busy}>
        {busy ? "جارٍ التحقق..." : "دخول"}
      </button>
      {error ? <div className="error-message" role="alert">{error}</div> : null}
    </form>
  );
}
