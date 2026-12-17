import type { Metadata } from "next";
import { Suspense } from "react";
import LoginForm from "./login-form";

export const metadata: Metadata = { title: "تسجيل الدخول" };

export default function LoginPage() {
  return (
    <main className="auth-wrap">
      <section className="auth-card">
        <div className="brand">
          <div className="brand-mark">أ</div>
          <div>
            <div className="brand-name">أمين</div>
            <div className="brand-subtitle">المساعد القانوني المصري</div>
          </div>
        </div>
        <h1>تسجيل الدخول</h1>
        <p>هذه نسخة شخصية محمية. أدخل اسم المستخدم وكلمة المرور المعتمدين في إعدادات الخادم.</p>
        <Suspense fallback={<div className="voice-help">جارٍ تجهيز نموذج الدخول...</div>}>
          <LoginForm />
        </Suspense>
      </section>
    </main>
  );
}
