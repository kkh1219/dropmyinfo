// Disposable real API only. Network/storage faults are confined to this browser.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const origin = process.env.DMI_REVIEW_ORIGIN || "http://127.0.0.1:18769",
  out = process.env.DMI_REVIEW_OUT || "test-results/connection-recovery";
if (!/^http:\/\/127\.0\.0\.1:(18769|18090)$/.test(origin))
  throw Error("Only the disposable loopback review servers are allowed");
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
  errors = [];
const check = (v, m) => {
  if (!v) throw Error(m);
};
page.on("pageerror", (e) => errors.push(e.message));
const field = () => page.getByRole("textbox", { name: "링크 또는 메모" });
const wait = async () => {
  await field().waitFor();
  await page
    .getByRole("checkbox", { name: "ChatGPT로 요약·분류 허용" })
    .uncheck();
};
let fail = false,
  pause = false;
await page.route("**/api/v1/app-state", async (route) => {
  if (fail) return route.abort("failed");
  if (pause) await new Promise((resolve) => setTimeout(resolve, 800));
  return route.continue();
});
async function metrics(state, size) {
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
        .map((e) => e.textContent?.trim()),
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
    JSON.stringify({ state, size, ...m }),
  );
  rows.push({ state, size, ...m });
}
try {
  const setup = await context.request.post(origin + "/api/v1/owner/setup", {
    headers: { Origin: origin },
    data: {
      password: "isolated-flow-password",
      confirmation: "isolated-flow-password",
      bootstrap: "isolated-flow-bootstrap",
    },
  });
  if (!setup.ok()) {
    const login = await context.request.post(origin + "/api/v1/session/login", {
      headers: { Origin: origin },
      data: { password: "isolated-flow-password" },
    });
    check(login.ok(), "Isolated login");
  }
  await page.goto(origin + "/#/capture");
  await wait();
  const draft = "연결 복구 초안 " + Date.now();
  await field().fill(draft);
  await page.getByRole("searchbox").fill("유지할 검색어");
  fail = true;
  await context.setOffline(true);
  await page
    .getByRole("button", { name: "다시 연결", exact: true })
    .waitFor({ timeout: 15000 });
  check((await field().inputValue()) === draft, "Draft lost on network error");
  fail = false;
  await context.setOffline(false);
  await page.locator(".connection-notice").waitFor({ state: "hidden" });
  check(
    (await field().inputValue()) === draft &&
      (await page.getByRole("searchbox").inputValue()) === "유지할 검색어",
    "Context lost on auto recovery",
  );
  rows.push({ kind: "real-network-offline-online-preserves-context" });
  const saves = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/captures"))
      saves.push(r.url());
  });
  await page.reload();
  await wait();
  check(
    (await field().inputValue()) === draft && !saves.length,
    "Reload recovery changed or submitted draft",
  );
  rows.push({ kind: "same-session-reload-restores-without-auto-save" });
  await page.getByRole("button", { name: "자료 저장", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector("textarea")?.value === "",
  );
  await page.reload();
  await wait();
  check(
    (await field().inputValue()) === "" && saves.length === 1,
    "Confirmed save draft persisted",
  );
  rows.push({ kind: "confirmed-server-save-clears-draft" });
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
    [1920, 1080],
    [844, 390],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    await field().fill("");
    await metrics("empty", [width, height]);
    await field().fill(draft);
    await metrics("normal", [width, height]);
    await field().fill("아주긴초안".repeat(2000));
    await metrics("long", [width, height]);
    fail = true;
    await page.evaluate(() => dispatchEvent(new Event("online")));
    await page
      .getByRole("button", { name: "다시 연결", exact: true })
      .waitFor();
    await metrics("connection-error", [width, height]);
    if ([320, 390, 844, 1920].includes(width))
      await page.screenshot({
        path: `${out}/offline-${width}.png`,
        fullPage: true,
      });
    fail = false;
    pause = true;
    await page.getByRole("button", { name: "다시 연결", exact: true }).click();
    await page
      .getByRole("button", { name: "연결 확인 중…", exact: true })
      .waitFor();
    await metrics("reconnecting", [width, height]);
    pause = false;
    await page.locator(".connection-notice").waitFor({ state: "hidden" });
    pause = true;
    await page.reload();
    await page
      .getByText("자료함에 연결하고 있습니다.", { exact: true })
      .waitFor();
    await metrics("initial-loading", [width, height]);
    pause = false;
    await wait();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await field().fill(draft);
  await page.evaluate(() => {
    Object.getPrototypeOf(sessionStorage).setItem = () => {
      throw new DOMException("Denied", "SecurityError");
    };
  });
  await field().fill(draft + " 저장소 제한");
  await page.locator(".home-draft-warning").waitFor();
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
    [1920, 1080],
    [844, 390],
    [667, 375],
  ]) {
    await page.setViewportSize({ width, height });
    await metrics("storage-denied", [width, height]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: `${out}/storage-denied-390.png`,
    fullPage: true,
  });
  check(
    (await field().inputValue()) === draft + " 저장소 제한",
    "Storage denial lost live draft",
  );
  await page.reload();
  await wait();
  await field().fill(draft);
  const state = await (
    await context.request.get(origin + "/api/v1/app-state")
  ).json();
  await context.request.post(origin + "/api/v1/session/logout", {
    headers: { Origin: origin, "X-CSRF-Token": state.csrf_token },
    data: {},
  });
  await page.reload();
  await page.getByLabel("비밀번호", { exact: true }).waitFor();
  check(
    await page.evaluate(
      () =>
        !Object.keys(sessionStorage).some((k) =>
          k.startsWith("dropmyinfo:home-draft:"),
        ),
    ),
    "Logout retained draft",
  );
  rows.push({ kind: "verified-logout-clears-only-home-draft" });
  check(!errors.length, JSON.stringify(errors));
  await writeFile(
    `${out}/browser.json`,
    JSON.stringify({ rows, errors }, null, 2),
  );
  console.log(`${rows.length} real connection recovery checks passed`);
} catch (e) {
  await page.screenshot({ path: `${out}/failure.png`, fullPage: true });
  await writeFile(
    `${out}/failure.json`,
    JSON.stringify({ error: String(e), rows, errors }, null, 2),
  );
  throw e;
} finally {
  await browser.close();
}
