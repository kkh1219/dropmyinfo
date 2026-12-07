// Real production UI + real disposable API/worker. Core flow has no API mocks.
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-results/capture-flow");
await mkdir(out, { recursive: true });
const origin = process.env.DMI_FLOW_ORIGIN || "http://127.0.0.1:18769";
if (!/^http:\/\/127\.0\.0\.1:18769$/.test(origin))
  throw Error("Disposable loopback server required");
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const browser = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
  acceptDownloads: true,
});
const run = Date.now().toString(36);
// Body terms contain no filename/title run token, so title-only search cannot pass.
const koreanRun = [...run]
  .map((c) => String.fromCharCode(0xac00 + parseInt(c, 36)))
  .join("");
const textTerm = "청록수달메모" + koreanRun,
  fileTerm = "해달우편함" + koreanRun;
const rows = [],
  errors = [],
  requests = [];
const check = (v, m) => {
  if (!v) throw Error(m);
};
const hash = (b) => createHash("sha256").update(b).digest("hex");
const page = await context.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => {
  if (r.url().includes("/api/"))
    requests.push({ path: new URL(r.url()).pathname, method: r.method() });
});
const api = async (p) => {
  const r = await context.request.get(origin + "/api/v1" + p);
  check(r.ok(), "API " + p + " " + r.status());
  return r.json();
};
async function search(query) {
  await page.getByRole("searchbox", { name: "내 저장 자료 검색" }).fill(query);
  await page.getByRole("button", { name: "내 자료 찾기", exact: true }).click();
  await page.getByRole("status", { name: "검색 완료" }).waitFor();
}
async function reader(doc, bytes) {
  await page.getByRole("button", { name: doc.title, exact: true }).click();
  await page
    .getByRole("link", { name: "원본 다운로드", exact: true })
    .waitFor();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "원본 다운로드", exact: true }).click(),
  ]);
  const downloaded = await readFile(await download.path());
  check(downloaded.equals(bytes), "Downloaded bytes differ: " + doc.title);
  check(
    hash(downloaded) === doc.sha256,
    "Server checksum differs: " + doc.title,
  );
  await page
    .getByRole("button", { name: "원본 미리보기", exact: true })
    .click();
  if (doc.file_type === "PDF") {
    const frame = page.getByTitle("원본 미리보기", { exact: true });
    await frame.waitFor();
    const response = await context.request.get(
      origin + (await frame.getAttribute("src")),
    );
    check(
      response.ok() && (await response.body()).equals(bytes),
      "PDF preview differs from original",
    );
  } else {
    await page.getByLabel("텍스트 원본", { exact: true }).waitFor();
    check(
      (await page.getByLabel("텍스트 원본", { exact: true }).textContent()) ===
        bytes.toString("utf8"),
      "Preview differs from original",
    );
  }
  rows.push({
    kind: "original-download-and-preview",
    type: doc.file_type,
    sha256: hash(downloaded),
    bytes: downloaded.length,
  });
}
async function metrics(kind, size) {
  const m = await page.evaluate(() => {
    const visible = (e) =>
      e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
    return {
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      small: [
        ...document.querySelectorAll(
          "button,a.btn,input:not([type=checkbox]):not([type=file]),select",
        ),
      ]
        .filter(visible)
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width < 43.9 || r.height < 43.9;
        })
        .map((e) => ({
          tag: e.tagName,
          label:
            e.getAttribute("aria-label") || e.textContent?.trim().slice(0, 50),
          width: e.getBoundingClientRect().width,
          height: e.getBoundingClientRect().height,
        })),
      fonts: [
        ...document.querySelectorAll(
          "textarea,input:not([type=checkbox]):not([type=file])",
        ),
      ]
        .filter(visible)
        .map((e) => parseFloat(getComputedStyle(e).fontSize)),
    };
  });
  check(
    !m.overflow && !m.small.length && m.fonts.every((f) => f >= 16),
    "RWD " + JSON.stringify({ kind, size, ...m }),
  );
  rows.push({ kind: "RWD-" + kind, size, ...m });
}
try {
  const state = await context.request.get(origin + "/api/v1/app-state");
  const configured = (await state.json()).owner_configured;
  const setup = await context.request.post(
    origin + "/api/v1/" + (configured ? "session/login" : "owner/setup"),
    {
      headers: { Origin: origin },
      data: {
        password: "isolated-flow-password",
        confirmation: "isolated-flow-password",
        bootstrap: "isolated-flow-bootstrap",
      },
    },
  );
  check(setup.ok(), "Disposable owner login failed");
  await page.goto(origin + "/#/capture");
  await page.getByRole("textbox", { name: "링크 또는 메모" }).waitFor();
  await page
    .getByRole("checkbox", { name: "ChatGPT로 요약·분류 허용" })
    .uncheck();
  const content = `검증용 하루 기록 ${run}\n\n${textTerm}: 본문으로 검색되는지 확인합니다.\n띄어쓰기와 줄바꿈을 그대로 보관합니다.  `;
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/captures") && r.request().method() === "POST",
  );
  await page.getByRole("textbox", { name: "링크 또는 메모" }).fill(content);
  await page.getByRole("button", { name: "자료 저장", exact: true }).click();
  const saved = await response;
  check(saved.status() === 201, "Text save failed");
  const doc = await saved.json();
  await page.waitForFunction(
    () => document.querySelector("textarea").value === "",
  );
  rows.push({
    kind: "text-save-confirmed",
    aiAllowed: doc.ai_allowed,
    bytes: Buffer.byteLength(content),
  });
  await search(textTerm);
  await page.getByRole("button", { name: doc.title, exact: true }).waitFor();
  check(
    await page
      .getByRole("button", { name: "이 결과로 AI에게 질문", exact: true })
      .isDisabled(),
    "Unverified AI became available",
  );
  rows.push({ kind: "text-body-search-without-AI" });
  await reader(doc, Buffer.from(content));
  await page.goBack();
  await page.getByRole("searchbox", { name: "내 저장 자료 검색" }).waitFor();
  const returned = await page
    .getByRole("searchbox", { name: "내 저장 자료 검색" })
    .inputValue();
  check(
    returned === textTerm,
    "Reader back lost the submitted home query: " + JSON.stringify(returned),
  );
  await page.getByRole("button", { name: doc.title, exact: true }).waitFor();
  rows.push({ kind: "reader-back-restores-query-and-results" });
  const fileBytes = Buffer.from(
    `파일 본문 검증\r\n${fileTerm}: 파일명과 다른 본문 검색 단서입니다.\r\n`,
  );
  const upload = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/uploads") && r.request().method() === "POST",
  );
  const dt = await page.evaluateHandle(
    ({ name, data }) => {
      const t = new DataTransfer();
      t.items.add(
        new File([new Uint8Array(data)], name, { type: "text/plain" }),
      );
      return t;
    },
    { name: `한글 파일 원본 ${run}.txt`, data: [...fileBytes] },
  );
  await page
    .locator(".canvas-drop-surface")
    .dispatchEvent("drop", { clientX: 600, clientY: 350, dataTransfer: dt });
  const uploaded = await upload;
  check(uploaded.status() === 201, "File drop save failed");
  const file = await uploaded.json();
  for (let i = 0; i < 80; i++) {
    const d = await api("/documents/" + file.id);
    if (d.search_state === "LEXICAL_READY") break;
    if (i === 79) throw Error("Real file extraction did not finish");
    await new Promise((r) => setTimeout(r, 100));
  }
  await search(fileTerm);
  await page.getByRole("button", { name: file.title, exact: true }).waitFor();
  rows.push({ kind: "file-drop-and-real-worker-body-search" });
  await reader(file, fileBytes);
  await page.goBack();
  await page.getByRole("searchbox").waitFor();
  await page.getByRole("button", { name: file.title, exact: true }).waitFor();
  // Minimal single-page PDF fixture; real parser and actual file picker.
  const pdfTerm = "BODYONLYCORAL" + run;
  const stream = `BT /F1 18 Tf 50 700 Td (${pdfTerm}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf);
  pdf +=
    `xref\n0 6\n0000000000 65535 f \n` +
    offsets
      .slice(1)
      .map((n) => `${String(n).padStart(10, "0")} 00000 n \n`)
      .join("") +
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const pdfBytes = Buffer.from(pdf);
  const selected = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/uploads") && r.request().method() === "POST",
  );
  await page
    .getByLabel("보관할 파일 선택")
    .setInputFiles({
      name: `검증 보고서 ${run}.pdf`,
      mimeType: "application/pdf",
      buffer: pdfBytes,
    });
  const selectedResponse = await selected;
  check(selectedResponse.status() === 201, "PDF picker failed");
  const pdfDoc = await selectedResponse.json();
  for (let i = 0; i < 100; i++) {
    const d = await api("/documents/" + pdfDoc.id);
    if (d.search_state === "LEXICAL_READY") break;
    if (i === 99) throw Error("Real PDF extraction did not finish");
    await new Promise((r) => setTimeout(r, 100));
  }
  await search(pdfTerm);
  await page.getByRole("button", { name: pdfDoc.title, exact: true }).waitFor();
  await reader(pdfDoc, pdfBytes);
  rows.push({ kind: "pdf-file-picker-real-extraction-body-search" });
  await page.goBack();
  await page.getByRole("searchbox").waitFor();
  await search(fileTerm);
  // A real save delayed at the network boundary must remain a single pending operation across routes.
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/captures", async (route) => {
    await gate;
    await route.continue();
  });
  const pendingText = `대기 중 원본 ${run}\n기다림검증${run}`;
  await page.getByRole("textbox", { name: "링크 또는 메모" }).fill(pendingText);
  const pendingResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/captures") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "자료 저장", exact: true }).click();
  await page.getByRole("button", { name: file.title, exact: true }).click();
  await page.getByRole("link", { name: "원본 다운로드" }).waitFor();
  await page.goBack();
  await page.getByRole("textbox", { name: "링크 또는 메모" }).waitFor();
  check(
    await page
      .getByRole("button", { name: "자료 저장", exact: true })
      .isDisabled(),
    "Pending save became available after navigation",
  );
  check(
    (await page
      .getByRole("textbox", { name: "링크 또는 메모" })
      .inputValue()) === pendingText,
    "Pending draft lost",
  );
  const nextDraft = `응답 중 새로 입력한 초안 ${run}`;
  await page.getByRole("textbox", { name: "링크 또는 메모" }).fill(nextDraft);
  release();
  check((await pendingResponse).status() === 201, "Delayed real save failed");
  await page.unroute("**/api/v1/captures");
  await page.waitForFunction(
    () => !document.querySelector(".canvas-icon").disabled,
  );
  check(
    (await page
      .getByRole("textbox", { name: "링크 또는 메모" })
      .inputValue()) === nextDraft,
    "Late save cleared newer draft",
  );
  rows.push({
    kind: "pending-navigation-no-duplicate-and-newer-draft-preserved",
  });
  await page.route("**/api/v1/captures", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        code: "REVIEW_FAILURE",
        message: "검증용 저장 장애",
      }),
    }),
  );
  await page.getByRole("button", { name: "자료 저장", exact: true }).click();
  await page.getByText(/저장 결과 미확인 ·.*검증용 저장 장애/).waitFor();
  check(
    (await page
      .getByRole("textbox", { name: "링크 또는 메모" })
      .inputValue()) === nextDraft,
    "Save failure cleared draft",
  );
  await page.unroute("**/api/v1/captures");
  const retry = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/captures") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "자료 저장", exact: true }).click();
  check((await retry).status() === 201, "Real retry failed");
  await page.waitForFunction(
    () => document.querySelector("textarea").value === "",
  );
  rows.push({
    kind: "injected-save-failure-preserves-draft-real-retry-succeeds",
  });
  // Each viewport uses real search/results/reader; only loading/error branches are explicit fault injection.
  for (const size of [
    [320, 568],
    [320, 740],
    [375, 812],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
    [1920, 1080],
    [844, 390],
  ]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    await search(fileTerm);
    await metrics("home-results", size);
    await reader(file, fileBytes);
    await metrics("reader-original", size);
    if ([390, 1440].includes(size[0]))
      await page.screenshot({
        path: path.join(out, `reader-${size[0]}.png`),
        fullPage: true,
      });
    await page.goBack();
    await page.getByRole("button", { name: file.title, exact: true }).waitFor();
    check(
      (await page.getByRole("searchbox").inputValue()) === fileTerm,
      "RWD return query lost",
    );
    rows.push({ kind: "RWD-return-context", size });
    await search("일치하지않는검색어" + run);
    await metrics("empty", size);
    let resume;
    const wait = new Promise((resolve) => {
      resume = resolve;
    });
    await page.route("**/api/v1/search", async (route) => {
      await wait;
      await route.continue();
    });
    await page.getByRole("searchbox").fill(fileTerm);
    await page
      .getByRole("button", { name: "내 자료 찾기", exact: true })
      .click();
    await page
      .getByText("저장한 자료를 검색하고 있습니다.", { exact: true })
      .waitFor();
    await metrics("loading", size);
    resume();
    await page.getByRole("status", { name: "검색 완료" }).waitFor();
    await page.unroute("**/api/v1/search");
    await page.route("**/api/v1/search", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          code: "REVIEW_FAILURE",
          message: "검증용 검색 장애",
        }),
      }),
    );
    await page
      .getByRole("button", { name: "내 자료 찾기", exact: true })
      .click();
    await page
      .getByRole("button", { name: "다시 검색", exact: true })
      .waitFor();
    await metrics("error", size);
    await page.unroute("**/api/v1/search");
    await page
      .getByRole("textbox", { name: "링크 또는 메모" })
      .fill("줄바꿈없이긴입력".repeat(1500));
    await search(fileTerm);
    await metrics("long-input", size);
    if ([390, 1440].includes(size[0]))
      await page.screenshot({
        path: path.join(out, `home-${size[0]}.png`),
        fullPage: true,
      });
    await page.getByRole("textbox", { name: "링크 또는 메모" }).fill("");
  }
  check(!(await api("/ai/status")).connected, "Unexpected AI connection");
  check(!errors.length, JSON.stringify(errors));
  await writeFile(
    path.join(out, "validation.json"),
    JSON.stringify({ rows, errors, requests }, null, 2),
  );
  console.log(`${rows.length} real capture/search/original checks passed`);
} catch (e) {
  await page.screenshot({
    path: path.join(out, "failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(out, "failure.json"),
    JSON.stringify({ error: String(e), rows, errors, requests }, null, 2),
  );
  throw e;
} finally {
  await browser.close();
}
