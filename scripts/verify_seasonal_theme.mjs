// Review-only page. No auth, API, DB, or AI usage.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const originalBytes = await readFile(
  path.join(root, "frontend/review/seasonal/palettes.json"),
);
if (
  createHash("sha256").update(originalBytes).digest("hex") !==
  "178f148cb46433ff388afe551031aa0c6f4972abfd91831fbbeeff84c4f38ce8"
)
  throw Error("Original eight palettes changed");
const originals = JSON.parse(originalBytes);
const alternatives = JSON.parse(
  await readFile(
    path.join(root, "frontend/review/seasonal/alternatives.json"),
    "utf8",
  ),
);
const palettes = [
  ...originals,
  ...alternatives.map((a) => ({
    ...originals.find((p) => p.id === a.sourceId),
    ...a,
    name: originals.find((p) => p.id === a.sourceId).name + " 추천",
  })),
];
const out = path.join(root, "test-results/seasonal-alternatives-2026-12-09");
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
  check(
    (await page.locator(".theme-options button").count()) === 16,
    "Expected eight original and eight recommended palettes",
  );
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
  await page
    .getByRole("textbox", { name: "링크 또는 메모" })
    .fill("비교 중 보존할 입력");
  const canvas = await page.locator(".character canvas").elementHandle();
  for (const p of originals) {
    await page.getByRole("button", { name: p.name, exact: true }).click();
    await page
      .getByRole("button", { name: "이 조합 추천안 보기", exact: true })
      .click();
    const alt = alternatives.find((a) => a.sourceId === p.id);
    check(
      (await page.locator("main").getAttribute("data-theme")) === alt.id,
      "Recommended counterpart mismatch",
    );
    await page
      .getByRole("button", { name: "이 조합 원안 보기", exact: true })
      .click();
    check(
      (await page.locator("main").getAttribute("data-theme")) === p.id,
      "Original counterpart mismatch",
    );
  }
  check(
    (await page
      .getByRole("textbox", { name: "링크 또는 메모" })
      .inputValue()) === "비교 중 보존할 입력",
    "Comparison cleared draft",
  );
  check(
    await canvas.evaluate((e) => e.isConnected),
    "Comparison reloaded the model",
  );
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
  // All 16 themes rendered above. State/layout matrix avoids repeated GLB loads.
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
  await page.goto(
    "http://127.0.0.1:8767/review/seasonal-theme.html?palette=summer-night-soft&state=empty",
  );
  check(
    (await page.locator("main").getAttribute("data-theme")) ===
      "summer-night-soft",
    "Alternative deep link",
  );
  const lum = (hex) => {
    const rgb = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return rgb.reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  };
  const contrasts = [];
  for (const p of palettes)
    for (const [fg, bg] of [
      ["text", "card"],
      ["text", "ground"],
      ["muted", "card"],
      ["muted", "ground"],
      ["ground", "action"],
    ]) {
      const [low, high] = [lum(p[fg]), lum(p[bg])].sort((a, b) => a - b),
        ratio = (high + 0.05) / (low + 0.05);
      check(ratio >= 4.5, `Text contrast failed: ${p.id} ${fg}/${bg} ${ratio}`);
      contrasts.push({ palette: p.id, pair: fg + "/" + bg, ratio });
    }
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
        originalsUnchanged: true,
        comparisonRoundTrips: originals.length,
        contrasts,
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
