// Synthetic API responses only: no real backup upload or activation.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const browser = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const out = "test-results/resilience-acceptance",
  rows = [],
  errors = [];
const check = (v, m) => {
  if (!v) throw Error(m);
};
try {
  await mkdir(out, { recursive: true });
  for (const size of [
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
    for (const state of ["normal", "empty", "loading", "error", "long"]) {
      const context = await browser.newContext({
        viewport: { width: size[0], height: size[1] },
        hasTouch: size[0] < 1100,
        reducedMotion: "reduce",
      });
      await context.addInitScript(() => {
        window.EventSource = class {
          onopen = null;
          constructor() {
            setTimeout(() => this.onopen?.({}), 0);
          }
          close() {}
        };
      });
      let release,
        activations = 0;
      await context.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith("/app-state"))
          return route.fulfill({
            json: {
              authenticated: true,
              session_id: "backup-rwd",
              csrf_token: "synthetic",
              features: { home_mascot: false },
            },
          });
        if (path.endsWith("/restores/validate")) {
          if (route.request().postData().includes("broken.zip"))
            return route.fulfill({
              status: 422,
              json: {
                code: "INVALID_BACKUP",
                message: "합성 손상 백업: 이전 검증 결과는 사용할 수 없습니다.",
              },
            });
          return route.fulfill({
            json: {
              id: "synthetic",
              nonce: "synthetic",
              document_count: state === "long" ? 123456789 : 2,
              annotation_count: state === "long" ? 123456789 : 1,
            },
          });
        }
        if (path.includes("/restores/")) {
          activations++;
          return route.fulfill({
            status: 409,
            json: {
              code: "NO_ACTIVATION_TEST",
              message: "화면 검증은 복원을 실행하지 않습니다.",
            },
          });
        }
        if (path.endsWith("/backups")) {
          if (state === "loading") await new Promise((r) => (release = r));
          if (state === "error")
            return route.fulfill({
              status: 503,
              json: {
                code: "BACKUP_READ_FAILED",
                message: "백업 목록을 읽지 못했습니다. ".repeat(20),
              },
            });
          return route.fulfill({
            json: {
              items:
                state === "empty"
                  ? []
                  : Array.from(
                      { length: state === "long" ? 60 : 2 },
                      (_, i) => ({
                        id: "synthetic-" + i,
                        state: i ? "FAILED" : "READY",
                        created_at: "2026-12-08T08:00:00Z",
                        document_count: state === "long" ? 123456789 : 2,
                        size: 52148570,
                      }),
                    ),
            },
          });
        }
        return route.fulfill({ json: { state: "WAITING_AUTH", items: [] } });
      });
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("http://127.0.0.1:18769/#/backups");
      await page
        .getByRole("heading", { name: "백업과 복원", exact: true })
        .waitFor();
      if (state === "loading")
        await page
          .getByRole("status")
          .filter({ hasText: "백업 목록을 불러오고 있습니다." })
          .waitFor();
      else if (state === "error")
        await page.getByText(/백업 목록을 읽지 못했습니다/).waitFor();
      else if (state === "empty")
        await page
          .getByText("아직 생성된 백업이 없습니다.", { exact: true })
          .waitFor();
      else
        await page
          .getByRole("link", { name: "다운로드", exact: true })
          .waitFor();
      if (["normal", "long"].includes(state)) {
        await page
          .getByLabel("전체 백업 파일")
          .setInputFiles({
            name:
              "아주긴합성백업이름".repeat(state === "long" ? 25 : 1) + ".zip",
            mimeType: "application/zip",
            buffer: Buffer.from("synthetic-only"),
          });
        await page.getByLabel("현재 비밀번호").waitFor();
        await page.getByLabel("현재 비밀번호").fill("synthetic-only-password");
      }
      const metrics = await page.evaluate(() => {
        const visible = (e) =>
          e.getClientRects().length &&
          getComputedStyle(e).visibility !== "hidden";
        const controls = [
          ...document.querySelectorAll(
            "button,a.btn,input:not([type=checkbox]):not([type=file]),input[type=file],select",
          ),
        ].filter(visible);
        return {
          overflow:
            document.documentElement.scrollWidth > innerWidth + 1 ||
            [...document.querySelectorAll(".panel,main.content")].some(
              (e) => e.scrollWidth > e.clientWidth + 1,
            ),
          small: controls
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return r.width < 43.5 || r.height < 43.5;
            })
            .map(
              (e) =>
                e.getAttribute("aria-label") || e.textContent?.slice(0, 40),
            ),
          smallFont: controls
            .filter((e) => e.matches("input,select"))
            .some((e) => parseFloat(getComputedStyle(e).fontSize) < 16),
        };
      });
      check(
        !metrics.overflow && !metrics.small.length && !metrics.smallFont,
        JSON.stringify({ size, state, ...metrics }),
      );
      rows.push({ kind: "RWD-001-backups", size, state, ...metrics });
      if (
        (size[0] === 320 && ["error", "long"].includes(state)) ||
        (size[0] === 844 && state === "loading")
      )
        await page.screenshot({
          path: out + "/backups-" + size[0] + "-" + state + ".png",
          fullPage: true,
        });
      if (state === "normal") {
        await page
          .getByLabel("전체 백업 파일")
          .setInputFiles({
            name: "broken.zip",
            mimeType: "application/zip",
            buffer: Buffer.from("bad"),
          });
        await page.getByText(/합성 손상 백업:/).waitFor();
        check(
          (await page.getByLabel("현재 비밀번호").count()) === 0 &&
            (await page
              .getByRole("button", { name: "맥북에서 복원 최종 확인" })
              .count()) === 0,
          "Previous restore remains actionable",
        );
        rows.push({
          kind: "changed-invalid-file-clears-previous-result",
          size,
        });
      }
      check(activations === 0, "Unexpected activation");
      release?.();
      await context.close();
    }
  }
  check(!errors.length, JSON.stringify(errors));
  await writeFile(
    out + "/backups-rwd.json",
    JSON.stringify(
      { rows, errors, actual_ai_requests: 0, production_data_used: false },
      null,
      2,
    ) + "\n",
  );
  console.log(rows.length + " backup screen checks passed");
} finally {
  await browser.close();
}
