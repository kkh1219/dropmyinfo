// Actual disposable API commits; only the browser's response is discarded.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const origin = "http://127.0.0.1:18769",
  out = "test-results/save-recovery";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});
const page = await context.newPage(),
  rows = [],
  errors = [],
  captures = [],
  uploads = [];
const check = (v, m) => {
  if (!v) throw Error(m);
};
const sha = (b) => createHash("sha256").update(b).digest("hex");
const field = (p) => p.getByRole("textbox", { name: "링크 또는 메모" }),
  save = (p) => p.getByRole("button", { name: "자료 저장", exact: true });
const recovery = (p) => p.getByRole("region", { name: "저장 결과 확인" });
const textRetry = (p) =>
  p.getByRole("button", { name: "저장 결과 다시 확인", exact: true });
const fileRetry = (p) =>
  p.getByRole("button", { name: "파일 저장 결과 다시 확인", exact: true });
const docs = async () =>
  (
    await (
      await context.request.get(origin + "/api/v1/documents?limit=100")
    ).json()
  ).items;
let captureFault = "",
  fileFault = "";
page.on("pageerror", (e) => errors.push(e.message));
async function ready(p = page) {
  await field(p).waitFor();
}
async function noAI(p = page) {
  await p.getByRole("checkbox", { name: "ChatGPT로 요약·분류 허용" }).uncheck();
}
async function confirmed() {
  await page.waitForFunction(
    () => document.querySelector("textarea").value === "",
  );
}
async function verifyOriginal(id, bytes) {
  const r = await context.request.get(
    origin + "/api/v1/documents/" + id + "/original",
  );
  check(r.ok() && (await r.body()).equals(bytes), "Original bytes changed");
}
async function metrics(p, state, size) {
  const m = await p.evaluate(() => {
    const layer = document.querySelector(".mascot-review-layer");
    const pending = !!document.querySelector(".save-recovery");
    const vis = (e) =>
      e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
    return {
      recovery_uncovered:
        !pending || !layer || getComputedStyle(layer).display === "none",
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      small: [
        ...document.querySelectorAll(
          "button,a.btn,input:not([type=checkbox]):not([type=file]),select",
        ),
      ]
        .filter(vis)
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width < 43.9 || r.height < 43.9;
        })
        .map((e) => e.textContent?.trim()),
      fonts: [
        ...document.querySelectorAll(
          "textarea,input:not([type=checkbox]):not([type=file])",
        ),
      ]
        .filter(vis)
        .map((e) => parseFloat(getComputedStyle(e).fontSize)),
    };
  });
  check(
    m.recovery_uncovered &&
      !m.overflow &&
      !m.small.length &&
      m.fonts.every((f) => f >= 16),
    JSON.stringify({ state, size, ...m }),
  );
  rows.push({ kind: "RWD-001", state, size, ...m });
}
try {
  const initial = await (
    await context.request.get(origin + "/api/v1/app-state")
  ).json();
  const setup = await context.request.post(
    origin +
      "/api/v1/" +
      (initial.owner_configured ? "session/login" : "owner/setup"),
    {
      headers: { Origin: origin },
      data: {
        password: "isolated-flow-password",
        confirmation: "isolated-flow-password",
        bootstrap: "isolated-flow-bootstrap",
      },
    },
  );
  check(setup.ok(), "Disposable owner setup");
  await page.route("**/api/v1/captures", async (route) => {
    const body = route.request().postDataJSON(),
      fault = captureFault;
    captureFault = "";
    captures.push({
      key: body.idempotency_key,
      content: body.content,
      allowed: body.ai_allowed,
      fault,
    });
    if (fault === "before") return route.abort("failed");
    const response = await route.fetch();
    check(response.status() === 201, "Actual capture failed");
    captures.at(-1).id = (await response.json()).id;
    if (fault === "after") return route.abort("failed");
    if (fault === "json")
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: '{"id":',
      });
    await route.fulfill({ response });
  });
  await page.route("**/api/v1/uploads", async (route) => {
    const body = route.request().postData().toString(),
      name = body.match(/filename="([^"]+)"/)?.[1],
      key = body.match(/name="idempotency_key"\r\n\r\n([^\r\n]+)/)?.[1],
      allowed = body.match(/name="ai_allowed"\r\n\r\n([^\r\n]+)/)?.[1];
    const fault = fileFault === name;
    if (fault) fileFault = "";
    uploads.push({ name, key, allowed, fault });
    const response = await route.fetch();
    check(response.status() === 201, "Actual upload failed");
    uploads.at(-1).id = (await response.json()).id;
    if (fault) return route.abort("failed");
    await route.fulfill({ response });
  });
  if (!process.env.DMI_RECOVERY_RWD_ONLY) {
    await page.goto(origin + "/#/capture");
    await ready();
    await noAI();
    const run = Date.now().toString(36),
      original = "실제 중복 방지 검증 " + run;
    captureFault = "after";
    await field(page).fill(original);
    await save(page).click();
    await textRetry(page).waitFor();
    check((await docs()).length === 1, "First request must really commit");
    check(
      (await field(page).inputValue()) === original,
      "Unknown response cleared draft",
    );
    await page
      .getByRole("checkbox", { name: "ChatGPT로 요약·분류 허용" })
      .check();
    await save(page).click();
    await page.getByText(/이 내용의 이전 저장 결과를 먼저 확인/).waitFor();
    check(captures.length === 1, "Changed policy created duplicate");
    const newDraft = "이전 저장 확인 중 새로 쓴 초안 " + run;
    await field(page).fill(newDraft);
    await page.reload();
    await ready();
    await textRetry(page).waitFor();
    check(captures.length === 1, "Restoration auto-submitted");
    await textRetry(page).focus();
    await page.keyboard.press("Enter");
    await recovery(page).waitFor({ state: "hidden" });
    check(
      captures.length === 2 &&
        captures[0].key === captures[1].key &&
        captures[0].id === captures[1].id,
      "Retry did not return same document",
    );
    check(
      (await docs()).length === 1 &&
        (await field(page).inputValue()) === newDraft,
      "Retry duplicated or removed new draft",
    );
    await verifyOriginal(captures[0].id, Buffer.from(original));
    rows.push({
      kind: "lost-committed-response-reload-keyboard-retry",
      same_id: true,
      same_key: true,
      documents: 1,
      new_draft_preserved: true,
    });
    await noAI();
    await field(page).fill(original);
    await save(page).click();
    await confirmed();
    check(
      (await docs()).length === 2 && captures[2].key !== captures[0].key,
      "Intentional separate save was suppressed",
    );
    rows.push({ kind: "confirmed-identical-content-is-a-new-intent" });
    captureFault = "before";
    await field(page).fill("전송 전 단절 " + run);
    await save(page).click();
    await textRetry(page).waitFor();
    const beforeKey = captures.at(-1).key;
    check((await docs()).length === 2, "Before-send fault committed");
    await page.getByRole("button", { name: "캘린더 열기" }).click();
    await page.getByRole("link", { name: "dropmyinfo", exact: true }).click();
    await ready();
    await textRetry(page).click();
    await confirmed();
    check(
      captures.at(-1).key === beforeKey && (await docs()).length === 3,
      "Before-send retry or route restoration failed",
    );
    rows.push({ kind: "not-committed-before-send-route-return-safe-retry" });
    captureFault = "json";
    await field(page).fill("완료 본문 손상 " + run);
    await save(page).click();
    await textRetry(page).waitFor();
    const malformed = captures.at(-1);
    await textRetry(page).click();
    await confirmed();
    check(
      captures.at(-1).id === malformed.id && (await docs()).length === 4,
      "Malformed JSON duplicated",
    );
    rows.push({ kind: "committed-malformed-json-response-safe-retry" });
    const url = "http://127.0.0.1:1/recovery-" + run;
    captureFault = "after";
    await field(page).fill(newDraft);
    await page
      .getByRole("region", { name: "자료 넣기", exact: true })
      .evaluate((e, url) => {
        const d = new DataTransfer();
        d.setData("text/uri-list", url);
        e.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: d,
            clientX: 70,
            clientY: 300,
          }),
        );
      }, url);
    await textRetry(page).waitFor();
    const dropped = captures.at(-1);
    await textRetry(page).click();
    await recovery(page).waitFor({ state: "hidden" });
    check(
      captures.at(-1).id === dropped.id &&
        (await field(page).inputValue()) === newDraft,
      "Dropped URL retry changed original or draft",
    );
    rows.push({ kind: "dropped-url-retry-retains-unrelated-draft" });
    await field(page).fill("");
    const first = {
        name: "first.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("첫 원본 " + run),
      },
      second = {
        name: "second.txt",
        mimeType: "text/plain",
        buffer: Buffer.alloc(1024 * 1024 + 7, 65),
      };
    fileFault = second.name;
    await page.getByLabel("보관할 파일 선택").setInputFiles([first, second]);
    await fileRetry(page).waitFor();
    check(uploads.length === 2, "Initial batch missing");
    const fileRows = uploads.slice();
    await page.reload();
    await ready();
    await noAI();
    await fileRetry(page).waitFor();
    check(uploads.length === 2, "File restoration auto-submitted");
    await page.getByLabel("보관할 파일 선택").setInputFiles([first, second]);
    await recovery(page).waitFor({ state: "hidden" });
    check(
      uploads.length === 3 &&
        uploads[2].key === fileRows[1].key &&
        uploads[2].id === fileRows[1].id,
      "Batch retried confirmed file or changed key",
    );
    await verifyOriginal(fileRows[0].id, first.buffer);
    await verifyOriginal(fileRows[1].id, second.buffer);
    rows.push({
      kind: "partial-file-batch-reload-reselect-skips-confirmed",
      posts: 3,
      documents: 2,
      original_hashes: [sha(first.buffer), sha(second.buffer)],
    });
    const pendingFile = {
      name: "same-metadata.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("abc"),
    };
    fileFault = pendingFile.name;
    await page.getByLabel("보관할 파일 선택").setInputFiles(pendingFile);
    await fileRetry(page).waitFor();
    const pending = uploads.at(-1),
      count = uploads.length;
    await page.reload();
    await ready();
    let chooserPromise = page.waitForEvent("filechooser");
    await fileRetry(page).click();
    await (
      await chooserPromise
    ).setFiles({ ...pendingFile, buffer: Buffer.from("xyz") });
    await page.getByText(/파일 내용이 달라 전송하지 않았습니다/).waitFor();
    check(uploads.length === count, "Metadata-only matching sent changed file");
    chooserPromise = page.waitForEvent("filechooser");
    await fileRetry(page).click();
    await (await chooserPromise).setFiles(pendingFile);
    await recovery(page).waitFor({ state: "hidden" });
    check(
      uploads.at(-1).key === pending.key &&
        uploads.at(-1).id === pending.id &&
        uploads.at(-1).allowed === "false",
      "Explicit file retry changed request or AI policy",
    );
    rows.push({
      kind: "same-name-size-changed-bytes-blocked-then-correct-file-recovered",
    });
    // Storage-denial recovery stays in this tab and never reports success early.
    await noAI();
    await page.evaluate(() => {
      Object.getPrototypeOf(sessionStorage).setItem = () => {
        throw new DOMException("Denied", "SecurityError");
      };
    });
    captureFault = "after";
    await field(page).fill("보관 차단 중 검증 " + run);
    await save(page).click();
    await textRetry(page).waitFor();
    await page.locator(".home-draft-warning").waitFor();
    const denied = captures.at(-1);
    await textRetry(page).click();
    await confirmed();
    check(captures.at(-1).id === denied.id, "Storage denied retry duplicated");
    rows.push({ kind: "storage-denied-same-tab-retry-safe" });
  }
  const sizes = [
    [320, 568],
    [375, 667],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
    [1920, 1080],
    [844, 390],
    [667, 375],
  ];
  for (const size of sizes) {
    const p = await context.newPage();
    await p.setViewportSize({ width: size[0], height: size[1] });
    p.on("pageerror", (e) => errors.push(e.message));
    let release,
      hold = false;
    const reject = (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          code: "REVIEW_FAILURE",
          message: "분리된 화면 검증 장애",
        }),
      });
    await p.route("**/api/v1/captures", async (route) => {
      if (hold)
        await new Promise((resolve) => {
          release = resolve;
        });
      await reject(route);
    });
    await p.route("**/api/v1/uploads", reject);
    await p.goto(origin + "/#/capture");
    await ready(p);
    await noAI(p);
    await metrics(p, "empty", size);
    await field(p).fill("정상 입력");
    await metrics(p, "normal", size);
    await field(p).fill("긴입력줄바꿈없는본문".repeat(500));
    await metrics(p, "long", size);
    await save(p).click();
    await textRetry(p).waitFor();
    await metrics(p, "unknown-response", size);
    await p.getByLabel("보관할 파일 선택").setInputFiles({
      name: "아주긴파일이름".repeat(15) + ".txt",
      mimeType: "text/plain",
      buffer: Buffer.from("synthetic"),
    });
    await fileRetry(p).waitFor();
    await metrics(p, "mixed-long-file-name", size);
    hold = true;
    await textRetry(p).click();
    await p.waitForFunction(
      () => document.querySelector(".save-recovery button").disabled,
    );
    await metrics(p, "retry-loading", size);
    if ([320, 390, 844, 1920].includes(size[0]))
      await p.screenshot({
        path: `${out}/recovery-${size[0]}.png`,
        fullPage: true,
      });
    release();
    hold = false;
    await p.waitForFunction(
      () => !document.querySelector(".save-recovery button").disabled,
    );
    await p.evaluate(() => {
      Object.getPrototypeOf(sessionStorage).setItem = () => {
        throw new DOMException("Denied", "SecurityError");
      };
    });
    await textRetry(p).click();
    await p.locator(".home-draft-warning").waitFor();
    await metrics(p, "storage-denied", size);
    await p.close();
  }
  const finalPage = await context.newPage();
  finalPage.on("pageerror", (e) => errors.push(e.message));
  const finalRequests = [];
  await finalPage.route("**/api/v1/captures", async (route) => {
    const body = route.request().postDataJSON();
    const response = await route.fetch();
    check(response.status() === 201, "Final real retry failed");
    finalRequests.push({
      key: body.idempotency_key,
      id: (await response.json()).id,
    });
    if (finalRequests.length === 1) return route.abort("failed");
    return route.fulfill({ response });
  });
  await finalPage.goto(origin + "/#/capture");
  await ready(finalPage);
  await noAI(finalPage);
  await finalPage.waitForFunction(
    () =>
      document.querySelector(".mascot-live")?.dataset.mascotState === "ready",
  );
  await field(finalPage).fill("캐릭터 가림 해제 실제 재시도 " + Date.now());
  await save(finalPage).click();
  await textRetry(finalPage).waitFor();
  check(
    await finalPage
      .locator(".mascot-review-layer")
      .evaluate((e) => getComputedStyle(e).display === "none"),
    "Recovery is covered by character",
  );
  await textRetry(finalPage).click();
  await recovery(finalPage).waitFor({ state: "hidden" });
  await finalPage.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".mascot-review-layer"))
        .display !== "none" &&
      document.querySelector(".mascot-tongue-overlay")?.dataset.capturePhase ===
        "idle",
  );
  check(
    finalRequests.length === 2 &&
      finalRequests[0].key === finalRequests[1].key &&
      finalRequests[0].id === finalRequests[1].id,
    "Final retry changed identity",
  );
  rows.push({
    kind: "final-real-retry-restores-uncovered-character-and-idle",
    same_key: true,
    same_id: true,
  });
  await finalPage.close();
  check(!errors.length, JSON.stringify(errors));
  await writeFile(
    `${out}/${process.env.DMI_RECOVERY_RWD_ONLY ? "rwd" : "browser"}.json`,
    JSON.stringify(
      { rows, captures, uploads, errors, real_ai_requests: 0 },
      null,
      2,
    ),
  );
  console.log(`${rows.length} real save recovery checks passed`);
} catch (e) {
  await page.screenshot({ path: `${out}/failure.png`, fullPage: true });
  await writeFile(
    `${out}/failure.json`,
    JSON.stringify(
      { error: String(e), rows, captures, uploads, errors },
      null,
      2,
    ),
  );
  throw e;
} finally {
  await browser.close();
}
