import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument } from "pdf-lib";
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

async function fixture(name, count, start) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < count; i++) {
    const page = doc.addPage([300 + start + i, 420]);
    page.drawText("Halaman " + (start + i), { x: 40, y: 200, size: 30 });
    // Uncompressed content gives the compression tool something to shrink.
    page.node.addContentStream(
      doc.context.register(
        doc.context.stream("q 0 0 10 10 re S Q\n".repeat(200)),
      ),
    );
  }
  return {
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save({ useObjectStreams: false })),
  };
}
const report = await fixture("laporan.pdf", 3, 1),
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
  page.on("request", (req) => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(base + "/"))
      errors.push(req.url());
  });
  // No step in a chain may ask to discard work.
  page.on("dialog", (d) => {
    errors.push(d.message());
    void d.accept();
  });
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
async function process(page) {
  await page.locator("aside .primary").click();
  await page.waitForSelector("a[download]");
}
async function download(page) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("a[download]").click(),
  ]);
  return {
    name: file.suggestedFilename(),
    bytes: await readFile(await file.path()),
  };
}
const tools = (p) => p.locator(".continue-tools button").allInnerTexts();
async function next(p, title, route) {
  await p
    .locator(".continue-tools")
    .getByRole("button", { name: title, exact: true })
    .click();
  await p.waitForSelector(".workspace");
  assert.equal(new URL(p.url()).pathname, "/" + route);
}
const ids = async (bytes) =>
  (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth() - 300);
const fits = (p) =>
  p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const width of [1280, 360])
  test("Chain merge, compress and split at " + width, async (t) => {
    const p = await open(t, "gabung-pdf", width);
    await add(p, [report, appendix]);
    await process(p);
    assert.deepEqual(await tools(p), [
      "Kompres PDF",
      "Tanda Tangan",
      "Pisah PDF",
      "PDF ke Gambar",
    ]);
    assert.ok(await fits(p));
    await next(p, "Kompres PDF", "kompres-pdf");
    assert.equal(
      await p.locator("article strong").innerText(),
      "laporan-gabung.pdf",
    );
    await process(p);
    await next(p, "Pisah PDF", "pisah-pdf");
    await p.getByPlaceholder("1-3,5").fill("1,4");
    await process(p);
    const { name, bytes } = await download(p);
    assert.equal(name, "laporan-gabung-kompres-pisah.pdf");
    assert.deepEqual(await ids(bytes), [1, 11]);
  });

test("Continue with one PDF or every PDF from a split archive", async (t) => {
  const p = await open(t, "pisah-pdf");
  await add(p, [report]);
  await p.getByLabel("Mode").selectOption("each");
  await process(p);
  const select = p.getByLabel("File yang dilanjutkan");
  await select.selectOption("laporan-pisah-2.pdf");
  await next(p, "Tanda Tangan", "tanda-tangan");
  assert.equal(
    await p.locator(".heading p").innerText(),
    "laporan-pisah-2.pdf",
  );
  assert.match(await p.locator(".bar").innerText(), /1 \/ 1/);

  const all = await open(t, "pisah-pdf");
  await add(all, [report]);
  await all.getByLabel("Mode").selectOption("each");
  await process(all);
  await all
    .getByLabel("File yang dilanjutkan")
    .selectOption("Semua file (3) untuk digabung");
  assert.deepEqual(await tools(all), ["Gabung PDF"]);
  await next(all, "Gabung PDF", "gabung-pdf");
  await all.getByLabel("Majukan").last().click();
  await process(all);
  assert.deepEqual(await ids((await download(all)).bytes), [1, 3, 2]);
});

test("Continue with images from one page or an archive", async (t) => {
  const p = await open(t, "pdf-ke-gambar");
  await add(p, [report]);
  await process(p);
  assert.deepEqual(await tools(p), ["Gambar ke PDF", "Gabung PDF"]);
  await next(p, "Gambar ke PDF", "gambar-ke-pdf");
  assert.deepEqual(await p.locator("article strong").allTextContents(), [
    "halaman-001.jpg",
    "halaman-002.jpg",
    "halaman-003.jpg",
  ]);
  await process(p);
  await next(p, "PDF ke Gambar", "pdf-ke-gambar");
  await p.getByPlaceholder("1-3,5").fill("2");
  await p.getByLabel("Format").selectOption("png");
  await process(p);
  await next(p, "Gabung PDF", "gabung-pdf");
  assert.equal(await p.locator("article").count(), 1);
});

test("Leaving a continued tool starts it empty the next time", async (t) => {
  const p = await open(t, "gabung-pdf");
  await add(p, [report, appendix]);
  await process(p);
  await next(p, "Kompres PDF", "kompres-pdf");
  await process(p);
  await download(p);
  await p.goBack();
  await p.waitForSelector(".drop");
  assert.equal(new URL(p.url()).pathname, "/gabung-pdf");
  await p.goForward();
  await p.waitForFunction(() => location.pathname === "/kompres-pdf");
  await p.waitForSelector(".drop");
  await p.waitForTimeout(300);
  assert.equal(await p.locator(".workspace").count(), 0);
});
