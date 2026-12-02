import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root = process.cwd();
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2"
};

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
  const target = path.resolve(root, "." + pathname);
  if (!target.startsWith(root + path.sep) && target !== root) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  const file = target === root ? path.join(root, "index.html") : target;
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

const listen = () => new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const close = () => new Promise(resolve => server.close(resolve));
let browser;

try {
  await listen();
  const address = server.address();
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true
  });
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", error => pageErrors.push(error.stack || error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });

  await page.goto(`http://127.0.0.1:${address.port}/creator-zx1.html`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  const cells = page.locator("#gr .c");
  const count = await cells.count();
  if (count !== 144) {
    const diagnostic = await page.evaluate(() => ({
      title: document.title,
      url: location.href,
      gridFound: !!document.querySelector("#gr"),
      gridHtml: document.querySelector("#gr")?.innerHTML.slice(0, 700) || null,
      scriptCount: document.scripts.length
    }));
    throw new Error(`Expected 144 step cells, found ${count}. Browser diagnostic: ${JSON.stringify({ diagnostic, pageErrors, consoleErrors })}`);
  }

  const patternButton = page.locator("#rows .pattern-edit-trigger").first();
  await patternButton.waitFor({ state: "visible" });
  await patternButton.click();
  await page.waitForFunction(() => {
    const lcd=document.querySelector("#scr"),mid=document.querySelector(".mid");
    return !!lcd&&lcd.classList.contains("pr")&&parseFloat(getComputedStyle(lcd).width)>mid.clientWidth-20;
  }, { timeout: 5000 });

  const gridViewport = page.locator(".grid-viewport");
  await gridViewport.waitFor({ state: "visible" });
  const gridBox = await gridViewport.boundingBox();
  const cellBox = await cells.nth(0).boundingBox();
  if (!gridBox || gridBox.width < 300 || gridBox.height < 90) {
    const layoutDiagnostic = await page.evaluate(() => {
      const rect = selector => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        return { x:r.x, y:r.y, width:r.width, height:r.height, cssWidth:css.width, maxWidth:css.maxWidth };
      };
      const unit = document.querySelector("#unit");
      return {
        viewport:{width:innerWidth,height:innerHeight,scale:unit?.dataset.viewportScale,unitWidth:unit?.style.width,unitTransform:unit?.style.transform},
        unit:rect("#unit"),mid:rect(".mid"),
        lcd:{...rect("#scr"),classes:document.querySelector("#scr")?.className,inlineWidth:document.querySelector("#scr")?.style.width,inlineMaxWidth:document.querySelector("#scr")?.style.maxWidth},
        midClasses:document.querySelector(".mid")?.className,stepViewport:rect(".grid-viewport")
      };
    });
    throw new Error(`Step Grid viewport must expand across the mobile LCD: ${JSON.stringify({gridBox,layoutDiagnostic})}`);
  }
  if (!cellBox || cellBox.width < 5 || cellBox.height < 5) {
    throw new Error(`Step cell has no visible hit area: ${JSON.stringify(cellBox)}`);
  }

  const mode = await page.locator(".mid").evaluate(el => ({
    step: el.classList.contains("step-sequencer-mode"),
    piano: el.classList.contains("piano-roll-mode")
  }));
  if (!mode.step || mode.piano) throw new Error(`PATTERN EDIT opened the wrong mode: ${JSON.stringify(mode)}`);

  await page.evaluate(() => {
    window.__zpPointerTrace=[];
    document.addEventListener("pointerdown",event=>{
      window.__zpPointerTrace.push({
        target:event.target?.className||event.target?.id||event.target?.tagName,
        closestCell:!!event.target?.closest?.(".c"),
        x:event.clientX,y:event.clientY
      });
    },true);
  });
  await cells.nth(0).click();
  const selected = await page.evaluate(() => ({
    step: window.__zpSelectedStepIndex,
    pad: window.__zpSelectedStepPadId,
    pointerTrace:window.__zpPointerTrace.slice(-4),
    handlerCount:window.__zx1GridPointerDownCount||0,
    pointerCaptureError:window.__zx1PointerCaptureError||null,
    firstCell:document.querySelector("#gr .c")?.outerHTML,
    gridClasses:document.querySelector("#gr")?.className
  }));
  selected.pageErrors=pageErrors;
  if (selected.step !== 0 || selected.pad !== 1) {
    throw new Error(`Tap did not select PAD 01 / STEP 01: ${JSON.stringify(selected)}`);
  }

  const second = await cells.nth(1).boundingBox();
  if (!second) throw new Error("Second step cell has no bounding box");
  await page.mouse.move(cellBox.x + cellBox.width / 2, cellBox.y + cellBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2, { steps: 5 });
  await page.mouse.up();
  const dragged = await page.evaluate(() => window.__zpSelectedStepIndex);
  if (dragged !== 1) throw new Error(`Drag did not reach STEP 02; selected step is ${dragged}`);

  if (pageErrors.length) throw new Error("Browser runtime errors: " + pageErrors.join(" | "));
  console.log("STEP GRID BROWSER SMOKE OK: 144 cells, visible LCD viewport, Step mode, tap and drag on iPhone-sized viewport.");
} finally {
  if (browser) await browser.close();
  await close();
}
