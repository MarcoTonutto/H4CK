/**
 * Capture Dead Drop Donut UI screenshots at 360, 390, and desktop.
 * Requires API :3001 and Vite :5173 already running.
 */
import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT =
  process.env.DDD_SHOTS_DIR ||
  "/cursor/stores/bc-5bcbfc10-9875-4a58-ac57-3f99d448a8e5/media/dead-drop-donut";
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

const reg = await api("/api/auth/register", {
  method: "POST",
  body: { email, password },
});
if (reg.status >= 400) {
  console.error("register failed", reg);
  process.exit(1);
}
let cookie = cookieHeader(reg.setCookie);
const accountId = reg.json.user.id;
console.log("registered", accountId);

const profile = await api("/api/userfaces/me", {
  method: "PUT",
  body: { nick, bio: "shot" },
  cookie,
});
if (profile.status >= 400) {
  // try upsert path used by client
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
  const cookies = cookie
    .split("; ")
    .filter(Boolean)
    .map((pair) => {
      const [name, ...rest] = pair.split("=");
      return {
        name,
        value: rest.join("="),
        domain: "localhost",
        path: "/",
      };
    });
  await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto("http://localhost:5173/", { waitUntil: "networkidle" });

  // Dismiss auth if session cookie not picked (same-site localhost)
  if (await page.getByRole("button", { name: /sign in|log in|create/i }).count()) {
    // fallback login through UI
    const emailBox = page.locator('input[type="email"], input[name="email"]').first();
    if (await emailBox.count()) {
      await emailBox.fill(email);
      await page.locator('input[type="password"]').first().fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).first().click();
      await page.waitForTimeout(1000);
    }
  }

  const byLabel = page.getByRole("button", { name: /Dead Drop Donut/i }).first();
  if (await byLabel.count()) {
    await byLabel.click();
  } else {
    // Home grid icons may use img alt / aria-label
    const icon = page.locator('[aria-label*="Dead Drop"], [title*="Dead Drop"]').first();
    if (await icon.count()) await icon.click();
    else {
      // Last resort: open via evaluate by finding home tile text
      await page.evaluate(() => {
        const nodes = [...document.querySelectorAll("button, [role=button]")];
        const hit = nodes.find((n) => /Dead Drop/i.test(n.textContent || n.getAttribute("aria-label") || ""));
        hit?.click();
      });
    }
  }

  await page.waitForSelector('section[aria-label="Dead Drop Donut"]', {
    timeout: 20000,
  });
  await page.waitForTimeout(500);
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
