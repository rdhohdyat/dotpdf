import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { preview } from "vite";

let server, browser, base;
before(async () => {
  browser = await chromium.launch({ channel: "chrome" });
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  base = "http://127.0.0.1:" + server.httpServer.address().port;
});
after(async () => {
  await browser?.close();
  server?.httpServer.close();
});

// The page width identifies each page in the exported file.
async function fixture(name, count, start) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < count; i++)
    doc
      .addPage([300 + start + i, 420])
      .drawText(String(start + i), { x: 90, y: 180, size: 90 });
  return {
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  };
}
const report = await fixture("laporan.pdf", 4, 1),
  appendix = await fixture("lampiran.pdf", 2, 11);

async function open(t, route, width = 1280) {
  const page = await browser.newPage({
    viewport: { width, height: 880 },
    hasTouch: width < 600,
    isMobile: width < 600,
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(base + "/" + route);
  await page.waitForSelector(".drop");
  return page;
}
async function add(page, files) {
  await page.locator(".editor > input[type=file]").setInputFiles(files);
  await page.locator(".processing").waitFor({ state: "hidden" });
}
async function run(page) {
  await page.locator("aside .primary").click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("a[download]").click(),
  ]);
  return readFile(await file.path());
}
const ids = async (bytes) =>
  (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth() - 300);
const card = (p, n) => p.locator(".page-card").nth(n - 1);
const range = (p) => p.getByPlaceholder("1-3,5");
async function center(locator) {
  const box = await locator.boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
}
async function drag(p, from, to, drop = true) {
  await card(p, from).scrollIntoViewIfNeeded();
  const start = await center(card(p, from).locator(".page-preview"));
  const end = await center(card(p, to));
  await p.mouse.move(...start);
  await p.mouse.down();
  await p.mouse.move(start[0] + 12, start[1] + 4);
  await p.mouse.move(...end, { steps: 6 });
  if (drop) await p.mouse.up();
}
const fits = (p) =>
  p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("Drag pages from different files and merge them in that order", async (t) => {
  const p = await open(t, "gabung-pdf");
  await add(p, [report, appendix]);
  await p.getByText("Per halaman").click();
  assert.equal(await p.locator(".page-card").count(), 6);
  await p.waitForFunction(
    () => document.querySelectorAll(".sort-grid img").length === 6,
  );
  await drag(p, 5, 1);
  await drag(p, 2, 4);
  assert.deepEqual(await p.locator(".page-origin").allTextContents(), [
    "Hal. 1 · lampiran.pdf",
    "Hal. 2 · laporan.pdf",
    "Hal. 3 · laporan.pdf",
    "Hal. 1 · laporan.pdf",
    "Hal. 4 · laporan.pdf",
    "Hal. 2 · lampiran.pdf",
  ]);
  assert.deepEqual(await ids(await run(p)), [11, 2, 3, 1, 4, 12]);
  await p.getByText("Edit lagi").click();
  // New files go to the end and removed files leave the order.
  await add(p, [await fixture("baru.pdf", 1, 21)]);
  await p.getByText("Per file").click();
  await p.getByLabel("Hapus").nth(0).click();
  assert.deepEqual(await ids(await run(p)), [11, 12, 21]);
});

test("Moving a file or resetting restores the page order", async (t) => {
  const p = await open(t, "gabung-pdf");
  await add(p, [report, appendix]);
  await p.getByText("Per halaman").click();
  assert.equal(await p.getByText("Urutan awal").count(), 0);
  await drag(p, 1, 6);
  await p.getByText("Urutan awal").click();
  assert.equal(await p.getByText("Urutan awal").count(), 0);
  await drag(p, 1, 6);
  await p.getByText("Per file").click();
  await p.getByText(/diurutkan manual/).waitFor();
  await p.getByLabel("Majukan").last().click();
  assert.equal(await p.getByText(/diurutkan manual/).count(), 0);
  assert.deepEqual(await ids(await run(p)), [11, 12, 1, 2, 3, 4]);
});

test("Split follows dragged pages and keeps them selected", async (t) => {
  const p = await open(t, "pisah-pdf");
  await add(p, [report]);
  await range(p).fill("2,4");
  await drag(p, 4, 1);
  // Page 4 is now first and page 2 is third.
  assert.equal(await range(p).inputValue(), "1,3");
  assert.deepEqual(await ids(await run(p)), [4, 2]);
  await p.getByText("Edit lagi").click();
  // A click after sorting follows the order on screen.
  await p.getByRole("button", { name: "Halaman 2", exact: true }).click();
  assert.equal(await range(p).inputValue(), "1-3");
  await add(p, [appendix]);
  assert.equal(await range(p).inputValue(), "1-3,5-6");
  assert.deepEqual(await ids(await run(p)), [4, 1, 2, 11, 12]);
  await p.getByText("Edit lagi").click();
  await p.getByLabel("Mode").selectOption("group");
  await range(p).fill("1-2,3");
  await drag(p, 5, 2);
  assert.equal(await range(p).inputValue(), "1-2,3");
  const zip = await JSZip.loadAsync(await run(p));
  const files = await Promise.all(
    Object.values(zip.files).map(async (f) => ids(await f.async("uint8array"))),
  );
  assert.deepEqual(files, [[4, 11], [1]]);
  await p.getByText("Edit lagi").click();
  await p.getByLabel("Mode").selectOption("each");
  await drag(p, 1, 2);
  const each = await JSZip.loadAsync(await run(p));
  assert.deepEqual(
    await ids(await Object.values(each.files)[0].async("uint8array")),
    [11],
  );
});

test("Escape cancels a drag and dropping does not toggle the page", async (t) => {
  const p = await open(t, "pisah-pdf");
  await add(p, [report]);
  await drag(p, 1, 3, false);
  assert.equal(await p.locator(".drop-after").count(), 1);
  await p.keyboard.press("Escape");
  await p.mouse.up();
  assert.equal(await p.locator(".dragging").count(), 0);
  assert.equal(await range(p).inputValue(), "1-4");
  await drag(p, 1, 3);
  assert.equal(await p.locator(".page-card.checked").count(), 4);
  await p.getByRole("button", { name: "Halaman 1", exact: true }).click();
  assert.equal(await range(p).inputValue(), "2-4");
  assert.deepEqual(await ids(await run(p)), [3, 1, 4]);
});

test("Keyboard buttons move pages and keep focus", async (t) => {
  const p = await open(t, "pisah-pdf");
  await add(p, [report]);
  await p.getByLabel("Majukan halaman 3").focus();
  await p.keyboard.press("Enter");
  await p.waitForFunction(
    () =>
      document.activeElement?.getAttribute("aria-label") ===
      "Majukan halaman 2",
  );
  assert.equal(
    await p.locator(".page-sorter [role=status]").innerText(),
    "Halaman dipindahkan ke posisi 2.",
  );
  await p.keyboard.press("Enter");
  await p.waitForFunction(
    () =>
      document.activeElement?.getAttribute("aria-label") ===
      "Mundurkan halaman 1",
  );
  assert.deepEqual(await ids(await run(p)), [3, 1, 2, 4]);
});

for (const route of ["gabung-pdf", "pisah-pdf"])
  test("Touch handle sorts pages on mobile in " + route, async (t) => {
    const p = await open(t, route, 360);
    await add(p, route === "gabung-pdf" ? [report, appendix] : [report]);
    if (route === "gabung-pdf") await p.getByText("Per halaman").tap();
    assert.ok(await fits(p));
    await card(p, 2).scrollIntoViewIfNeeded();
    const touch = await p.context().newCDPSession(p);
    const swipe = async (start, end) => {
      const send = (type, point) =>
        touch.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: point ? [{ x: point[0], y: point[1] }] : [],
        });
      await send("touchStart", start);
      for (let i = 1; i <= 5; i++)
        await send(
          "touchMove",
          start.map((v, k) => v + ((end[k] - v) * i) / 5),
        );
      await send("touchEnd");
    };
    await swipe(
      await center(card(p, 2).locator(".page-grip")),
      await center(card(p, 1)),
    );
    await p.getByText("Urutan awal").waitFor();
    assert.ok(await fits(p));
    const rest = route === "gabung-pdf" ? [3, 4, 11, 12] : [3, 4];
    assert.deepEqual(await ids(await run(p)), [2, 1, ...rest]);
  });

test("Scroll while dragging in a long document", async (t) => {
  const p = await open(t, "pisah-pdf");
  await add(p, [await fixture("buku.pdf", 60, 1)]);
  // Only pages near the screen are rendered.
  await p.waitForFunction(
    () => document.querySelectorAll(".sort-grid img").length > 6,
  );
  assert.ok((await p.locator(".sort-grid img").count()) < 60);
  const start = await center(card(p, 1).locator(".page-preview"));
  await p.mouse.move(...start);
  await p.mouse.down();
  await p.mouse.move(start[0], 860, { steps: 5 });
  await p.waitForFunction(
    () =>
      document.querySelector(".sort-grid").getBoundingClientRect().bottom <
      innerHeight,
  );
  // Scrolling stops at the last page instead of extending the document.
  const position = () =>
    p.evaluate(() => [scrollY, document.documentElement.scrollHeight]);
  await p.waitForTimeout(600);
  const end = await position();
  await p.waitForTimeout(400);
  assert.deepEqual(await position(), end);
  await p.mouse.move(...(await center(card(p, 60))), { steps: 4 });
  await p.mouse.up();
  const order = await ids(await run(p));
  assert.equal(order[59], 1);
  assert.equal(order[0], 2);
});
