/**
 * Capture Dead Drop Donut UI screenshots at 360, 390, and desktop.
 * Requires API :3001 and Vite :5173 already running.
 */
import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT =
  process.env.DDD_SHOTS_DIR ||
  "/cursor/stores/bc-5bcbfc10-9875-4a58-ac57-3f99d448a8e5/media/dead-drop-donut-polizia";
fs.mkdirSync(OUT, { recursive: true });

const stamp = Date.now().toString(36);
const email = `ddd-shot-${stamp}@example.com`;
const password = "ShotTest123!";
const nick = `Donut${stamp.slice(-5)}`;

async function api(pathname, { method = "GET", body, cookie } = {}) {
  const res = await fetch(`http://127.0.0.1:3001${pathname}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, setCookie };
}

function cookieHeader(setCookie) {
  return setCookie.map((c) => c.split(";")[0]).join("; ");
}

async function tapOpenApp(page, appId) {
  const icon = page.locator(`[data-app="${appId}"]`).first();
  await icon.waitFor({ state: "visible", timeout: 20000 });
  const box = await icon.boundingBox();
  if (!box) throw new Error(`no box for ${appId}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      if (!el) throw new Error("elementFromPoint miss");
      const target = el.closest("[data-home-key], button, [data-app]") || el;
      const opts = { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", clientX: x, clientY: y };
      target.dispatchEvent(new PointerEvent("pointerdown", opts));
      target.dispatchEvent(new PointerEvent("pointerup", opts));
    },
    { x, y },
  );
}

const reg = await api("/api/auth/register", {
  method: "POST",
  body: { email, password, acceptLegal: true },
});
if (reg.status >= 400) {
  console.error("register failed", reg);
  process.exit(1);
}
const mailDirectory =
  process.env.AUTH_EMAIL_LOCAL_DIRECTORY ||
  path.join(os.tmpdir(), "h4ck-account-email");
const confirmationMail = fs
  .readdirSync(mailDirectory)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => JSON.parse(fs.readFileSync(path.join(mailDirectory, name), "utf8")))
  .filter(
    (message) =>
      message.to === email && message.purpose === "email_confirmation",
  )
  .pop();
if (!confirmationMail) throw new Error("Local confirmation email not found");
const confirmationToken = confirmationMail.text.match(
  /#confirm-email=([^\s]+)/,
)?.[1];
const confirmed = await api("/api/auth/email/confirm", {
  method: "POST",
  body: { token: decodeURIComponent(confirmationToken) },
});
if (confirmed.status >= 400) throw new Error("Email confirmation failed");
const signedIn = await api("/api/auth/login", {
  method: "POST",
  body: { email, password },
});
if (signedIn.status >= 400) throw new Error("Login failed");
let cookie = cookieHeader(signedIn.setCookie);
const accountId = signedIn.json.user.id;
console.log("registered", accountId);

const profile = await api("/api/userfaces/me", {
  method: "PUT",
  body: { nick, bio: "shot" },
  cookie,
});
if (profile.status >= 400) {
  const alt = await api("/api/userfaces/profile", {
    method: "PUT",
    body: { nick, bio: "shot" },
    cookie,
  });
  console.log("profile alt", alt.status, alt.json);
} else {
  console.log("profile", profile.status);
}

execSync(
  `psql "postgres://h4ck:h4ck@127.0.0.1:5432/h4ck" -v ON_ERROR_STOP=1 -c "UPDATE player_state SET money = 5000000 WHERE account_id = '${accountId}';"`,
  { stdio: "inherit" },
);

const install = await api("/api/store/install", {
  method: "POST",
  body: { appId: "deaddropdonut" },
  cookie,
});
console.log("install", install.status, install.json);

const browser = await chromium.launch({ headless: true });
const viewports = [
  { name: "360", width: 360, height: 740 },
  { name: "390", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
];

for (const vp of viewports) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto("http://localhost:5173/", { waitUntil: "networkidle" });

  // UI login (cookie injection is flaky across localhost / 127.0.0.1).
  await page.locator('input[type="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).first().click();
  await page.getByRole("button", { name: /Open Dead Drop Donut/i }).waitFor({
    timeout: 20000,
  });

  await tapOpenApp(page, "deaddropdonut");

  await page.waitForSelector('section[aria-label="Dead Drop Donut"]', {
    timeout: 20000,
  });
  const programsTab = page.getByRole("button", { name: /2\.\s*Programs/i });
  if (await programsTab.count()) await programsTab.click();
  await page.getByText("Log Wipe", { exact: false }).first().waitFor({
    timeout: 15000,
  });
  // Assert the other new names are also in the DOM (may be below the fold).
  const bodyText = await page.locator('section[aria-label="Dead Drop Donut"]').innerText();
  for (const name of ["Log Wipe", "Zombie Proxies", "Lay Low", "Burner Identity"]) {
    if (!bodyText.includes(name)) {
      // Scroll programs panel to load all forms into text if needed.
      await page.evaluate(() => {
        const main = document.querySelector('section[aria-label="Dead Drop Donut"]');
        main?.scrollTo?.(0, main.scrollHeight);
      });
    }
  }
  const bodyText2 = await page.locator('section[aria-label="Dead Drop Donut"]').innerText();
  for (const name of ["Log Wipe", "Zombie Proxies", "Lay Low", "Burner Identity"]) {
    if (!bodyText2.includes(name)) {
      throw new Error(`missing upgrade name in UI: ${name}`);
    }
  }
  // Scroll back so the first program (Log Wipe) is in the shot.
  await page.evaluate(() => {
    const main = document.querySelector('section[aria-label="Dead Drop Donut"] .main, section[aria-label="Dead Drop Donut"]');
    main?.scrollTo?.(0, 0);
  });
  await page.waitForTimeout(300);
  const file = path.join(OUT, `ui-${vp.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file, fs.statSync(file).size);
  await context.close();
}

await browser.close();
console.log(
  "files",
  fs.readdirSync(OUT).map((f) => `${f}:${fs.statSync(path.join(OUT, f)).size}`),
);
