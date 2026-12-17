import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import PwaRegister from "@/components/pwa-register";
import NotificationEnable from "@/components/notification-enable";

const modules = [
  { icon: "⚖", title: "التفنيد", description: "استخراج الوقائع من المستندات، تحليل نقاط القوة والضعف، وتحديد نوع العمل القانوني.", href: "/deconstruct" },
  { icon: "✍", title: "الصياغة القانونية", description: "مسار تنفيذ حزمة التفنيد ومسار الصياغة الحرة لأي عمل قضائي.", href: "/drafting" },
  { icon: "▤", title: "خزينة النماذج السابقة", description: "حفظ نماذج Word والقوالب وتحليل أسلوب الكتابة دون تكرار الترويسة." },
  { icon: "▧", title: "محرر المستندات", description: "تنسيق المستندات القانونية والطباعة والتصدير إلى Word وPDF." },
  { icon: "▣", title: "سجل القضايا المتداولة", description: "حفظ ملفات القضايا وتقاريرها وصياغاتها وسجل خطوات العمل.", href: "/cases" },
  { icon: "☷", title: "المهام والإشعارات", description: "متابعة حالة المعالجة في الخلفية واستلام إشعار عند اكتمال المهمة." },
];

export default async function HomePage() {
  const cookieStore = await cookies();
  let valid = false;
  try { valid = verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value); } catch { valid = false; }
  if (!valid) redirect("/login");

  return (
    <main className="app-shell">
      <PwaRegister />
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">أ</div>
          <div>
            <div className="brand-name">أمين</div>
            <div className="brand-subtitle">المساعد القانوني المصري</div>
          </div>
        </div>
        <div className="topbar-actions">
          <a className="ghost-button" href="/cases">سجل القضايا</a>
          <form action="/api/auth/logout" method="post">
            <button className="ghost-button" type="submit">تسجيل الخروج</button>
          </form>
        </div>
      </header>
      <section className="container">
        <div className="welcome">
          <div className="eyebrow">مساحة العمل القانونية</div>
          <h1>مرحباً بك في أمين</h1>
          <p>منصة عمل قانوني تبدأ من مستندات القضية، ثم التفنيد والصياغة، وتنتهي بمستند قابل للتحرير والطباعة، مع حفظ خطوات العمل ونتائجها.</p>
        </div>
        <div className="section-heading">
          <h2>وحدات التطبيق</h2>
          <span>يجري تنفيذ الوحدات على مراحل واختبار كل مرحلة قبل تفعيلها</span>
        </div>
        <div className="module-grid">
          {modules.map((item) => (
            <article className="module-card" key={item.title}>
              <div className="module-icon" aria-hidden="true">{item.icon}</div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              {item.href
                ? <p><a href={item.href}>فتح الوحدة ←</a></p>
                : <span className="status-note">ضمن خطة التنفيذ</span>}
            </article>
          ))}
        </div>
        <NotificationEnable />
        <div className="security-note">
          مفاتيح Gemini وكلمة مرور الدخول لا تُرسل إلى المتصفح. لا تعتمد أي صياغة على افتراض واقعة أو مادة قانونية غير متحقق منها.
        </div>
        <div className="footer">أمين — نظام مساعد للمحامي المصري</div>
      </section>
    </main>
  );
}
