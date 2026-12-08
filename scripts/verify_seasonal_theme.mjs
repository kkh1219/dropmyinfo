// Review-only page. No auth, API, DB, or AI usage.
import { createRequire } from "node:module";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const palettes = JSON.parse(
  await readFile(
    path.join(root, "frontend/review/seasonal/palettes.json"),
    "utf8",
  ),
);
const out = path.join(root, "test-results/seasonal-theme-2026-12-09");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [],
  api = [],
  results = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/api/**", (r) => {
  api.push(r.request().url());
  return r.abort();
});
const check = (v, m) => {
  if (!v) throw Error(m);
};
const metrics = () =>
  page.evaluate(() => {
    const box = (e) => e.getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      small: [...document.querySelectorAll("button")]
        .filter((e) => {
          const b = box(e);
          return b.width < 43.9 || b.height < 43.9;
        })
        .map((e) => e.textContent),
      inputSize: parseFloat(
        getComputedStyle(document.querySelector("textarea")).fontSize,
      ),
      model: document.querySelector(".character").dataset.modelState,
    };
  });
try {
  let releaseModel;
  const modelGate = new Promise((resolve) => {
    releaseModel = resolve;
  });
  await page.route("**/*.glb*", async (route) => {
    if (route.request().resourceType() === "fetch") await modelGate;
    await route.continue();
  });
  await page.goto("http://127.0.0.1:8767/review/seasonal-theme.html");
  await page.getByRole("button", { name: "겨울 · 밤", exact: true }).click();
  releaseModel();
  await page.waitForFunction(
    () => document.querySelector(".character")?.dataset.modelState === "ready",
    {},
    { timeout: 60000 },
  );
  check(
    (await page.locator(".character").getAttribute("data-palette")) ===
      "winter-night",
    "Loading theme selection was overwritten by initial palette",
  );
  await page.unroute("**/*.glb*");
  for (const p of palettes) {
    await page.getByRole("button", { name: p.name, exact: true }).click();
    await page.waitForFunction(
      (id) => document.querySelector(".character")?.dataset.palette === id,
      p.id,
    );
    const m = await metrics();
    check(
      !m.overflow && !m.small.length && m.inputSize >= 16,
      JSON.stringify({ p, m }),
    );
    await page.screenshot({
      path: path.join(out, p.id + ".png"),
      fullPage: true,
    });
    results.push({ type: "palette-model", palette: p.id, ...m });
  }
  // Real model in eight themes already rendered. State/layout matrix avoids repeated GLB loads.
  for (const state of ["normal", "empty", "loading", "error", "long"]) {
    await page.goto(
      "http://127.0.0.1:8767/review/seasonal-theme.html?state=" + state,
    );
    if (["normal", "long"].includes(state))
      await page.waitForFunction(
        () =>
          document.querySelector(".character")?.dataset.modelState === "ready",
        {},
        { timeout: 60000 },
      );
    for (const [width, height] of [
      [320, 568],
      [375, 812],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1440, 900],
      [1920, 1080],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      for (const p of palettes) {
        await page.getByRole("button", { name: p.name, exact: true }).click();
        const m = await metrics();
        check(
          !m.overflow && !m.small.length && m.inputSize >= 16,
          JSON.stringify({ state, width, p: p.id, m }),
        );
        results.push({
          type: "RWD-001",
          state,
          width,
          height,
          palette: p.id,
          ...m,
        });
      }
      if (state === "normal" && [320, 390, 844].includes(width))
        await page.screenshot({
          path: path.join(out, `layout-${width}.png`),
          fullPage: true,
        });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    "http://127.0.0.1:8767/review/seasonal-theme.html?state=error",
  );
  await page.getByRole("button", { name: "다시 확인", exact: true }).click();
  check(
    (await page.locator("h1").innerText()).includes("나중에"),
    "error recovery",
  );
  await page.getByRole("textbox", { name: "링크 또는 메모" }).fill("시안 확인");
  await page.getByRole("button", { name: "입력 시안 확인" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "저장되지 않아요" })
    .waitFor();
  await page.getByRole("button", { name: "봄 · 낮", exact: true }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  check(
    (await page
      .getByRole("button", { name: "봄 · 밤", exact: true })
      .getAttribute("aria-pressed")) === "true",
    "keyboard theme change",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  check(!(await metrics()).overflow, "reduced motion");
  check(!errors.length && !api.length, JSON.stringify({ errors, api }));
  await writeFile(
    path.join(out, "verification.json"),
    JSON.stringify(
      {
        results,
        pageErrors: errors,
        apiRequests: api,
        keyboard: true,
        reducedMotion: true,
      },
      null,
      2,
    ),
  );
  console.log(
    `${results.length} palette/layout checks passed; 0 page errors; 0 API requests; keyboard/recovery/reduced-motion passed`,
  );
} finally {
  await browser.close();
}
