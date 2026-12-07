// Real disposable API/data; delay/error injection is limited to browser requests.
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const origin = "http://127.0.0.1:18769",
  out = "test-results/library-return";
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
  }),
  page = await context.newPage();
let activePage = page;
const rows = [],
  errors = [],
  requests = [],
  tokens = [],
  scopes = [];
const check = (v, m) => {
  if (!v) throw Error(m);
};
const input = (p) => p.getByLabel("자료 검색", { exact: true }),
  titles = (p) => p.locator(".result-title");
const run = Date.now().toString(36),
  term =
    "검색복귀검증" +
    [...run].map((c) => String.fromCharCode(0xac00 + parseInt(c, 36))).join("");
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => {
  if (r.url().includes("/api/"))
    requests.push({ path: new URL(r.url()).pathname, method: r.method() });
  if (r.url().endsWith("/scope-snapshots") && r.method() === "POST")
    scopes.push(r.postDataJSON());
});
page.on("response", async (r) => {
  if (r.url().endsWith("/search") && r.ok()) {
    try {
      tokens.push((await r.json()).search_token);
    } catch {}
  }
});
let csrf = "";
async function mutate(path, method, data) {
  const r = await context.request.fetch(origin + "/api/v1" + path, {
    method,
    headers: { Origin: origin, "X-CSRF-Token": csrf },
    data,
  });
  check(r.ok(), path + " " + r.status());
  return r.json();
}
async function ready(p = page) {
  await input(p).waitFor();
  await p.waitForFunction(
    () =>
      document.querySelector(".result-title") ||
      [...document.querySelectorAll(".empty-state p")].some(
        (e) => !e.textContent.includes("찾고 있습니다."),
      ),
  );
}
async function metrics(p, state, size, mode) {
  const m = await p.evaluate(() => {
    const visible = (e) =>
      e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
    return {
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      small: [
        ...document.querySelectorAll(
          "button,a.btn,select,input:not([type=checkbox]):not([type=file]),.selection-control",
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
            e.getAttribute("aria-label") || e.textContent?.trim().slice(0, 35),
          w: e.getBoundingClientRect().width,
          h: e.getBoundingClientRect().height,
        })),
      fonts: [
        ...document.querySelectorAll(
          "input:not([type=checkbox]):not([type=file]),select",
        ),
      ]
        .filter(visible)
        .map((e) => parseFloat(getComputedStyle(e).fontSize)),
    };
  });
  check(
    !m.overflow && !m.small.length && m.fonts.every((f) => f >= 16),
    JSON.stringify({ mode, state, size, ...m }),
  );
  rows.push({ kind: "RWD-001", mode, state, size, ...m });
}
try {
  const state = await (
    await context.request.get(origin + "/api/v1/app-state")
  ).json();
  const setup = await context.request.post(
    origin +
      "/api/v1/" +
      (state.owner_configured ? "session/login" : "owner/setup"),
    {
      headers: { Origin: origin },
      data: {
        password: "isolated-flow-password",
        confirmation: "isolated-flow-password",
        bootstrap: "isolated-flow-bootstrap",
      },
    },
  );
  check(setup.ok(), "Disposable owner");
  csrf = (await setup.json()).csrf_token;
  const documents = [];
  for (let i = 0; i < 45; i++)
    documents.push(
      await mutate("/captures", "POST", {
        kind: "text",
        title:
          "검증자료 " +
          String(i).padStart(2, "0") +
          (i === 44 ? " " + "긴제목".repeat(55) : ""),
        content:
          term +
          "\n" +
          `보존할 원본 ${i} ${run}\n` +
          "검색과 왕복을 위한 실제 본문입니다. ".repeat(25),
        ai_allowed: false,
        idempotency_key: `library-${run}-${i}`,
      }),
    );
  const longTopic = await mutate("/topics", "POST", {
    name: "긴주제이름".repeat(6),
  });
  for (let n = 0; n < 100; n++) {
    const jobs = await (
      await context.request.get(origin + "/api/v1/jobs")
    ).json();
    if (!jobs.items.some((j) => ["PENDING", "RUNNING"].includes(j.state)))
      break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await page.goto(origin + "/#/find");
  await ready();
  await input(page).fill(term);
  await page.getByRole("button", { name: "찾기", exact: true }).click();
  await titles(page).first().waitFor();
  await page.getByLabel("파일 형식", { exact: true }).selectOption("TXT");
  await titles(page).first().waitFor();
  await page.getByLabel("주제", { exact: true }).selectOption("unclassified");
  await titles(page).first().waitFor();
  await page.getByRole("button", { name: "더 보기", exact: true }).click();
  await page
    .getByRole("checkbox", { name: documents[0].title + " 선택", exact: true })
    .waitFor();
  await page
    .getByRole("checkbox", { name: documents[0].title + " 선택", exact: true })
    .check();
  await page
    .getByRole("checkbox", { name: documents[1].title + " 선택", exact: true })
    .check();
  const draft = "아직 검색하지 않은 입력 " + run;
  await input(page).fill(draft);
  const main = page.locator("main.content");
  await page
    .getByRole("button", { name: documents[0].title, exact: true })
    .scrollIntoViewIfNeeded();
  const top = await main.evaluate((e) => e.scrollTop);
  await page
    .getByRole("button", { name: documents[0].title, exact: true })
    .click();
  await page
    .getByRole("link", { name: "원본 다운로드", exact: true })
    .waitFor();
  let current = await (
    await context.request.get(origin + "/api/v1/documents/" + documents[0].id)
  ).json();
  const title = "수정된 최신 제목 " + run;
  await mutate("/documents/" + current.id, "PATCH", {
    expected_version: current.version,
    title,
  });
  current = await (
    await context.request.get(origin + "/api/v1/documents/" + documents[1].id)
  ).json();
  await mutate("/documents/" + current.id + "/trash", "POST", {
    expected_version: current.version,
  });
  await page.goBack();
  await page.getByRole("button", { name: title, exact: true }).waitFor();
  check(
    (await input(page).inputValue()) === draft,
    "Unsubmitted input lost or auto-submitted",
  );
  check(
    (await page.getByLabel("파일 형식", { exact: true }).inputValue()) ===
      "TXT" &&
      (await page.getByLabel("주제", { exact: true }).inputValue()) ===
        "unclassified",
    "Filters lost",
  );
  check(
    await page
      .getByRole("checkbox", { name: title + " 선택", exact: true })
      .isChecked(),
    "Page-two selection lost",
  );
  check(
    (await page.locator(".selection-control input:checked").count()) === 1 &&
      (await titles(page).count()) === 44,
    "Deleted selection or loaded page count stale",
  );
  const scroll = await main.evaluate((e) => ({
    top: e.scrollTop,
    max: e.scrollHeight - e.clientHeight,
  }));
  check(
    Math.abs(scroll.top - Math.min(top, scroll.max)) < 2,
    "Scroll not restored " + JSON.stringify({ before: top, after: scroll }),
  );
  const bytes = await (
    await context.request.get(
      origin + "/api/v1/documents/" + documents[0].id + "/original",
    )
  ).text();
  check(
    createHash("sha256").update(bytes).digest("hex") === documents[0].sha256,
    "Original content changed",
  );
  const noStoredQuery = await page.evaluate(
    (value) =>
      !location.hash.includes(value) &&
      ![localStorage, sessionStorage].some((store) =>
        Object.keys(store).some((key) => store.getItem(key)?.includes(value)),
      ),
    term,
  );
  check(noStoredQuery, "Private search persisted");
  rows.push({
    kind: "real-page-two-reader-return-refresh-prune-scroll",
    loaded: 44,
    selected: 1,
    unsent_input_preserved: true,
    scroll_before: top,
    scroll_after: scroll.top,
  });
  // Manual query retry must retain the last submitted term rather than the input draft.
  await page.getByRole("button", { name: title, exact: true }).click();
  await page
    .getByRole("link", { name: "원본 다운로드", exact: true })
    .waitFor();
  await page.route("**/api/v1/search", (r) =>
    r.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        code: "REVIEW_FAILURE",
        message: "검증용 검색 장애",
      }),
    }),
  );
  await page.goBack();
  await page.getByRole("alert").waitFor();
  check(
    (await titles(page).count()) === 0 &&
      (await page.getByRole("button", { name: "이 범위에 질문" }).isDisabled()),
    "Stale range active after failed return",
  );
  await page.unroute("**/api/v1/search");
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await page.getByRole("button", { name: title, exact: true }).waitFor();
  check(
    (await input(page).inputValue()) === draft &&
      (await page
        .getByRole("checkbox", { name: title + " 선택", exact: true })
        .isChecked()),
    "Retry changed form/selection",
  );
  rows.push({
    kind: "failed-return-hides-stale-results-and-retries-applied-query",
  });
  await page
    .getByRole("checkbox", { name: title + " 선택", exact: true })
    .uncheck();
  const latest = tokens.at(-1);
  await page.getByRole("button", { name: "이 범위에 질문" }).click();
  await page.getByRole("heading", { name: "내 자료에 질문하기" }).waitFor();
  check(
    scopes.length === 1 && scopes[0].search_token === latest,
    "Reused stale search token",
  );
  check(
    !requests.some((r) => r.path === "/api/v1/answers"),
    "Question auto-submitted",
  );
  rows.push({ kind: "fresh-token-scope-without-auto-inference" });
  await page.goBack();
  await page.getByRole("button", { name: title, exact: true }).waitFor();
  await page.evaluate(() => {
    location.hash = "#/library";
  });
  await ready();
  check((await input(page).inputValue()) === "", "Record view mixed with find");
  await page.getByRole("button", { name: "메모", exact: true }).click();
  await page.getByText("아직 작성한 메모가 없습니다.").waitFor();
  await page.evaluate(() => {
    location.hash = "#/find";
  });
  await page.getByRole("button", { name: title, exact: true }).waitFor();
  check(
    (await input(page).inputValue()) === draft,
    "Find state lost to record tab",
  );
  rows.push({ kind: "find-record-modes-kept-separate" });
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
  for (const mode of ["find", "library"])
    for (const size of sizes) {
      const p = await context.newPage();
      activePage = p;
      await p.setViewportSize({ width: size[0], height: size[1] });
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(origin + "/#/" + mode);
      await ready(p);
      await metrics(p, "normal", size, mode);
      await input(p).fill("절대로없을검증검색어xyzabc");
      await p.getByRole("button", { name: "찾기", exact: true }).click();
      await p
        .getByText("일치하는 자료가 없습니다. 다른 단어로 찾아보세요.", {
          exact: true,
        })
        .waitFor();
      await metrics(p, "empty", size, mode);
      await input(p).fill("아주긴입력".repeat(400));
      await p.getByLabel("주제", { exact: true }).selectOption(longTopic.id);
      await p
        .getByText("일치하는 자료가 없습니다. 다른 단어로 찾아보세요.", {
          exact: true,
        })
        .waitFor();
      await metrics(p, "long-input-topic", size, mode);
      await p.getByLabel("주제", { exact: true }).selectOption("");
      await p
        .getByText("일치하는 자료가 없습니다. 다른 단어로 찾아보세요.", {
          exact: true,
        })
        .waitFor();
      await input(p).fill(term);
      let release, enter;
      const entered = new Promise((resolve) => {
        enter = resolve;
      });
      await p.route("**/api/v1/search", async (route) => {
        await new Promise((r) => {
          release = r;
          enter();
        });
        await route.continue();
      });
      await p.getByRole("button", { name: "찾기", exact: true }).click();
      await entered;
      await p.getByText("찾고 있습니다.", { exact: true }).waitFor();
      await metrics(p, "loading", size, mode);
      release();
      await titles(p).first().waitFor();
      await p.unroute("**/api/v1/search");
      await p.route("**/api/v1/search", (r) =>
        r.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            code: "REVIEW_FAILURE",
            message: "검증용 검색 장애",
          }),
        }),
      );
      await p.getByRole("button", { name: "찾기", exact: true }).click();
      await p.getByRole("alert").waitFor();
      await metrics(p, "error", size, mode);
      if ([320, 390, 844, 1920].includes(size[0]))
        await p.screenshot({
          path: `${out}/${mode}-error-${size[0]}.png`,
          fullPage: true,
        });
      await p.unroute("**/api/v1/search");
      await p.getByRole("button", { name: "다시 불러오기" }).click();
      await titles(p).first().waitFor();
      if (mode === "library") {
        await p.getByRole("button", { name: "메모", exact: true }).click();
        await p.getByText("아직 작성한 메모가 없습니다.").waitFor();
        await metrics(p, "notes-empty", size, mode);
      } else {
        await p.getByLabel("주제", { exact: true }).selectOption(longTopic.id);
        await p
          .getByText("일치하는 자료가 없습니다. 다른 단어로 찾아보세요.", {
            exact: true,
          })
          .waitFor();
        await p.getByRole("button", { name: "캘린더 열기" }).click();
        await p
          .getByRole("heading", { name: "자료 속 일정", exact: true })
          .waitFor();
        await p
          .getByRole("link", { name: "dropmyinfo", exact: true })
          .waitFor();
        await p.route("**/api/v1/topics", (r) =>
          r.fulfill({
            contentType: "application/json",
            body: JSON.stringify({ items: [] }),
          }),
        );
        await p.goBack();
        await p
          .getByRole("option", {
            name: "선택한 주제 · 목록 확인 필요",
            includeHidden: true,
          })
          .waitFor({ state: "attached" });
        await p
          .getByText("일치하는 자료가 없습니다. 다른 단어로 찾아보세요.", {
            exact: true,
          })
          .waitFor();
        await metrics(p, "unavailable-topic", size, mode);
      }
      await p.close();
      activePage = page;
    }
  const auth = await (
    await context.request.get(origin + "/api/v1/app-state")
  ).json();
  await context.request.post(origin + "/api/v1/session/logout", {
    headers: { Origin: origin, "X-CSRF-Token": auth.csrf_token },
    data: {},
  });
  await page.reload();
  await page.getByRole("heading", { name: "나의 자료함 열기" }).waitFor();
  await page
    .getByLabel("비밀번호", { exact: true })
    .fill("isolated-flow-password");
  await page.getByRole("button", { name: "자료함 열기", exact: true }).click();
  await ready();
  check(
    (await input(page).inputValue()) === "" &&
      (await page.locator(".selection-control input:checked").count()) === 0,
    "Old session query survived",
  );
  rows.push({ kind: "actual-session-change-clears-view-memory" });
  check(!errors.length, JSON.stringify(errors));
  await writeFile(
    `${out}/browser.json`,
    JSON.stringify({ rows, errors, real_ai_requests: 0 }, null, 2),
  );
  console.log(`${rows.length} real library return checks passed`);
} catch (e) {
  await activePage.screenshot({ path: `${out}/failure.png`, fullPage: true });
  await writeFile(
    `${out}/failure.json`,
    JSON.stringify({ error: String(e), rows, errors }, null, 2),
  );
  throw e;
} finally {
  await browser.close();
}
