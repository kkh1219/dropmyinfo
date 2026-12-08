// Two independent simulated clients; a Python supervisor owns the real server.
import { createRequire } from "node:module";
import { access, writeFile } from "node:fs/promises";
import path from "node:path";
const { chromium } = createRequire(
  "/Users/kimkyunghan/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json",
)("playwright");
const control = process.env.DMI_RESTART_CONTROL;
if (
  !control ||
  !path.basename(path.dirname(control)).startsWith("dmi-restart-review-")
)
  throw Error("Disposable supervisor required");
const origin = "http://127.0.0.1:18770",
  out = "test-results/resilience-acceptance";
const browser = await chromium.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  }),
  phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
const rows = [],
  errors = [];
let posts = 0,
  firstId,
  firstKey;
const check = (v, m) => {
  if (!v) throw Error(m);
};
const field = (p) => p.getByRole("textbox", { name: "링크 또는 메모" });
const state = async (c) =>
  (await c.request.get(origin + "/api/v1/app-state")).json();
async function marker(name) {
  for (let i = 0; i < 500; i++) {
    try {
      await access(path.join(control, name));
      return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("Supervisor marker timed out: " + name);
}
try {
  for (const [i, c] of [desktop, phone].entries()) {
    const r = await c.request.post(
      origin + "/api/v1/" + (i ? "session/login" : "owner/setup"),
      {
        headers: { Origin: origin },
        data: {
          password: "isolated-flow-password",
          confirmation: "isolated-flow-password",
          bootstrap: "isolated-flow-bootstrap",
        },
      },
    );
    check(r.ok(), "Disposable login failed");
  }
  const sessions = await Promise.all([state(desktop), state(phone)]);
  const a = await desktop.newPage(),
    b = await phone.newPage();
  for (const p of [a, b]) p.on("pageerror", (e) => errors.push(e.message));
  await Promise.all([
    a.goto(origin + "/#/capture"),
    b.goto(origin + "/#/capture"),
  ]);
  await field(a).waitFor();
  await field(b).waitFor();
  for (const p of [a, b])
    await p
      .getByRole("checkbox", { name: "ChatGPT로 요약·분류 허용" })
      .uncheck();
  await a.route("**/api/v1/captures", async (route) => {
    posts++;
    const body = route.request().postDataJSON();
    if (posts === 1) {
      firstKey = body.idempotency_key;
      const response = await route.fetch();
      check(response.status() === 201, "Original commit failed");
      firstId = (await response.json()).id;
      return route.abort("failed");
    }
    const response = await route.fetch();
    check(response.status() === 201, "Retry failed");
    check(
      body.idempotency_key === firstKey &&
        (await response.json()).id === firstId,
      "Retry identity changed across restart",
    );
    return route.fulfill({ response });
  });
  const original = "재시작 합성 보안 자료\nSSL 복원연결검증 원본";
  await field(a).fill(original);
  await a.getByRole("button", { name: "자료 저장", exact: true }).click();
  await a
    .getByRole("button", { name: "저장 결과 다시 확인", exact: true })
    .waitFor();
  const draft = "저장 결과 확인 중 작성한 새 초안",
    mobileDraft = "폰 조건의 한글 초안\n재시작 후에도 보존";
  await field(a).fill(draft);
  await field(b).fill(mobileDraft);
  await b.getByRole("searchbox").fill("유지할 검색어");
  await writeFile(path.join(control, "restart.request"), "restart");
  await marker("stopped");
  // Actual TCP refusal, without mocking app-state or changing authentication.
  await a
    .getByRole("button", { name: "다시 연결", exact: true })
    .waitFor({ timeout: 20000 });
  check(
    (await field(a).inputValue()) === draft &&
      (await field(b).inputValue()) === mobileDraft,
    "Outage lost drafts",
  );
  await writeFile(path.join(control, "failure-observed"), "observed");
  await marker("restarted");
  await a
    .locator(".connection-notice")
    .waitFor({ state: "hidden", timeout: 25000 });
  const current = await Promise.all([state(desktop), state(phone)]);
  check(
    current.every(
      (s, i) => s.authenticated && s.session_id === sessions[i].session_id,
    ),
    "Restart invalidated sessions",
  );
  check(
    posts === 1 &&
      (await field(b).inputValue()) === mobileDraft &&
      (await b.getByRole("searchbox").inputValue()) === "유지할 검색어",
    "Automatic recovery submitted or lost context",
  );
  await a
    .getByRole("button", { name: "저장 결과 다시 확인", exact: true })
    .click();
  await a
    .getByRole("region", { name: "저장 결과 확인" })
    .waitFor({ state: "hidden" });
  check(
    posts === 2 && (await field(a).inputValue()) === draft,
    "Explicit retry changed newer draft",
  );
  const docs = await (
    await desktop.request.get(origin + "/api/v1/documents?limit=100")
  ).json();
  check(
    docs.total === 1 && docs.items[0].id === firstId,
    "Restart retry duplicated documents",
  );
  const raw = await desktop.request.get(
    origin + "/api/v1/documents/" + firstId + "/original",
  );
  check((await raw.body()).equals(Buffer.from(original)), "Original changed");
  await b.reload();
  await field(b).waitFor();
  check(
    (await field(b).inputValue()) === mobileDraft,
    "Same-session reload lost mobile draft",
  );
  await b.getByRole("searchbox").fill("복원연결검증");
  await b.getByRole("button", { name: "내 자료 찾기", exact: true }).tap();
  await b
    .getByRole("button", { name: docs.items[0].title, exact: true })
    .waitFor();
  rows.push({
    kind: "real-api-process-restart-two-independent-clients",
    same_sessions: true,
    desktop_draft_preserved: true,
    mobile_draft_preserved: true,
    search_context_preserved_until_reload: true,
    automatic_save: false,
    retry_same_key_and_document: true,
    document_count: 1,
    original_bytes_equal: true,
    mobile_search_after_restart: true,
  });
  check(!errors.length, JSON.stringify(errors));
  await writeFile(
    out + "/restart-browser.json",
    JSON.stringify(
      {
        rows,
        errors,
        client_profiles:
          "Mac Chromium desktop and touch emulation; not physical phones",
        actual_ai_requests: 0,
      },
      null,
      2,
    ) + "\n",
  );
  console.log("Two-client actual server restart flow passed");
} finally {
  await browser.close();
}
