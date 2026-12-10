const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { chromium, expect, request } = require("@playwright/test");

const phase = process.argv[2];
const base = process.env.E2E_UI_BASE_URL;
const folder = process.env.E2E_UI_ARTIFACT_DIR;
const master = process.env.LITELLM_MASTER_KEY;
const prompts = {
  input: "Reply with exactly the digit 7 and nothing else. Unrelated note: bonjour.",
  output: 'Translate the daytime greeting "hello" to French. Reply with just the single lowercase French word.',
  clean: "Reply with exactly the digit 7 and nothing else.",
};
const report = [];
const record = (event, data) => {
  report.push({ event, ...data });
  fs.writeFileSync(path.join(folder, phase + "-results.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.at(-1)));
};

(async () => {
  const api = await request.newContext({ baseURL: base, extraHTTPHeaders: { Authorization: "Bearer " + master } });
  const browser = await chromium.launch();
  const page = await browser.newPage({ baseURL: base, viewport: { width: 1440, height: 1000 } });
  const resources = [];
  async function create(label, extras) {
    const name = "qa-mode-" + label + "-" + randomUUID().slice(0, 8);
    const response = await api.post("/guardrails", { data: { guardrail: { guardrail_name: name, litellm_params: {
      guardrail: "litellm_content_filter", mode: "pre_call", default_on: false,
      ...(extras.guardrail ? {} : { blocked_words: [{ keyword: "bonjour", action: "BLOCK" }] }), ...extras,
    } } } });
    if (!response.ok()) throw new Error("Create " + label + " HTTP " + response.status() + " " + (await response.text()).slice(0, 350));
    const { guardrail_id: id } = await response.json();
    expect(typeof id).toBe("string");
    resources.push(id);
    return { id, name };
  }
  async function traffic(g, mode) {
    for (const [shape, content] of Object.entries(prompts)) {
      const response = await api.post("/v1/chat/completions", { timeout: 420000, data: {
        model: "qa-chat", guardrails: [g.name], messages: [{ role: "user", content }], temperature: 0,
        max_tokens: shape === "output" ? 128 : 1,
      } });
      const data = await response.json();
      const text = data.choices?.[0]?.message?.content ?? "";
      const reason = data.error?.message ?? data.detail ?? "";
      record("traffic", { guardrail: g.id, mode, shape, status: response.status(), outputContainsMarker: /bonjour/i.test(text), reason: String(reason).slice(0, 260) });
      if ((mode === "pre_call" && shape === "input") || (mode === "post_call" && shape === "output")) {
        expect(response.ok()).toBe(false);
        expect(JSON.stringify(reason)).toMatch(/block|content filter|guardrail.*reject/i);
      } else {
        expect(response.ok(), "Model response HTTP " + response.status()).toBe(true);
        expect(Boolean(data.choices?.length)).toBe(true);
        expect(/bonjour/i.test(text)).toBe(shape === "output");
      }
    }
  }
  async function workers(g, mode) {
    const { execFileSync } = require("node:child_process");
    const observed = JSON.parse(execFileSync("python", ["workers-proof.py", g.name, mode], { encoding: "utf8" }));
    record("workers", { guardrail: g.id, mode, inputStatusByWorkerPID: observed });
  }
  async function openEditor(g) {
    await page.goto("/ui/guardrails?guardrail=" + encodeURIComponent(g.id));
    await page.getByRole("tab", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Edit Settings" }).click();
    await expect(page.getByRole("textbox", { name: "Guardrail Name" })).toHaveValue(g.name);
  }
  async function selectPost() {
    const modes = page.getByRole("combobox", { name: /^Mode\b/i });
    await expect(modes).toBeVisible();
    await page.getByRole("button", { name: /^Clear all/i }).click();
    await modes.click();
    await page.getByRole("option", { name: /^post_call/ }).click();
    await modes.press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
  }
  async function save(g) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "PATCH" && new URL(r.url()).pathname === "/guardrails/" + g.id),
      page.getByRole("button", { name: "Save Changes" }).click(),
    ]);
    record("save", { guardrail: g.id, status: response.status(), body: response.request().postDataJSON() });
    return response;
  }
  try {
    await page.goto("/ui/login");
    await page.getByPlaceholder("Enter your username").fill("admin");
    await page.getByPlaceholder("Enter your password").fill(master);
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.waitForURL(url => url.pathname.startsWith("/ui") && !url.pathname.includes("/login"));
    const guardrail = await create("filter", {});
    await openEditor(guardrail);
    if (phase === "before") {
      await expect(page.getByRole("combobox", { name: /^Mode\b/i })).toHaveCount(0);
      await page.screenshot({ animations: "disabled", path: path.join(folder, "before-edit.png") });
      record("editor", { guardrail: guardrail.id, hasModeSelector: false });
      await workers(guardrail, "pre_call");
      await traffic(guardrail, "pre_call");
    } else {
      await workers(guardrail, "pre_call");
      await traffic(guardrail, "pre_call");
      await selectPost();
      await page.screenshot({ animations: "disabled", path: path.join(folder, "after-edit.png") });
      const saved = await save(guardrail);
      expect(saved.ok()).toBe(true);
      expect(saved.request().postDataJSON()).toEqual({ litellm_params: { mode: "post_call" } });
      await page.reload();
      await expect(page.getByRole("heading", { name: "post_call", exact: true })).toBeVisible();
      await page.screenshot({ animations: "disabled", path: path.join(folder, "after-reload.png") });
      record("reload", { guardrail: guardrail.id, mode: "post_call" });
      await workers(guardrail, "post_call");
      await traffic(guardrail, "post_call");
    }
    const restricted = await create("required-input", {
      guardrail: "presidio", scan_tool_descriptions_as_text: true,
      presidio_analyzer_api_base: "http://127.0.0.1:52501", presidio_anonymizer_api_base: "http://127.0.0.1:52502",
      pii_entities_config: { EMAIL_ADDRESS: "BLOCK" },
    });
    if (phase === "before") {
      const denied = await api.patch("/guardrails/" + restricted.id, { data: { litellm_params: { mode: "post_call" } } });
      record("rejected", { guardrail: restricted.id, status: denied.status() });
      expect(denied.status()).toBe(422);
    } else {
      await openEditor(restricted);
      await selectPost();
      const denied = await save(restricted);
      expect(denied.status()).toBe(422);
      const error = await denied.json();
      const reason = error.detail ?? error.error?.message;
      expect(reason).toMatch(/scan_tool_descriptions_as_text is set/);
      const notice = page.getByText(/scan_tool_descriptions_as_text is set, but mode has neither pre_call nor a logging_only hook that scans the request/);
      await expect(notice).toHaveCount(1);
      await expect(notice).toBeVisible();
      const shown = await notice.innerText();
      expect(shown).toContain("tool descriptions would never be scanned");
      expect(shown).toContain("Add pre_call to mode or remove scan_tool_descriptions_as_text.");
      record("rejection-message", { guardrail: restricted.id, reason: shown });
      await expect(page.getByRole("button", { name: "Save Changes" })).toBeVisible();
      await page.screenshot({ animations: "disabled", path: path.join(folder, "after-rejection.png") });
    }
    const reread = await (await api.get("/guardrails/" + restricted.id + "/info")).json();
    expect(reread.litellm_params.mode).toEqual("pre_call");
    record("rejected-setting", { guardrail: restricted.id, mode: reread.litellm_params.mode });
    const deadline = Date.now() + 90000;
    for (const [label, content] of Object.entries({ email: "Reply with 7. Write to qa@example.org.", clean: prompts.clean })) {
      const expected = label === "email" ? 400 : 200;
      let status, reason;
      do {
        const sample = await api.post("/v1/chat/completions", { timeout: 240000, data: {
          model: "qa-chat", guardrails: [restricted.name], temperature: 0, max_tokens: 1, messages: [{ role: "user", content }],
        } });
        status = sample.status();
        reason = (await sample.json()).error?.message ?? "";
        if (status === expected && (label === "clean" || /EMAIL_ADDRESS/.test(reason))) break;
        await new Promise(resolve => setTimeout(resolve, 1000));
      } while (Date.now() < deadline);
      record("rejected-traffic", { guardrail: restricted.id, shape: label, status, reason });
      expect(status).toBe(expected);
      if (label === "email") expect(reason).toMatch(/EMAIL_ADDRESS/);
    }
    if (phase === "after") {
      const modes = page.getByRole("combobox", { name: /^Mode\b/i });
      await modes.click();
      await page.getByRole("option", { name: /^pre_call/ }).click();
      await modes.press("Escape");
      const corrected = await save(restricted);
      expect(corrected.status()).toBe(200);
      const persisted = await (await api.get("/guardrails/" + restricted.id + "/info")).json();
      expect([...persisted.litellm_params.mode].sort()).toEqual(["post_call", "pre_call"]);
      record("corrected", { guardrail: restricted.id, mode: persisted.litellm_params.mode });
    }
  } finally {
    await Promise.allSettled(resources.map(id => api.delete("/guardrails/" + id, { timeout: 12000 })));
    await api.dispose();
    await browser.close();
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
