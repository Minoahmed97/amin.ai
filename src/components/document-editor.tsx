"use client";

import type { CSSProperties, MouseEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlignmentType, Document, Packer, Paragraph, TextRun } from "docx";

type Template = { id: string; title: string; original_name: string };
type Props = {
  documentId?: string;
  initialTitle?: string;
  initialType?: string;
  initialBody?: string;
  initialCaseId?: string | null;
};

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export default function DocumentEditor({
  documentId, initialTitle = "مستند قانوني", initialType = "مستند قانوني",
  initialBody = "", initialCaseId,
}: Props) {
  const router = useRouter();
  const paperRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(initialTitle);
  const [documentType, setDocumentType] = useState(initialType);
  const [body, setBody] = useState(initialBody);
  const [fontName, setFontName] = useState("Traditional Arabic");
  const [fontSize, setFontSize] = useState(16);
  const [alignment, setAlignment] = useState<"right" | "center" | "left" | "justify">("right");
  const [margin, setMargin] = useState(25);
  const [sideMargin, setSideMargin] = useState(30);
  const [ruled, setRuled] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/templates", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (response.ok) setTemplates(data.templates || []);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (paperRef.current && initialBody) {
      paperRef.current.innerHTML = initialBody.split("\n").map(escapeHtml).join("<br>");
      setBody(initialBody);
    }
  }, [initialBody]);

  const paperStyle = useMemo<CSSProperties>(() => ({
    fontFamily: fontName,
    fontSize: fontSize + "pt",
    textAlign: alignment,
    paddingTop: margin + "mm",
    paddingBottom: margin + "mm",
    paddingRight: sideMargin + "mm",
    paddingLeft: "20mm",
    backgroundImage: ruled
      ? "repeating-linear-gradient(to bottom, transparent 0, transparent 31px, rgba(70,110,145,.18) 32px)"
      : "none",
  }), [fontName, fontSize, alignment, margin, sideMargin, ruled]);

  function runCommand(event: MouseEvent<HTMLButtonElement>, command: string, value?: string) {
    event.preventDefault();
    paperRef.current?.focus();
    document.execCommand(command, false, value);
    if (paperRef.current) setBody(paperRef.current.innerText);
  }

  function applyFontSize(event: React.ChangeEvent<HTMLInputElement>) {
    const next = Math.max(8, Math.min(48, Number(event.target.value) || 16));
    setFontSize(next);
    paperRef.current?.focus();
    document.execCommand("fontSize", false, "4");
    const fonts = paperRef.current?.querySelectorAll("font[size='4']");
    fonts?.forEach((node) => {
      const span = document.createElement("span");
      span.style.fontSize = next + "pt";
      span.innerHTML = node.innerHTML;
      node.replaceWith(span);
    });
  }

  async function saveDocument() {
    if (!title.trim()) { setError("أدخل عنوان المستند."); return; }
    const currentBody = paperRef.current?.innerText || body;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (documentId) {
        const response = await fetch("/api/documents/" + documentId, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, documentType, body: currentBody }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر حفظ المستند.");
      } else {
        const response = await fetch("/api/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ caseId: initialCaseId || undefined, title, documentType, body: currentBody }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر حفظ المستند.");
        router.replace("/editor?id=" + data.id);
      }
      setBody(currentBody);
      setNotice("تم حفظ المستند في سجل المستندات.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر حفظ المستند.");
    } finally {
      setBusy(false);
    }
  }

  async function exportWord() {
    const currentBody = paperRef.current?.innerText || body;
    const paragraphs = currentBody.split("\n").map((line) => new Paragraph({
      alignment: alignment === "right" ? AlignmentType.RIGHT :
        alignment === "center" ? AlignmentType.CENTER :
          alignment === "left" ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
      children: [new TextRun({ text: line, font: fontName, size: fontSize * 2 })],
      spacing: { after: 100, line: 360 },
      bidirectional: true,
    }));
    const doc = new Document({
      sections: [{
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: {
              top: Math.round(margin * 56.7),
              bottom: Math.round(margin * 56.7),
              right: Math.round(sideMargin * 56.7),
              left: Math.round(20 * 56.7),
            },
          },
        },
        children: paragraphs,
      }],
    });
    const file = await Packer.toBlob(doc);
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = (title.trim() || "مستند-أمين") + ".docx";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportPdfOrPrint() {
    const previousTitle = document.title;
    document.title = title || "مستند قانوني";
    window.print();
    document.title = previousTitle;
  }

  async function openTemplate() {
    if (!selectedTemplate) return;
    window.open("/api/templates/" + selectedTemplate, "_blank", "noopener,noreferrer");
    setNotice("تم فتح ملف القالب المحفوظ. استخدمه مرجعاً، ثم اكتب النص في الورقة مع ضبط الهوامش من هنا.");
  }

  return (
    <div className="editor-shell">
      <div className="module-card editor-controls">
        <div className="editor-meta-grid">
          <div className="field">
            <label htmlFor="editor-title">عنوان المستند</label>
            <input id="editor-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={250} />
          </div>
          <div className="field">
            <label htmlFor="editor-type">نوع المستند</label>
            <input id="editor-type" value={documentType} onChange={(event) => setDocumentType(event.target.value)} maxLength={300} />
          </div>
          <div className="field">
            <label htmlFor="template-choice">القالب المحفوظ</label>
            <select id="template-choice" value={selectedTemplate} onChange={(event) => setSelectedTemplate(event.target.value)}>
              <option value="">اختر قالباً من الخزينة</option>
              {templates.map((template) => <option key={template.id} value={template.id}>{template.title}</option>)}
            </select>
            <button className="ghost-light-button" type="button" disabled={!selectedTemplate} onClick={openTemplate}>
              فتح القالب المحفوظ
            </button>
          </div>
        </div>
        <div className="editor-toolbar" aria-label="أدوات تنسيق المستند">
          <select aria-label="نوع الخط" value={fontName} onChange={(event) => setFontName(event.target.value)}>
            <option>Traditional Arabic</option><option>Arial</option><option>Tahoma</option><option>Times New Roman</option><option>Amiri</option>
          </select>
          <label>الحجم <input aria-label="حجم الخط" type="number" min="8" max="48" value={fontSize} onChange={applyFontSize} /></label>
          <button type="button" onClick={(event) => runCommand(event, "bold")}><b>عريض</b></button>
          <button type="button" onClick={(event) => runCommand(event, "italic")}><i>مائل</i></button>
          <button type="button" onClick={(event) => runCommand(event, "underline")}><u>تسطير</u></button>
          <button type="button" onClick={(event) => runCommand(event, "justifyRight")}>يمين</button>
          <button type="button" onClick={(event) => runCommand(event, "justifyCenter")}>توسيط</button>
          <button type="button" onClick={(event) => runCommand(event, "justifyLeft")}>يسار</button>
          <label>محاذاة الورقة
            <select value={alignment} onChange={(event) => setAlignment(event.target.value as typeof alignment)}>
              <option value="right">يمين</option><option value="center">توسيط</option><option value="left">يسار</option><option value="justify">ضبط</option>
            </select>
          </label>
        </div>
        <div className="editor-toolbar">
          <label>الهامش العلوي والسفلي (مم)
            <input type="number" min="5" max="50" value={margin} onChange={(event) => setMargin(Math.max(5, Math.min(50, Number(event.target.value) || 25)))} />
          </label>
          <label>الهامش الجانبي (مم)
            <input type="number" min="5" max="70" value={sideMargin} onChange={(event) => setSideMargin(Math.max(5, Math.min(70, Number(event.target.value) || 30)))} />
          </label>
          <button type="button" className={ruled ? "toolbar-active" : ""} onClick={() => setRuled((value) => !value)}>
            {ruled ? "إخفاء السطور" : "إظهار سطور الكتابة"}
          </button>
        </div>
        <div className="editor-actions">
          <button className="primary-button" type="button" onClick={saveDocument} disabled={busy}>
            {busy ? "جارٍ الحفظ..." : "حفظ المستند"}
          </button>
          <button type="button" className="ghost-light-button" onClick={exportWord}>تصدير Word</button>
          <button type="button" className="ghost-light-button" onClick={exportPdfOrPrint}>طباعة / حفظ PDF</button>
        </div>
        {notice ? <p role="status" className="voice-help">{notice}</p> : null}
        {error ? <p role="alert" className="error-message">{error}</p> : null}
      </div>

      <div className="paper-stage">
        <div className="paper" dir="rtl">
          <div
            ref={paperRef}
            className="paper-content"
            contentEditable
            suppressContentEditableWarning
            onInput={(event) => setBody(event.currentTarget.innerText)}
            style={paperStyle}
            dangerouslySetInnerHTML={{ __html: initialBody.split("\n").map(escapeHtml).join("<br>") }}
          />
        </div>
      </div>
    </div>
  );
}
