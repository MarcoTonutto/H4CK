/**
 * Interaction test for Amarket pack opening (cut, flip, skip, summary).
 * Run: npx playwright install chromium && node tests/e2e/amarket-pack-opening.mjs
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const PORT = 5179;
const BASE = `http://127.0.0.1:${PORT}/pack-opening-harness.html`;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function stopVite(child) {
  if (!child || child.killed) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {
      /* ignore */
    }
  }
}

async function startVite() {
  const child = spawn(
    "npx",
    ["vite", "--host", "127.0.0.1", "--port", String(PORT)],
    {
      cwd: new URL("../../apps/web", import.meta.url).pathname,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, BROWSER: "none" },
      detached: true,
    },
  );
  let ready = false;
  child.stdout.on("data", (buf) => {
    if (String(buf).includes("Local:")) ready = true;
  });
  child.stderr.on("data", (buf) => {
    if (String(buf).includes("Local:")) ready = true;
  });
  for (let i = 0; i < 60 && !ready; i++) await sleep(250);
  if (!ready) {
    stopVite(child);
    throw new Error("Vite did not start");
  }
  return child;
}

async function dragCut(page, fromRatio, toRatio) {
  const zone = page.getByTestId("amarket-pack-cut-zone");
  const box = await zone.boundingBox();
  assert(box, "cut zone missing");
  const y = box.y + box.height * 0.45;
  const x0 = box.x + box.width * fromRatio;
  const x1 = box.x + box.width * toRatio;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  const steps = 16;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(x0 + (x1 - x0) * t, y);
  }
  await page.mouse.up();
}

async function touchDragCut(page, fromRatio, toRatio) {
  const zone = page.getByTestId("amarket-pack-cut-zone");
  const box = await zone.boundingBox();
  assert(box, "cut zone missing");
  const y = box.y + box.height * 0.45;
  const x0 = box.x + box.width * fromRatio;
  const x1 = box.x + box.width * toRatio;
  await page.touchscreen.tap(x0, y);
  // Playwright touchscreen has no drag API on all versions; use pointer events via evaluate
  await page.evaluate(
    ({ x0, x1, y }) => {
      const el = document.querySelector(
        '[data-testid="amarket-pack-cut-zone"]',
      );
      if (!el) throw new Error("no cut zone");
      const fire = (type, x, buttons) => {
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: "touch",
            clientX: x,
            clientY: y,
            buttons,
          }),
        );
      };
      fire("pointerdown", x0, 1);
      const steps = 14;
      for (let i = 1; i <= steps; i++) {
        fire("pointermove", x0 + ((x1 - x0) * i) / steps, 1);
      }
      fire("pointerup", x1, 0);
    },
    { x0, x1, y },
  );
}

async function runDesktop(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await assertPhase(page, "sealed");

  // Fallback button opens
  await page.getByTestId("amarket-pack-open-fallback").click();
  await page.waitForTimeout(500);
  await assertPhase(page, "reveal");
  await page.close();

  const page2 = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  await page2.emulateMedia({ reducedMotion: "no-preference" });
  await page2.goto(BASE, { waitUntil: "networkidle" });
  await dragCut(page2, 0.05, 0.95);
  await page2.waitForTimeout(550);
  await assertPhase(page2, "reveal");

  // Flip three cards via hit / next button
  await page2.getByTestId("amarket-pack-reveal-hit").click();
  await page2.waitForTimeout(100);
  assert(
    (await page2.getByTestId("amarket-pack-reveal-stage").getAttribute(
      "data-flipped",
    )) === "1",
    "first card should flip",
  );
  assert(
    (await page2.getByTestId("amarket-pack-card-name").innerText()) ===
      "Grease Gus",
    "server/harness card name shown",
  );
  await page2.getByTestId("amarket-pack-flip-button").click();
  await page2.waitForTimeout(80);
  await page2.getByTestId("amarket-pack-reveal-hit").click();
  await page2.getByTestId("amarket-pack-flip-button").click();
  await page2.getByTestId("amarket-pack-reveal-hit").click();
  await page2.getByTestId("amarket-pack-flip-button").click();
  await assertPhase(page2, "summary");
  const ids = await page2
    .locator("[data-testid^=amarket-pack-summary-card-]")
    .evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("data-card-id")),
    );
  assert(
    JSON.stringify(ids) ===
      JSON.stringify([
        "messy-kitchen-kids-01",
        "laundry-lemons-02",
        "royal-gravy-court-01",
      ]),
    `summary cards mismatch: ${ids}`,
  );
  await page2.close();
}

async function runSkip(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.getByTestId("amarket-pack-skip").click();
  await assertPhase(page, "summary");
  await page.close();
}

async function runMobile(browser, width) {
  const page = await browser.newPage({
    viewport: { width, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(BASE, { waitUntil: "networkidle" });
  const scrollY0 = await page.evaluate(() => window.scrollY);
  await touchDragCut(page, 0.08, 0.92);
  await page.waitForTimeout(550);
  const scrollY1 = await page.evaluate(() => window.scrollY);
  assert(scrollY1 === scrollY0, "page must not scroll during cut gesture");
  await assertPhase(page, "reveal");
  await page.getByTestId("amarket-pack-reveal-hit").click();
  await page.getByTestId("amarket-pack-flip-button").click();
  await page.close();
}

async function assertPhase(page, phase) {
  await page.waitForFunction(
    (p) =>
      document
        .querySelector('[data-testid="amarket-pack-opening"]')
        ?.getAttribute("data-phase") === p,
    phase,
    { timeout: 5000 },
  );
}

async function main() {
  const vite = await startVite();
  const browser = await chromium.launch({ headless: true });
  try {
    await runDesktop(browser);
    await runSkip(browser);
    await runMobile(browser, 360);
    await runMobile(browser, 390);
    console.log(
      "E2E OK: amarket pack opening (desktop cut/fallback/flip/summary, skip, mobile 360/390 touch cut)",
    );
  } finally {
    await browser.close();
    stopVite(vite);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
