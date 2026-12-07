// Focused real-server checks for scroll restoration and fresh results on return.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  out = path.join(root, "test-results/capture-flow");
await mkdir(out, { recursive: true });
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
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  }),
  page = await context.newPage();
const origin = "http://127.0.0.1:18769",
  rows = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const check = (v, m) => {
  if (!v) throw Error(m);
};
try {
  const r = await context.request.post(origin + "/api/v1/session/login", {
    headers: { Origin: origin },
    data: { password: "isolated-flow-password" },
  });
  check(r.ok(), "Isolated login required");
  const csrf = (await r.json()).csrf_token;
  const run = Date.now().toString(36),
    term =
      "스크롤복귀" +
      [...run]
        .map((c) => String.fromCharCode(0xac00 + parseInt(c, 36)))
        .join("");
  for (let i = 0; i < 6; i++) {
    const saved = await context.request.post(origin + "/api/v1/captures", {
      headers: { Origin: origin, "X-CSRF-Token": csrf },
      data: {
        kind: "text",
        content:
          `목록 확인 ${run} ${i}\n${term}\n` +
          "충분히 긴 검증 본문입니다. ".repeat(35),
        idempotency_key: `scroll-${run}-${i}`,
        ai_allowed: false,
      },
    });
    check(saved.status() === 201, "Seed capture failed");
  }
  await page.goto(origin + "/#/capture");
  const draft = "화면을 다녀와도 유지할 초안 " + run;
  await page.getByRole("textbox", { name: "링크 또는 메모" }).fill(draft);
  await page
    .getByRole("checkbox", { name: "ChatGPT로 요약·분류 허용" })
    .uncheck();
  await page.getByRole("searchbox").fill(term);
  await page.getByRole("button", { name: "내 자료 찾기", exact: true }).click();
  await page.getByRole("status", { name: "검색 완료" }).waitFor();
  await page.locator(".canvas-drop-surface").hover();
  await page.mouse.wheel(0, 420);
  await page.waitForFunction(
    () => document.querySelector(".canvas-drop-surface").scrollTop > 100,
  );
  const before = await page
    .locator(".canvas-drop-surface")
    .evaluate((e) => e.scrollTop);
  const index = await page.evaluate(() => {
    const area = document
      .querySelector(".canvas-drop-surface")
      .getBoundingClientRect();
    return [...document.querySelectorAll(".result-title")].findIndex((e) => {
      const r = e.getBoundingClientRect();
      return r.top > area.top + 5 && r.bottom < area.bottom - 5;
    });
  });
  check(index >= 0, "No visible result after scroll");
  await page.locator(".result-title").nth(index).click();
  await page.getByRole("link", { name: "원본 다운로드" }).waitFor();
  await page.goBack();
  await page.getByRole("status", { name: "검색 완료" }).waitFor();
  await page.waitForFunction(
    (top) =>
      Math.abs(document.querySelector(".canvas-drop-surface").scrollTop - top) <
      1,
    before,
  );
  check(
    (await page
      .getByRole("textbox", { name: "링크 또는 메모" })
      .inputValue()) === draft,
    "Draft lost",
  );
  check(
    !(await page
      .getByRole("checkbox", { name: "ChatGPT로 요약·분류 허용" })
      .isChecked()),
    "AI preference lost",
  );
  const savedInStorage = await page.evaluate(
    ({ term, draft }) =>
      Object.keys(localStorage).some(
        (k) =>
          localStorage.getItem(k)?.includes(term) ||
          localStorage.getItem(k)?.includes(draft),
      ) ||
      Object.keys(sessionStorage).some((k) =>
        sessionStorage.getItem(k)?.includes(term),
      ),
    { term, draft },
  );
  check(
    !savedInStorage && !page.url().includes(term),
    "Private UI context persisted outside memory",
  );
  rows.push({
    kind: "scroll-draft-policy-context-restored",
    scrollTop: before,
    queryInMemoryOnly: true,
    draftInSameTabSession: true,
  });
  await page.screenshot({
    path: path.join(out, "return-scroll-390.png"),
    fullPage: true,
  });
  await page.locator(".result-title").nth(index).click();
  await page.getByRole("link", { name: "원본 다운로드" }).waitFor();
  const id = new URL(page.url()).hash.split("/")[2];
  const current = await (
    await context.request.get(origin + "/api/v1/documents/" + id)
  ).json();
  const changed = await context.request.post(
    origin + "/api/v1/documents/" + id + "/trash",
    {
      headers: { Origin: origin, "X-CSRF-Token": csrf },
      data: { expected_version: current.version },
    },
  );
  check(
    changed.ok(),
    "Disposable document trash failed " +
      changed.status() +
      " " +
      (await changed.text()),
  );
  await page.goBack();
  await page.getByRole("status", { name: "검색 완료" }).waitFor();
  check(
    (await page.locator(".result-title").count()) === 5,
    "Stale cached result remained after return",
  );
  rows.push({
    kind: "return-requeries-current-document-policy-and-deletion",
    remaining: 5,
  });
  check(!errors.length, JSON.stringify(errors));
  await writeFile(
    path.join(out, "return-validation.json"),
    JSON.stringify({ rows, errors }, null, 2),
  );
  console.log(`${rows.length} real return-context checks passed`);
} catch (e) {
  await page.screenshot({
    path: path.join(out, "return-failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(out, "return-failure.json"),
    JSON.stringify({ error: String(e), rows, errors }, null, 2),
  );
  throw e;
} finally {
  await browser.close();
}
