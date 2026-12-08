import { createRequire } from "node:module";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const out = path.join(root, "test-results/seasonal-settings");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
  errors = [],
  requests = [],
  results = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/api/**", (r) => {
  requests.push(r.request().url());
  return r.abort();
});
const check = (v, m) => {
  if (!v) throw Error(m);
};
const origin = "http://127.0.0.1:8767/review/home.html";
const seasons = ["spring", "summer", "autumn", "winter"],
  names = ["봄", "여름", "가을", "겨울"];
const waitTheme = (id) =>
  page.waitForFunction((id) => document.body.dataset.theme === id, id);
async function metrics() {
  return page.evaluate(() => {
    const visible = (e) =>
      !!e.getClientRects().length &&
      getComputedStyle(e).visibility !== "hidden";
    const controls = [
      ...document.querySelectorAll(
        "button,input:not([type=file]):not([type=checkbox]),textarea,select,summary",
      ),
    ].filter(visible);
    return {
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      small: controls
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width < 43.5 || r.height < 43.5;
        })
        .map(
          (e) => e.getAttribute("aria-label") || e.textContent?.slice(0, 40),
        ),
      smallInputs: controls.filter(
        (e) =>
          ["INPUT", "TEXTAREA"].includes(e.tagName) &&
          parseFloat(getComputedStyle(e).fontSize) < 16,
      ).length,
    };
  });
}
try {
  await page.goto(origin + "?mascot=live#/capture");
  await page.getByLabel("더보기", { exact: true }).click();
  await page.getByRole("button", { name: "테마 설정", exact: true }).click();
  await page.getByRole("heading", { name: "테마 설정", exact: true }).waitFor();
  check((await page.getByRole("radio").count()) === 4, "Exactly four seasons");
  for (let i = 0; i < 4; i++)
    for (const dark of [false, true]) {
      await page.getByRole("radio", { name: names[i], exact: true }).click();
      const toggle = page.getByRole("switch", {
        name: "다크모드",
        exact: true,
      });
      if ((await toggle.getAttribute("aria-checked")) !== String(dark))
        await toggle.click();
      const id = seasons[i] + "-" + (dark ? "night" : "day");
      await waitTheme(id);
      await page.reload();
      await waitTheme(id);
      check(
        (await page
          .getByRole("radio", { name: names[i], exact: true })
          .getAttribute("aria-checked")) === "true",
        "Reload selection",
      );
      for (const [width, height] of [
        [320, 568],
        [390, 844],
        [768, 1024],
        [1024, 768],
        [1440, 900],
        [1920, 1080],
        [844, 390],
      ]) {
        await page.setViewportSize({ width, height });
        const m = await metrics();
        check(
          !m.overflow && !m.small.length && !m.smallInputs,
          JSON.stringify({ screen: "theme", id, width, m }),
        );
        results.push({ screen: "theme", id, width, height, ...m });
      }
      if (i === 1 && dark)
        await page.screenshot({ path: out + "/theme-844.png", fullPage: true });
      await page.goto(origin + "?mascot=live#/capture");
      await waitTheme(id);
      await page.waitForFunction(
        () =>
          document.querySelector(".mascot-live")?.dataset.mascotState ===
          "ready",
        {},
        { timeout: 45000 },
      );
      check(
        (await page.locator(".mascot-live-host").getAttribute("data-theme")) ===
          id,
        "Model theme mismatch",
      );
      await page.screenshot({ path: out + "/" + id + ".png" });
      // Back to the theme controls via the real menu.
      await page.getByLabel("더보기", { exact: true }).click();
      await page
        .getByRole("button", { name: "테마 설정", exact: true })
        .click();
    }
  for (const state of ["normal", "empty", "loading", "error", "long"])
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1440, 900],
      [1920, 1080],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      for (const season of seasons)
        for (const dark of [false, true]) {
          const id = season + "-" + (dark ? "night" : "day");
          await page.evaluate(
            ({ season, dark }) => {
              localStorage.setItem(
                "dropmyinfo:theme:v1",
                JSON.stringify({ version: 1, season, dark }),
              );
              window.dispatchEvent(
                new StorageEvent("storage", { key: "dropmyinfo:theme:v1" }),
              );
            },
            { season, dark },
          );
          await page.goto(origin + "?state=" + state + "#/capture");
          await waitTheme(id);
          const m = await metrics();
          check(
            !m.overflow && !m.small.length && !m.smallInputs,
            JSON.stringify({ state, width, id, m }),
          );
          results.push({ screen: "home", state, id, width, height, ...m });
        }
    }
  // Representative data screens use the same global tokens without altering original content.
  for (const route of [
    "find",
    "library",
    "settings",
    "reader/review-reader",
    "editor",
    "organize",
    "trash",
    "ai",
    "backups",
    "experiments",
    "calendar",
  ])
    for (const size of [
      [320, 568],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width: size[0], height: size[1] });
      await page.goto(origin + "?state=long#/" + route);
      await page.waitForTimeout(80);
      const m = await metrics();
      check(!m.overflow && !m.smallInputs, JSON.stringify({ route, size, m }));
      results.push({ screen: route, size, ...m });
    }
  await page.goto(origin + "#/theme");
  await page.getByRole("radio", { name: "봄", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  check(
    (await page
      .getByRole("radio", { name: "여름", exact: true })
      .getAttribute("aria-checked")) === "true",
    "Keyboard radio",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  check(!(await metrics()).overflow, "Reduced motion");
  check(
    !errors.length && !requests.length,
    JSON.stringify({ errors, requests }),
  );
  await writeFile(
    out + "/verification.json",
    JSON.stringify(
      {
        results,
        errors,
        requests,
        aiCalls: 0,
        reload: true,
        modelThemes: 8,
        keyboard: true,
      },
      null,
      2,
    ),
  );
  console.log(
    results.length +
      " theme/RWD checks passed; eight model themes; 0 API/AI calls",
  );
} catch (error) {
  await page.screenshot({ path: out + "/failure.png", fullPage: true });
  await writeFile(
    out + "/failure.json",
    JSON.stringify({ error: String(error), errors, results }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
}
