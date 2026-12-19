import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument, degrees } from "pdf-lib";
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

async function fixture(name, count, start) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < count; i++) {
    const n = start + i;
    const page = doc.addPage([320 + n, 500 + n]);
    page.setRotation(degrees((n % 4) * 90));
    page.drawText(name + " " + (i + 1));
  }
  return {
    name: name + ".pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  };
}
const sample = await fixture("Contoh", 6, 1);
async function open(t, width) {
  const page = await browser.newPage({
    viewport: { width, height: 880 },
    hasTouch: width < 600,
    isMobile: width < 600,
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("request", (req) => {
    if (
      /^https?:/.test(req.url()) &&
      (!req.url().startsWith(base + "/") || req.method() !== "GET")
    )
      errors.push(req.url());
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(base + "/pisah-pdf");
  await page.waitForSelector(".drop");
  return page;
}
async function add(page, files) {
  await page.locator("input[type=file]").setInputFiles(files);
  await page.locator(".processing").waitFor({ state: "hidden" });
}

async function download(page, name) {
  await page.locator("aside .primary").click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("a[download]").click(),
  ]);
  assert.equal(file.suggestedFilename(), name);
  return readFile(await file.path());
}

async function checkPdf(bytes, pages) {
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), pages.length);
  for (const [i, n] of pages.entries()) {
    const page = doc.getPage(i);
    assert.deepEqual(page.getSize(), { width: 320 + n, height: 500 + n });
    assert.equal(page.getRotation().angle, (n % 4) * 90);
    assert.ok(page.node.Contents());
  }
}
for (const width of [1440, 360])
  test("PRD F02: extract, group, split each at " + width + "px", async (t) => {
    const p = await open(t, width);
    await add(p, [sample]);
    await p.waitForFunction(
      () =>
        Array.from(document.querySelectorAll(".page-grid img")).filter(
          (img) => img.naturalWidth > 0,
        ).length === 6,
    );
    const range = p.locator("#range-help").locator("..").locator("input");
    await range.fill("1-2,5");
    await p.locator(".pdf-name input").fill("Pilihan.pdf");
    assert.equal(await p.locator("[aria-pressed=true]").count(), 3);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await checkPdf(await download(p, "Pilihan.pdf"), [1, 2, 5]);
    await p.getByText("Edit lagi").click();
    assert.equal(await range.inputValue(), "1-2,5");
    await p.locator("select").selectOption("group");
    assert.deepEqual(await p.locator(".split-summary li").allTextContents(), [
      "Halaman 1-2",
      "Halaman 5",
    ]);
    const zip = await JSZip.loadAsync(await download(p, "Pilihan.zip"));
    assert.deepEqual(Object.keys(zip.files), [
      "Pilihan-1.pdf",
      "Pilihan-2.pdf",
    ]);
    await checkPdf(await zip.file("Pilihan-1.pdf").async("uint8array"), [1, 2]);
    await checkPdf(await zip.file("Pilihan-2.pdf").async("uint8array"), [5]);
    await p.getByText("Edit lagi").click();
    await p.locator("select").selectOption("each");
    assert.equal(await p.locator(".page-grid button:disabled").count(), 6);
    const all = await JSZip.loadAsync(await download(p, "Pilihan.zip"));
    assert.equal(Object.keys(all.files).length, 6);
    for (let i = 1; i <= 6; i++)
      await checkPdf(
        await all.file("Pilihan-" + i + ".pdf").async("uint8array"),
        [i],
      );
    await p.getByText("Proses file lain").click();
    await p.waitForSelector(".drop");
  });
test("Invalid ranges and empty names block processing", async (t) => {
  const p = await open(t, 1280);
  await add(p, [
    { ...sample, name: "rusak.pdf", buffer: Buffer.from("broken") },
  ]);
  assert.match(await p.getByRole("alert").textContent(), /rusak.pdf/);
  await add(p, [sample]);
  const field = p.getByPlaceholder("1-3,5");
  for (const value of ["0", "5-3", "7", "2,2", "1-4,3-5", "2,", "a", ""]) {
    await field.fill(value);
    assert.ok(await p.locator("aside .primary").isDisabled());
    assert.ok(await p.locator(".split-error").isVisible());
  }
  await field.fill("5, 1 - 2");
  await p.locator(".pdf-name input").fill(".zip");
  assert.ok(await p.locator("aside .primary").isDisabled());
  await p.locator(".pdf-name input").fill("Urutan");
  await checkPdf(await download(p, "Urutan.pdf"), [5, 1, 2]);
});
test("Touch selection across batches, cancel and retry", async (t) => {
  const p = await open(t, 390);
  await add(p, [await fixture("Buku", 9, 1)]);
  await p.getByText("Kosongkan").tap();
  const pick = (n) =>
    p.getByRole("button", { name: "Halaman " + n, exact: true }).tap();
  await pick(2);
  await pick(3);
  await pick(2);
  await p.getByLabel("Berikutnya").tap();
  await pick(8);
  const field = p.getByPlaceholder("1-3,5");
  assert.equal(await field.inputValue(), "3,8");
  await p.route(
    "**/split.worker-*.js",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue().catch(() => {});
    },
    { times: 1 },
  );
  await p.locator("aside .primary").tap();
  await p.getByText("Batal").tap();
  assert.equal(await field.inputValue(), "3,8");
  await checkPdf(await download(p, "Buku-pisah.pdf"), [3, 8]);
  await p.getByText("Edit lagi").tap();
  await p.getByText("Ganti file").tap();
  await p.waitForSelector(".drop");
});

test("Preview every group before creating a large archive", async (t) => {
  const p = await open(t, 390);
  await add(p, [await fixture("Contoh", 12, 1)]);
  await p.locator("select").selectOption("each");
  assert.equal(await p.locator(".split-summary li").count(), 10);
  await p.getByText("Tampilkan semua kelompok").tap();
  assert.equal(await p.locator(".split-summary li").count(), 12);
  await p.getByText("Tampilkan 10 pertama").tap();
  assert.equal(await p.locator(".split-summary li").count(), 10);
});
