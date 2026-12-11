/**
 * WorkWorkWork layout check (Playwright / Chromium).
 *
 * Fails if any element in the app shell has horizontal overflow/scroll
 * or paints outside the viewport. Tables must shrink to fit (no swipe).
 *
 * Usage (from repo root):
 *   npm run test:www-overflow
 *   node tests/e2e/workworkwork-overflow.mjs --shots /tmp/shots
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const args = process.argv.slice(2);
function flag(name, fallback = null) {
  const i = args.indexOf(name);
  if (i === -1) return fallback;
  return args[i + 1] ?? fallback;
}

const cssPath = path.resolve(
  ROOT,
  flag("--css", "apps/web/src/apps/WorkWorkWork.module.css"),
);
const chartCssPath = path.resolve(
  ROOT,
  "apps/web/src/components/CashflowChart.module.css",
);
const shotsDir = flag("--shots", null);
const VIEWPORTS = [
  { name: "320", width: 320, height: 640 },
  { name: "360", width: 360, height: 640 },
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
];

function pageHtml(css, chartCss, mode) {
  const longNick = "SuperLongPlayerNickWithoutSpacesXXXX";
  const longCompany =
    "NeonPacketLogisticsInternationalHoldingsAndSubsidiariesLLC";
  const employeeDesk = mode === "desk";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root { --app-font-work: Tahoma, Verdana, "Segoe UI", sans-serif; --os-safe-bottom: 0px; }
  html, body { margin: 0; height: 100%; background: #111; overflow: hidden; }
  #frame { position: relative; width: 100%; height: 100%; overflow: hidden; }
${css}
/* Chart module classes used inside employee desk fixture */
.plot {
  background: #fbfcfe;
  border: 1px solid #c5d2e0;
  border-radius: 10px;
  padding: 10px 8px 6px;
  overflow: hidden;
  max-width: 100%;
  min-width: 0;
}
.svg {
  display: block;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  height: 148px;
}
</style>
</head>
<body>
<div id="frame">
  <div class="shell" data-app="workworkwork" data-testid="www-shell" role="dialog" aria-modal="true">
    <header class="topbar">
      <button type="button" class="homeLink" aria-label="Home">← Home</button>
      <span class="portalId">Portal ID: WWW-2004-PUB</span>
    </header>
    <div class="banner">
      <strong>NATIONAL EMPLOYMENT PORTAL</strong>
      <span> - Public Employment Service (beta since 2004)</span>
    </div>
    <div class="marquee">
      Welcome citizen. Please disable popup blockers. Best viewed in Internet
      Explorer 6. This site is funded by the Ministry of Labour Continuity.
    </div>
    <main class="main">
      <h1 class="h1">${
        employeeDesk
          ? "WorkWorkWork - Employee desk"
          : "WorkWorkWork - Job listings"
      }</h1>
      <p class="blurb">
        Take a job and get paid every day. Joining a player company
        replaces the public job.
      </p>
      ${
        employeeDesk
          ? `
      <section class="employeeDesk" aria-label="Employee desk">
        <h2 class="h2">Your employer: ${longCompany}</h2>
        <p class="boardBlurb">Read-only company view for employees. Boss tools stay in Entrepeniour.</p>
        <dl class="stats">
          <div><dt>Daily income</dt><dd>12,345,678</dd></div>
          <div><dt>Daily net</dt><dd>-9,876,543</dd></div>
          <div><dt>Workforce</dt><dd>12/12</dd></div>
          <div><dt>Overall productivity</dt><dd>98,765</dd></div>
        </dl>
        <h3 class="h3">Nations of operation</h3>
        <ul class="seatList">
          <li>United Kingdom of Great Britain and Northern Ireland (HQ) · nation modifier ×1.23 · seat income 1,234,567/day</li>
          <li>Federative Republic of Brazil · nation modifier ×0.87 · seat income 222,333/day</li>
        </ul>
        <h3 class="h3">Employees &amp; productivity</h3>
        <table class="table">
          <thead>
            <tr><th>Nick</th><th>Productivity</th><th>Pay / day</th><th>Absence</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><span role="link"><strong class="name">${longNick}</strong></span> (founder)</td>
              <td>9999</td>
              <td>1,000,000</td>
              <td>0</td>
            </tr>
            <tr>
              <td><span role="link"><strong class="name">KaiZero</strong></span></td>
              <td>120</td>
              <td>80</td>
              <td>3</td>
            </tr>
          </tbody>
        </table>
        <div class="charts">
          <div class="chartBlock">
            <h3 class="h3">Company cash (period)</h3>
            <div class="plot">
              <svg class="svg" viewBox="0 0 320 148" aria-hidden="true">
                <polyline fill="none" stroke="#1f6b4f" stroke-width="2" points="0,80 40,60 80,70 120,40 160,50 200,30 240,45 280,20 320,35" />
              </svg>
            </div>
          </div>
          <div class="chartBlock">
            <h3 class="h3">Daily income (period)</h3>
            <div class="plot">
              <svg class="svg" viewBox="0 0 320 148" aria-hidden="true">
                <polyline fill="none" stroke="#1f6b4f" stroke-width="2" points="0,90 40,85 80,70 120,75 160,60 200,55 240,40 280,50 320,35" />
              </svg>
            </div>
          </div>
        </div>
        <button type="button" class="resign">Leave company</button>
      </section>`
          : `
      <p class="unemployed">Public status: <b>Not employed</b>. Select a vacancy below.</p>
      <table class="table">
        <caption>Available public vacancies</caption>
        <thead>
          <tr><th>Position</th><th>Pay / day</th><th>Perk</th><th>Action</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>Call center night shift with an extremely long title that must wrap</td>
            <td>80</td>
            <td></td>
            <td><button type="button" class="apply">Apply</button></td>
          </tr>
          <tr class="activeRow">
            <td>Warehouse scanner</td>
            <td>160</td>
            <td></td>
            <td><button type="button" class="apply" disabled>Employed</button></td>
          </tr>
          <tr>
            <td>Transit desk assistant</td>
            <td>200</td>
            <td></td>
            <td><button type="button" class="apply">Apply</button></td>
          </tr>
        </tbody>
      </table>`
      }
      <section class="playerBoard" aria-label="Player companies">
        <h2 class="h2">Player companies</h2>
        <p class="boardBlurb">
          Search by name, then browse best and newest firms. Apply when a
          company has open headcount.
        </p>
        <label class="searchLabel" for="www-company-search">Search companies</label>
        <input id="www-company-search" class="search" type="search" placeholder="Type a company name…" />
        <ul class="applyPending">
          <li>Pending application at <b>${longCompany}</b></li>
        </ul>
        <div class="rankBlock">
          <h3 class="h3">Best companies</h3>
          <ul class="companyList">
            <li class="companyRow">
              <div>
                <p class="companyName">${longCompany}</p>
                <p class="companyMeta">
                  Logistics · HQ United Kingdom of Great Britain and Northern Ireland · Boss
                  <span role="link"><strong>${longNick}</strong></span>
                  · Productivity 1,240,000 · Income 8,500,000/day · Open seats 2/8
                </p>
                <p class="companyMeta">
                  Daily pay is set by the company boss after they accept your application.
                </p>
              </div>
              <button type="button" class="apply">Apply</button>
            </li>
          </ul>
        </div>
      </section>
      <p class="footer">
        Last updated: never · Counter visitors: 00048291 ·
        <a class="link" href="#top">Accessibility statement (broken)</a>
      </p>
    </main>
  </div>
</div>
</body>
</html>`;
}

async function measure(page) {
  return page.evaluate(() => {
    const shell = document.querySelector('[data-testid="www-shell"]');
    if (!shell) return { ok: false, reason: "missing shell" };
    const vw = window.innerWidth;
    const offenders = [];

    const walk = (el) => {
      if (!(el instanceof HTMLElement)) return;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return;

      const ox = style.overflowX;
      const hasHScrollStyle =
        ox === "auto" || ox === "scroll" || ox === "overlay";
      const delta = el.scrollWidth - el.clientWidth;
      if (hasHScrollStyle && delta > 1) {
        offenders.push({
          kind: "hscroll",
          tag: el.tagName.toLowerCase(),
          className: el.className?.toString?.().slice(0, 80) ?? "",
          delta,
        });
      } else if (delta > 1) {
        offenders.push({
          kind: "overflow",
          tag: el.tagName.toLowerCase(),
          className: el.className?.toString?.().slice(0, 80) ?? "",
          delta,
        });
      }

      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        if (rect.left < -1 || rect.right > vw + 1) {
          offenders.push({
            kind: "outside",
            tag: el.tagName.toLowerCase(),
            className: el.className?.toString?.().slice(0, 80) ?? "",
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            vw,
          });
        }
      }

      for (const child of el.children) walk(child);
    };

    walk(shell);

    const shellDelta = shell.scrollWidth - shell.clientWidth;
    if (shellDelta > 1) {
      offenders.unshift({
        kind: "shell",
        tag: "div",
        className: "shell",
        delta: shellDelta,
      });
    }

    // Deduplicate similar offenders
    const key = (o) => `${o.kind}|${o.tag}|${o.className}|${o.delta ?? ""}`;
    const seen = new Set();
    const unique = [];
    for (const o of offenders) {
      const k = key(o);
      if (seen.has(k)) continue;
      seen.add(k);
      unique.push(o);
    }

    return {
      ok: unique.length === 0,
      shellClientWidth: shell.clientWidth,
      shellScrollWidth: shell.scrollWidth,
      offenders: unique.slice(0, 20),
    };
  });
}

async function main() {
  const css = fs.readFileSync(cssPath, "utf8");
  const chartCss = fs.existsSync(chartCssPath)
    ? fs.readFileSync(chartCssPath, "utf8")
    : "";
  if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const results = [];

  try {
    for (const mode of ["listings", "desk"]) {
      const html = pageHtml(css, chartCss, mode);
      const file = path.join(
        "/tmp",
        `www-fit-${mode}-${path.basename(cssPath)}.html`,
      );
      fs.writeFileSync(file, html);

      for (const vp of VIEWPORTS) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: 1,
        });
        const page = await context.newPage();
        await page.goto("file://" + file, { waitUntil: "load" });
        const m = await measure(page);
        const label = `${mode}@${vp.name}`;
        results.push({ label, ...m });
        if (!m.ok) failures.push({ label, ...m });
        if (shotsDir) {
          const out = path.join(shotsDir, `${mode}-${vp.name}.png`);
          await page.screenshot({ path: out, fullPage: false });
        }
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  for (const r of results) {
    const status = r.ok ? "OK" : "FAIL";
    console.log(
      `${status} ${r.label}: shell ${r.shellScrollWidth}/${r.shellClientWidth}`,
    );
    if (!r.ok) {
      for (const o of r.offenders ?? []) {
        console.log(`  ${o.kind} <${o.tag} class="${o.className}">`, o);
      }
    }
  }

  if (failures.length) {
    console.error(`\n${failures.length} viewport/mode layout failure(s).`);
    process.exit(1);
  }
  console.log("\nAll viewports: no horizontal scroll or out-of-window elements.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
