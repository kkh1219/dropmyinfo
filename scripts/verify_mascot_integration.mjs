// Actual authenticated app/API and GLB under concurrent user actions.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  out = path.join(root, "test-results/mascot-integration");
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
    viewport: { width: 1440, height: 900 },
    reducedMotion: "no-preference",
  }),
  page = await context.newPage();
const origin = "http://127.0.0.1:18769",
  rows = [],
  errors = [];
const check = (v, m) => {
  if (!v) throw Error(m);
};
const state = () =>
  page.locator(".mascot-live-host").evaluate((e) => ({ ...e.dataset }));
const ready = () =>
  page.waitForFunction(
    () =>
      document.querySelector(".mascot-live")?.dataset.mascotState === "ready",
  );
const phase = (p) =>
  page.waitForFunction(
    (p) =>
      document.querySelector(".mascot-tongue-overlay")?.dataset.capturePhase ===
      p,
    p,
  );
page.on("pageerror", (e) => errors.push(e.message));
async function roundTrip(
  size,
  { reduced = false, failure = false, finishAway = false } = {},
) {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await page.emulateMedia({
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const content =
    `통합 저장 ${Date.now()} ` +
    (size[0] === 375
      ? "긴 입력과 동작 우선순위 확인 ".repeat(120)
      : "화면 왕복 대기");
  let release;
  const gate = new Promise((r) => {
    release = r;
  });
  await page.route("**/api/v1/captures", async (r) => {
    await gate;
    if (failure)
      await r.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          code: "REVIEW_FAILURE",
          message: "검증용 저장 실패",
        }),
      });
    else await r.continue();
  });
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/captures") && r.request().method() === "POST",
  );
  void response.catch(() => {});
  await page.getByRole("textbox", { name: "링크 또는 메모" }).fill(content);
  await page.getByRole("button", { name: "자료 저장", exact: true }).click();
  if (!reduced) await phase("waiting");
  await page.getByRole("button", { name: "캘린더 열기", exact: true }).click();
  await page.getByRole("link", { name: "dropmyinfo", exact: true }).waitFor();
  if (finishAway) {
    release();
    check((await response).status() === 201, "Away store failed");
    await page.unroute("**/api/v1/captures");
  }
  await page.getByRole("link", { name: "dropmyinfo", exact: true }).click();
  await ready();
  if (finishAway) {
    await page.waitForTimeout(400);
    check(
      (await page
        .getByRole("textbox", { name: "링크 또는 메모" })
        .inputValue()) === "",
      "Away success did not clear confirmed draft",
    );
    check(
      (await page
        .locator(".mascot-tongue-overlay")
        .getAttribute("data-capture-phase")) === "idle",
      "Historical completed capture replayed",
    );
    rows.push({ kind: "completion-while-away-not-replayed", size });
    return;
  }
  check(
    (await page.locator(".mascot-live").getAttribute("data-mood")) === "saving",
    "RWD pending state lost",
  );
  check(
    await page
      .getByRole("button", { name: "자료 저장", exact: true })
      .isDisabled(),
    "Duplicate save enabled",
  );
  if (!reduced) {
    await phase("waiting");
    check(
      (await state()).socialGreeting === "false",
      "Return greeting overrode pending capture",
    );
  }
  const metrics = await page.evaluate(() => {
    const r = document.querySelector(".mascot-live").getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      font: parseFloat(
        getComputedStyle(document.querySelector("textarea")).fontSize,
      ),
      small: [...document.querySelectorAll("button")]
        .filter(
          (e) =>
            e.getClientRects().length &&
            getComputedStyle(e).visibility !== "hidden",
        )
        .some((e) => {
          const r = e.getBoundingClientRect();
          return r.width < 43.9 || r.height < 43.9;
        }),
      left: r.left,
      right: r.right,
    };
  });
  check(
    !metrics.overflow &&
      !metrics.small &&
      metrics.font >= 16 &&
      metrics.left >= 0 &&
      metrics.right <= size[0] + 1,
    "RWD " + JSON.stringify({ size, metrics }),
  );
  if ([390, 1440].includes(size[0]))
    await page.screenshot({
      path: path.join(out, `pending-return-${size[0]}.png`),
      fullPage: true,
    });
  if (reduced) {
    await page.waitForTimeout(200);
    const before = (await state()).renderCount;
    await page.waitForTimeout(200);
    check(
      (await state()).renderCount === before,
      "Reduced motion kept rendering",
    );
  }
  release();
  check(
    (await response).status() === (failure ? 503 : 201),
    "Unexpected real store outcome",
  );
  await page.unroute("**/api/v1/captures");
  if (!reduced && !failure)
    await page.waitForFunction(
      () =>
        document.querySelector(".mascot-tongue-overlay").dataset
          .captureCarry === "true",
    );
  if (!reduced) await phase("idle");
  if (failure) {
    check(
      (await page
        .getByRole("textbox", { name: "링크 또는 메모" })
        .inputValue()) === content,
      "Failure cleared draft",
    );
    check(
      (await page
        .locator(".mascot-tongue-overlay")
        .getAttribute("data-capture-carry")) !== "true",
      "Failed save carried a document",
    );
    await page.getByRole("textbox", { name: "링크 또는 메모" }).fill("");
  } else
    await page.waitForFunction(
      () => document.querySelector("textarea").value === "",
    );
  rows.push({
    kind: failure
      ? "returned-capture-failure-no-false-success"
      : "RWD-pending-return-and-settle",
    size,
    reduced,
    ...metrics,
  });
}
try {
  const status = await (
    await context.request.get(origin + "/api/v1/app-state")
  ).json();
  const session = await context.request.post(
    origin +
      "/api/v1/" +
      (status.owner_configured ? "session/login" : "owner/setup"),
    {
      headers: { Origin: origin },
      data: {
        password: "isolated-flow-password",
        confirmation: "isolated-flow-password",
        bootstrap: "isolated-flow-bootstrap",
      },
    },
  );
  check(session.ok(), "Isolated owner setup failed");
  await page.goto(origin + "/#/capture");
  await ready();
  await page.waitForFunction(
    () =>
      document.querySelector(".mascot-live-host").dataset.socialGreeting ===
      "true",
  );
  rows.push({ kind: "real-home-arrival-greeting" });
  await page
    .getByRole("checkbox", { name: "ChatGPT로 요약·분류 허용" })
    .uncheck();
  let releaseUpload;
  const uploadGate = new Promise((r) => {
    releaseUpload = r;
  });
  await page.route("**/api/v1/uploads", async (r) => {
    await uploadGate;
    await r.continue();
  });
  const bytes = Buffer.from("통합 동작 확인용 원본 " + Date.now());
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/uploads") && r.request().method() === "POST",
  );
  const dt = await page.evaluateHandle(
    (data) => {
      const d = new DataTransfer();
      d.items.add(
        new File([new Uint8Array(data)], "통합 동작.txt", {
          type: "text/plain",
        }),
      );
      return d;
    },
    [...bytes],
  );
  await page
    .locator(".canvas-drop-surface")
    .dispatchEvent("drop", { clientX: 420, clientY: 340, dataTransfer: dt });
  await phase("waiting");
  const waiting = await page
    .locator(".mascot-tongue-overlay")
    .evaluate((e) => ({ ...e.dataset }));
  check(
    waiting.captureCarry === "false" &&
      Math.abs(Number(waiting.captureTargetX) - 420) < 1 &&
      Math.abs(Number(waiting.captureTargetY) - 340) < 1,
    "Unconfirmed file carried or wrong drop target",
  );
  check(
    (await state()).socialGreeting === "false",
    "Greeting overrode capture",
  );
  rows.push({
    kind: "file-drop-overrides-greeting-and-waits-at-real-target",
    waiting,
  });
  releaseUpload();
  const saved = await response;
  check(saved.status() === 201, "Actual file store failed");
  const doc = await saved.json();
  await page.unroute("**/api/v1/uploads");
  await page.waitForFunction(
    () =>
      document.querySelector(".mascot-tongue-overlay").dataset.captureCarry ===
      "true",
  );
  const original = await context.request.get(
    origin + "/api/v1/documents/" + doc.id + "/original",
  );
  check(
    (await original.body()).equals(bytes) &&
      createHash("sha256").update(bytes).digest("hex") === doc.sha256,
    "Capture confirmation did not match stored bytes",
  );
  rows.push({ kind: "confirmed-real-save-picks-up-identical-original" });
  await phase("idle");
  let releaseText;
  const gate = new Promise((r) => {
    releaseText = r;
  });
  await page.route("**/api/v1/captures", async (r) => {
    await gate;
    await r.continue();
  });
  const pendingResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/captures") && r.request().method() === "POST",
  );
  void pendingResponse.catch(() => {});
  await page
    .getByRole("textbox", { name: "링크 또는 메모" })
    .fill("화면을 왕복하는 동안 대기하는 저장");
  await page.getByRole("button", { name: "자료 저장", exact: true }).click();
  await phase("waiting");
  await page.getByRole("button", { name: "캘린더 열기", exact: true }).click();
  await page.getByRole("link", { name: "dropmyinfo", exact: true }).waitFor();
  await page.getByRole("link", { name: "dropmyinfo", exact: true }).click();
  await ready();
  const mood = await page.locator(".mascot-live").getAttribute("data-mood");
  check(
    mood === "saving",
    "Pending real save lost mascot state after route return: " + mood,
  );
  await phase("waiting");
  rows.push({ kind: "pending-save-remains-saving-after-route-return" });
  releaseText();
  check((await pendingResponse).status() === 201, "Pending actual save failed");
  await page.unroute("**/api/v1/captures");
  await page.waitForFunction(
    () =>
      document.querySelector(".mascot-tongue-overlay").dataset.captureCarry ===
      "true",
  );
  await phase("idle");
  rows.push({ kind: "original-operation-settles-returned-capture" });
  // The relocated mouth must still reach the absolute drop point after walking.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("textbox", { name: "링크 또는 메모" }).fill("");
  await page.getByRole("textbox", { name: "링크 또는 메모" }).blur();
  await page.waitForFunction(
    () =>
      document.querySelector(".mascot-live-host").dataset.walkState ===
      "walking",
    {},
    { timeout: 25000 },
  );
  await page.waitForTimeout(300);
  const walking = await state();
  let walkRelease;
  const walkGate = new Promise((r) => {
    walkRelease = r;
  });
  await page.route("**/api/v1/uploads", async (r) => {
    await walkGate;
    await r.continue();
  });
  const walkResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/uploads") && r.request().method() === "POST",
  );
  void walkResponse.catch(() => {});
  const walkFile = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(
      new File(["걷기 수거 확인"], "걷기 수거.txt", { type: "text/plain" }),
    );
    return d;
  });
  await page
    .locator(".canvas-drop-surface")
    .dispatchEvent("drop", {
      clientX: 45,
      clientY: 280,
      dataTransfer: walkFile,
    });
  await phase("waiting");
  const stopped = await state();
  const reached = await page
    .locator(".mascot-tongue-overlay")
    .evaluate((e) => ({ ...e.dataset }));
  check(
    stopped.walkState === "waiting" &&
      Number(stopped.walkWeight) === 0 &&
      Number(stopped.walkYaw) === 0,
    "Walking did not land before capture",
  );
  check(
    Math.abs(Number(reached.captureTargetX) - 45) < 1 &&
      Math.abs(Number(reached.captureTargetY) - 280) < 1,
    "Walk shifted absolute capture target",
  );
  rows.push({
    kind: "real-mobile-walking-to-file-capture",
    walking,
    stopped,
    reached,
  });
  await page.screenshot({
    path: path.join(out, "walk-to-capture-390.png"),
    fullPage: true,
  });
  walkRelease();
  check((await walkResponse).status() === 201, "Walk upload failed");
  await page.unroute("**/api/v1/uploads");
  await page.waitForFunction(
    () =>
      document.querySelector(".mascot-tongue-overlay").dataset.captureCarry ===
      "true",
  );
  await phase("idle");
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
  ])
    await roundTrip(size, { reduced: size[0] === 844 });
  await roundTrip([390, 844], { failure: true });
  await roundTrip([1440, 900], { finishAway: true });
  check(!errors.length, JSON.stringify(errors));
  await writeFile(
    path.join(out, "validation.json"),
    JSON.stringify({ rows, errors }, null, 2),
  );
  console.log(`${rows.length} real mascot integration checks passed`);
} catch (e) {
  await page.screenshot({
    path: path.join(out, "failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(out, "failure.json"),
    JSON.stringify(
      {
        error: String(e),
        rows,
        errors,
        state: await state().catch(() => null),
      },
      null,
      2,
    ),
  );
  throw e;
} finally {
  await browser.close();
}
