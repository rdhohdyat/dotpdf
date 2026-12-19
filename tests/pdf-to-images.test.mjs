import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument, degrees, rgb } from "pdf-lib";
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
    page.drawRectangle({ width: 100, height: 100, color: rgb(1, 0, 0) });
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
  await page.goto(base + "/pdf-ke-gambar");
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

async function inspect(p, bytes, format, w, h) {
  assert.equal(
    bytes.subarray(0, 3).toString("hex"),
    format === "jpg" ? "ffd8ff" : "89504e",
  );
  const result = await p.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const { width, height } = bitmap;
    bitmap.close();
    const corners = [
      [25, 25],
      [width - 25, 25],
      [width - 25, height - 25],
      [25, height - 25],
    ];
    return {
      width,
      height,
      red: corners.findIndex(
        ([x, y]) => ctx.getImageData(x, y, 1, 1).data[1] < 90,
      ),
    };
  }, Array.from(bytes));
  assert.deepEqual([result.width, result.height], [w, h]);
  return result.red;
}

test("PNG archive keeps original page numbers, dimensions and rotation", async (t) => {
  const p = await open(t, 1280);
  await add(p, [sample]);
  await p.getByPlaceholder("1-3,5").fill("2,4");
  await p.getByLabel("Format").selectOption("png");
  assert.equal(await p.getByRole("slider").count(), 0);
  await p.getByText("644 × 1004 px").waitFor();
  await p.locator(".pdf-name input").fill("Pilihan.zip");
  const zip = await JSZip.loadAsync(await download(p, "Pilihan.zip"));
  assert.deepEqual(Object.keys(zip.files), [
    "halaman-002.png",
    "halaman-004.png",
  ]);
  for (const n of [2, 4]) {
    const bytes = await zip.file("halaman-00" + n + ".png").async("nodebuffer");
    assert.equal(
      await inspect(p, bytes, "png", 2 * (320 + n), 2 * (500 + n)),
      n === 2 ? 1 : 3,
    );
  }
});

test("JPG quality, direct downloads, resolution changes and validation", async (t) => {
  const p = await open(t, 1280);
  await add(p, [sample]);
  const field = p.getByPlaceholder("1-3,5");
  for (const bad of ["", "1,1", "5-3", "7"]) {
    await field.fill(bad);
    assert.ok(await p.locator("aside .primary").isDisabled());
    assert.ok(await p.locator(".split-error").isVisible());
  }
  await field.fill("1");
  await p.getByLabel("Resolusi").selectOption("3");
  await p.getByText("1503 × 963 px").waitFor();
  await p.getByRole("slider").press("End");
  const jpg = await download(p, "Contoh.jpg");
  assert.equal(await inspect(p, jpg, "jpg", 1503, 963), 0);
  await p.getByText("Edit lagi").click();
  await p.getByRole("slider").press("Home");
  assert.ok((await download(p, "Contoh.jpg")).length < jpg.length);
  await p.getByText("Edit lagi").click();
  await p.getByLabel("Resolusi").selectOption("1");
  await p.getByLabel("Format").selectOption("png");
  assert.equal(
    await inspect(p, await download(p, "Contoh.png"), "png", 501, 321),
    0,
  );
  await p.getByText("Proses file lain").click();
  await p.waitForSelector(".drop");
});

test("Touch selection across batches, cancellation and retry", async (t) => {
  const p = await open(t, 360);
  await add(p, [await fixture("Buku", 8, 1)]);
  await p.getByText("Kosongkan").tap();
  await p.getByLabel("Halaman 3", { exact: true }).tap();
  await p.getByLabel("Berikutnya").tap();
  await p.getByLabel("Halaman 8", { exact: true }).tap();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.route(
    "**/archive.worker-*.js",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      await route.continue().catch(() => {});
    },
    { times: 1 },
  );
  await p.locator("aside .primary").tap();
  await p.getByText("Menyiapkan ZIP…").waitFor();
  await p.getByText("Batal").tap();
  assert.equal(await p.getByPlaceholder("1-3,5").inputValue(), "3,8");
  const zip = await JSZip.loadAsync(await download(p, "Buku.zip"));
  assert.deepEqual(Object.keys(zip.files), [
    "halaman-003.jpg",
    "halaman-008.jpg",
  ]);
  await p.getByText("Edit lagi").tap();
  await p.getByText("Ganti file").tap();
  await p.waitForSelector(".drop");
});

test("Recover from an unreadable PDF and show the actual capped dimensions", async (t) => {
  const p = await open(t, 1280);
  await add(p, [{ ...sample, buffer: Buffer.from("broken") }]);
  await p.getByText(/tidak bisa dibaca/).waitFor();
  const doc = await PDFDocument.create();
  doc.addPage([8192, 256]);
  doc.addPage([4000, 4000]);
  await add(p, [{ ...sample, buffer: Buffer.from(await doc.save()) }]);
  await p.getByText("8192 × 256 px (diperkecil)").waitFor();
  await p.getByText("4000 × 4000 px (diperkecil)").waitFor();
  await p.getByPlaceholder("1-3,5").fill("1");
  await inspect(p, await download(p, "Contoh.jpg"), "jpg", 8192, 256);
});
