import { get } from "@vercel/blob";
import { neon } from "@neondatabase/serverless";
import mammoth from "mammoth";
import WordExtractor from "word-extractor";
import { runGemini, type InlineImage } from "@/lib/gemini/client";
import { notifyTaskCompletion } from "@/lib/push";

type PendingFile = {
  id: string;
  original_name: string;
  mime_type: string;
  blob_pathname: string;
};

function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL_MISSING");
  return neon(url);
}

async function downloadPrivateBlob(pathname: string): Promise<Buffer> {
  const result = await get(pathname, { access: "private" });
  if (!result || result.statusCode !== 200) throw new Error("PRIVATE_FILE_NOT_FOUND");
  const reader = result.stream.getReader();
  const chunks: Buffer[] = [];
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    if (next.value) chunks.push(Buffer.from(next.value));
  }
  return Buffer.concat(chunks);
}

async function setExtractionJobRunning(jobId: string): Promise<void> {
  "use step";
  const sql = db();
  await sql`
    update legal_jobs set status = 'running', updated_at = now()
    where id = ${jobId}::uuid and status = 'queued'
  `;
  await sql`
    insert into legal_job_events (job_id, event_type, details)
    values (${jobId}::uuid, 'extraction_started', '{}'::jsonb)
  `;
}

async function listPendingFiles(caseId: string): Promise<PendingFile[]> {
  "use step";
  const sql = db();
  return await sql`
    select id::text, original_name, mime_type, blob_pathname
    from case_files
    where case_id = ${caseId}::uuid and extraction_status in ('pending','failed')
    order by created_at asc
  ` as unknown as PendingFile[];
}

async function markFileProcessing(fileId: string): Promise<void> {
  "use step";
  const sql = db();
  await sql`
    update case_files set extraction_status = 'processing'
    where id = ${fileId}::uuid
  `;
}

async function extractImageFile(file: PendingFile): Promise<number> {
  "use step";
  const buffer = await downloadPrivateBlob(file.blob_pathname);
  const mimeType = file.mime_type.toLowerCase();
  const allowed: InlineImage["mime_type"][] = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const normalizedMime = (allowed.includes(mimeType as InlineImage["mime_type"])
    ? mimeType : "image/jpeg") as InlineImage["mime_type"];
  const result = await runGemini({
    purpose: "vision",
    prompt: [
      "المطلوب استخراج النص الظاهر في الصورة كما هو، وليس تلخيصه.",
      "حافظ على ترتيب الأسطر والأسماء والأرقام والتواريخ والمبالغ وأرقام المواد كما تظهر.",
      "لا تستنتج الكلمات غير الواضحة؛ اكتب [غير واضح] في موضعها.",
      "لا تضف شرحاً أو تعليقاً أو تصحيحاً لغوياً للنص.",
    ].join("\n"),
    images: [{ data: buffer.toString("base64"), mime_type: normalizedMime }],
  });
  const sql = db();
  await sql`
    insert into case_file_pages (file_id, page_number, extracted_text, extraction_method)
    values (${file.id}::uuid, 1, ${result.text}, 'gemini-vision')
    on conflict (file_id, page_number) do update
      set extracted_text = excluded.extracted_text, extraction_method = excluded.extraction_method
  `;
  return result.text.length;
}

async function extractWordFile(file: PendingFile): Promise<number> {
  "use step";
  const buffer = await downloadPrivateBlob(file.blob_pathname);
  const extension = file.original_name.slice(file.original_name.lastIndexOf(".")).toLowerCase();
  let text = "";
  if (extension === ".docx") {
    const result = await mammoth.extractRawText({ buffer });
    text = result.value;
  } else if (extension === ".doc") {
    const extractor = new WordExtractor();
    const document = await extractor.extract(buffer);
    text = document.getBody();
  } else {
    throw new Error("UNSUPPORTED_WORD_FILE");
  }
  const cleaned = text.replace(/\r/g, "").trim();
  if (!cleaned) throw new Error("WORD_FILE_HAS_NO_TEXT");
  const sql = db();
  await sql`
    insert into case_file_pages (file_id, page_number, extracted_text, extraction_method)
    values (${file.id}::uuid, 1, ${cleaned}, 'local-word-extraction')
    on conflict (file_id, page_number) do update
      set extracted_text = excluded.extracted_text, extraction_method = excluded.extraction_method
  `;
  return cleaned.length;
}

async function pdfDocumentFromBuffer(buffer: Buffer) {
  const canvasModule = await import("@napi-rs/canvas");
  const globals = globalThis as unknown as Record<string, unknown>;
  globals.DOMMatrix ??= canvasModule.DOMMatrix;
  globals.ImageData ??= canvasModule.ImageData;
  globals.Path2D ??= canvasModule.Path2D;
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
  }).promise;
}

async function getPdfPageCount(file: PendingFile): Promise<number> {
  "use step";
  const buffer = await downloadPrivateBlob(file.blob_pathname);
  const pdf = await pdfDocumentFromBuffer(buffer);
  const total = pdf.numPages;
  await pdf.destroy();
  return total;
}

async function extractPdfPageBatch(
  file: PendingFile,
  startPage: number,
  batchSize: number,
): Promise<{ totalPages: number; pagesProcessed: number }> {
  "use step";
  const buffer = await downloadPrivateBlob(file.blob_pathname);
  const pdf = await pdfDocumentFromBuffer(buffer);
  const sql = db();
  const endPage = Math.min(pdf.numPages, startPage + batchSize - 1);
  let pagesProcessed = 0;

  try {
    for (let pageNumber = startPage; pageNumber <= endPage; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const nativeText = (textContent.items as Array<{ str?: string }>)
        .map((item) => item.str || "")
        .filter(Boolean)
        .join(" ")
        .trim();

      let extractedText = nativeText;
      let method = "pdf-text-layer";
      if (nativeText.replace(/\s/g, "").length < 25) {
        const viewport = page.getViewport({ scale: 1.45 });
        const canvasModule = await import("@napi-rs/canvas");
        const canvas = canvasModule.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const context = canvas.getContext("2d");
        await page.render({
          canvas: canvas as never,
          canvasContext: context as never,
          viewport,
        }).promise;
        const image = canvas.toBuffer("image/png").toString("base64");
        const visionResult = await runGemini({
          purpose: "vision",
          prompt: [
            "استخرج النص الظاهر في صفحة المستند الممسوحة ضوئياً كما هو، دون تلخيص.",
            "حافظ على الأسماء والأرقام والتواريخ والمبالغ وأرقام المواد وترتيب الفقرات.",
            "استخدم [غير واضح] لأي جزء غير مقروء ولا تخمنه.",
            "لا تكتب وصفاً للصورة أو تعليقاً خارج النص المستخرج.",
          ].join("\n"),
          images: [{ data: image, mime_type: "image/png" }],
        });
        extractedText = visionResult.text.trim();
        method = "pdf-page-gemini-vision";
      }

      await sql`
        insert into case_file_pages (file_id, page_number, extracted_text, extraction_method)
        values (${file.id}::uuid, ${pageNumber}, ${extractedText}, ${method})
        on conflict (file_id, page_number) do update
          set extracted_text = excluded.extracted_text,
              extraction_method = excluded.extraction_method
      `;
      pagesProcessed += 1;
      page.cleanup();
    }
  } finally {
    await pdf.destroy();
  }

  return { totalPages: pdf.numPages, pagesProcessed };
}

async function completeFileExtraction(fileId: string): Promise<number> {
  "use step";
  const sql = db();
  const rows = await sql`
    select coalesce(string_agg(extracted_text, E'\\n\\n' order by page_number), '') as all_text
    from case_file_pages where file_id = ${fileId}::uuid
  `;
  const extractedText = String((rows[0] as { all_text?: string } | undefined)?.all_text || "");
  await sql`
    update case_files
    set extracted_text = ${extractedText},
        extracted_at = now(),
        extraction_status = 'completed'
    where id = ${fileId}::uuid
  `;
  return extractedText.length;
}

async function failFileExtraction(fileId: string): Promise<void> {
  "use step";
  const sql = db();
  await sql`
    update case_files set extraction_status = 'failed'
    where id = ${fileId}::uuid and extraction_status <> 'completed'
  `;
}

async function finishExtractionJob(jobId: string, status: "completed" | "failed", message: string): Promise<void> {
  "use step";
  const sql = db();
  await sql`
    update legal_jobs
    set status = ${status}, result_text = ${message},
        completed_at = now(), updated_at = now(),
        error_code = case when ${status} = 'failed' then 'FILE_EXTRACTION_FAILED' else null end
    where id = ${jobId}::uuid
  `;
  await sql`
    insert into legal_job_events (job_id, event_type, details)
    values (${jobId}::uuid, ${status}, '{}'::jsonb)
  `;
}

export async function caseFileExtractionWorkflow(caseId: string, jobId: string) {
  "use workflow";
  let currentFileId = "";
  try {
    await setExtractionJobRunning(jobId);
    const files = await listPendingFiles(caseId);
    let completedFiles = 0;
    let extractedCharacters = 0;

    for (const file of files) {
      currentFileId = file.id;
      await markFileProcessing(file.id);
      const lowerName = file.original_name.toLowerCase();
      const mime = file.mime_type.toLowerCase();

      if (mime === "application/pdf" || lowerName.endsWith(".pdf")) {
        const totalPages = await getPdfPageCount(file);
        for (let page = 1; page <= totalPages; page += 2) {
          await extractPdfPageBatch(file, page, 2);
        }
      } else if (mime.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(lowerName)) {
        await extractImageFile(file);
      } else if (lowerName.endsWith(".docx") || lowerName.endsWith(".doc")) {
        await extractWordFile(file);
      } else {
        throw new Error("UNSUPPORTED_FILE_TYPE");
      }

      extractedCharacters += await completeFileExtraction(file.id);
      completedFiles += 1;
      currentFileId = "";
    }

    const message = "اكتمل استخراج النصوص من " + completedFiles +
      " ملفاً، بإجمالي " + extractedCharacters + " حرفاً. أصبحت النصوص متاحة لواجهة التفنيد.";
    await finishExtractionJob(jobId, "completed", message);
    await notifyTaskCompletion(jobId, "اكتمل استخراج أوراق القضية", message);
    return { jobId, status: "completed", completedFiles, extractedCharacters };
  } catch (error) {
    if (currentFileId) await failFileExtraction(currentFileId);
    await finishExtractionJob(jobId, "failed", "تعذر إكمال استخراج أحد الملفات. تم الاحتفاظ بالنصوص المستخرجة سابقاً ويمكن إعادة المحاولة.");
    throw error;
  }
}
