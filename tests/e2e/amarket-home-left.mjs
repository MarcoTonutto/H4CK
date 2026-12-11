/**
 * Amarket top-bar Home/Close must stay on the left at mobile widths.
 *
 * Usage (from repo root):
 *   node tests/e2e/amarket-home-left.mjs --shots /tmp/amarket-home-left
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

const cssPath = path.resolve(ROOT, "apps/web/src/apps/Amarket.module.css");
const cardCssPath = path.resolve(
  ROOT,
  "apps/web/src/apps/AmarketCard3D.module.css",
);
const shotsDir = flag("--shots", null);
const VIEWPORTS = [
  { name: "360", width: 360, height: 640 },
  { name: "390", width: 390, height: 844 },
];

function stripModules(css) {
  // CSS modules are class names as-written in source (.close {…}).
  return css;
}

function pageHtml(amCss, cardCss, mode) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  html, body { margin: 0; height: 100%; background: #111; overflow: hidden; }
  #frame { position: relative; width: 100%; height: 100%; overflow: hidden; }
${amCss}
${mode === "card" ? cardCss : ""}
</style>
</head>
<body>
<div id="frame">
${
  mode === "main"
    ? `<div class="shell" data-app="amarket" data-testid="amarket-shell">
  <header class="topBar" data-testid="amarket-topbar">
    <button type="button" class="close" data-testid="amarket-home" aria-label="Home" title="Home">Close</button>
    <h1 class="logo">A<span class="logoMark">market</span></h1>
    <div class="balance">
      <span class="balanceLabel">Balance</span>
      <span class="balanceValue">1,234,567</span>
    </div>
  </header>
  <nav class="nav" aria-label="Amarket sections">
    <button type="button" class="navBtn navBtnActive">Store</button>
    <button type="button" class="navBtn">Collection</button>
    <button type="button" class="navBtn">Sell</button>
    <button type="button" class="navBtn">Requests</button>
  </nav>
  <div class="body">
    <div class="banner"><strong>Daily login card claimed</strong> · Game day 2026-12-11</div>
    <h2 class="sectionTitle">Featured Store</h2>
    <div class="grid">
      <article class="card"><div class="thumb"></div><h3 class="cardTitle">Sample Card</h3><p class="cardMeta">common</p></article>
      <article class="card"><div class="thumb"></div><h3 class="cardTitle">Another Card</h3><p class="cardMeta">rare</p></article>
    </div>
  </div>
</div>`
    : `<div class="overlay" data-testid="amarket-card-overlay" role="dialog" aria-modal="true">
  <div class="top" data-testid="amarket-card-top">
    <button type="button" class="close" data-testid="amarket-card-close">Close</button>
    <h2 class="title">Fullscreen Card Name</h2>
  </div>
  <div class="stage"><div class="card" style="background:#333"></div></div>
  <p class="hint">Drag to tilt. Close when done.</p>
</div>`
}
</div>
</body>
</html>`;
}

async function assertHomeLeft(page, buttonTestId, barTestId) {
  const geo = await page.evaluate(
    ({ buttonTestId, barTestId }) => {
      const btn = document.querySelector(`[data-testid="${buttonTestId}"]`);
      const bar = document.querySelector(`[data-testid="${barTestId}"]`);
      if (!btn || !bar) return { ok: false, reason: "missing nodes" };
      const b = btn.getBoundingClientRect();
      const r = bar.getBoundingClientRect();
      const siblings = [...bar.children];
      const first = siblings[0];
      return {
        ok: true,
        btnLeft: b.left,
        barLeft: r.left,
        barWidth: r.width,
        firstIsButton: first === btn,
        btnCenterX: b.left + b.width / 2,
      };
    },
    { buttonTestId, barTestId },
  );
  if (!geo.ok) throw new Error(geo.reason);
  if (!geo.firstIsButton) {
    throw new Error(`${buttonTestId} is not the first child of ${barTestId}`);
  }
  // Must sit in the left half of the bar (and near the left edge).
  if (geo.btnCenterX > geo.barLeft + geo.barWidth * 0.35) {
    throw new Error(
      `${buttonTestId} centerX=${geo.btnCenterX} not on the left of bar (left=${geo.barLeft}, width=${geo.barWidth})`,
    );
  }
  if (geo.btnLeft > geo.barLeft + 24) {
    throw new Error(
      `${buttonTestId} left=${geo.btnLeft} too far from bar left=${geo.barLeft}`,
    );
  }
}

async function main() {
  const amCss = stripModules(fs.readFileSync(cssPath, "utf8"));
  const cardCss = stripModules(fs.readFileSync(cardCssPath, "utf8"));
  if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

  const browser = await chromium.launch();
  const failures = [];

  for (const vp of VIEWPORTS) {
    for (const mode of ["main", "card"]) {
      const page = await browser.newPage({
        viewport: { width: vp.width, height: vp.height },
      });
      await page.setContent(pageHtml(amCss, cardCss, mode), {
        waitUntil: "load",
      });
      try {
        if (mode === "main") {
          await assertHomeLeft(page, "amarket-home", "amarket-topbar");
        } else {
          await assertHomeLeft(page, "amarket-card-close", "amarket-card-top");
        }
        if (shotsDir) {
          await page.screenshot({
            path: path.join(shotsDir, `amarket-${mode}-${vp.name}.png`),
            fullPage: true,
          });
        }
        console.log(`OK ${mode} @${vp.name}`);
      } catch (err) {
        failures.push(`${mode}@${vp.name}: ${err.message}`);
        console.error(`FAIL ${mode} @${vp.name}: ${err.message}`);
        if (shotsDir) {
          await page.screenshot({
            path: path.join(shotsDir, `FAIL-amarket-${mode}-${vp.name}.png`),
            fullPage: true,
          });
        }
      } finally {
        await page.close();
      }
    }
  }

  await browser.close();
  if (failures.length) {
    console.error(`\n${failures.length} failure(s).`);
    process.exit(1);
  }
  console.log("\nAll viewports: Amarket home/close stays on the left.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
