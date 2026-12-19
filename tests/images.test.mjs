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
  await page.goto(base + "/gambar-ke-pdf");
  await page.waitForSelector(".drop");
  return page;
}
async function add(page, files) {
  await page.locator("input[type=file]").setInputFiles(files);
  await page.locator(".processing").waitFor({ state: "hidden" });
}

async function images(p) {
  const urls = await p.evaluate(() =>
    ["jpeg", "png", "webp"].map((type, i) => {
      const c = document.createElement("canvas");
      c.width = [200, 240, 400][i];
      c.height = [400, 240, 200][i];
      const ctx = c.getContext("2d");
      ctx.fillStyle = ["#e02020", "#20c020", "#2020e0"][i];
      ctx.fillRect(0, 0, c.width, c.height);
      if (i === 1) ctx.clearRect(85, 85, 70, 70);
      ctx.fillStyle = "#101010";
      ctx.fillRect(0, 0, 40, 40);
      return c.toDataURL("image/" + type, 1);
    }),
  );
  return urls.map((url, i) => ({
    name: ["Foto.jpg", "Logo.png", "Lanskap.webp"][i],
    mimeType: url.split(";")[0].slice(5),
    buffer: Buffer.from(url.split(",")[1], "base64"),
  }));
}
async function download(p, name) {
  await p.locator("aside .primary").click();
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.locator("[download]").click(),
  ]);
  assert.equal(file.suggestedFilename(), name);
  return PDFDocument.load(await readFile(await file.path()));
}
async function inspect(p) {
  await p.route("**/node_modules/pdfjs-dist/build/*.mjs", (route) =>
    route.fulfill({
      path: new URL(route.request().url()).pathname.slice(1),
      contentType: "text/javascript",
    }),
  );
  return p.evaluate(async () => {
    const { getDocument, GlobalWorkerOptions } =
      await import("/node_modules/pdfjs-dist/build/pdf.mjs");
    GlobalWorkerOptions.workerSrc =
      "/node_modules/pdfjs-dist/build/pdf.worker.mjs";
    const pdf = await getDocument({
      data: await (
        await fetch(document.querySelector("[download]").href)
      ).arrayBuffer(),
    }).promise;
    const result = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n),
        viewport = page.getViewport({ scale: 1 });
      const c = document.createElement("canvas");
      c.width = Math.ceil(viewport.width);
      c.height = Math.ceil(viewport.height);
      const ctx = c.getContext("2d");
      await page.render({ canvasContext: ctx, viewport }).promise;
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let left = c.width,
        right = 0,
        top = c.height,
        bottom = 0;
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++) {
          const k = 4 * (y * c.width + x);
          if (Math.min(data[k], data[k + 1], data[k + 2]) < 190) {
            left = Math.min(x, left);
            right = Math.max(x, right);
            top = Math.min(y, top);
            bottom = Math.max(y, bottom);
          }
        }
      const pixel = (x, y) =>
        Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3);
      const center = pixel(c.width / 2, c.height / 2),
        edge = pixel(left + 10, c.height / 2);
      result.push({
        left,
        top,
        width: right - left + 1,
        height: bottom - top + 1,
        center,
        dominant: edge.indexOf(Math.max(...edge)),
        corner: pixel(right - 10, top + 10),
      });
    }
    await pdf.destroy();
    return result;
  });
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 2, a + " expected " + b);
for (const width of [1440, 360])
  test("F04 mixed formats, preview, reorder and export " + width, async (t) => {
    const p = await open(t, width),
      files = await images(p);
    await add(p, files.slice(0, 2));
    await add(p, [files[2]]);
    const row = p.locator("article");
    if (width === 1440) await row.last().dragTo(row.first());
    else {
      await row.last().getByLabel("Majukan").tap();
      await row.nth(1).getByLabel("Majukan").tap();
    }
    assert.deepEqual(await row.locator("strong").allTextContents(), [
      "Lanskap.webp",
      "Foto.jpg",
      "Logo.png",
    ]);
    await p.getByLabel("Margin").selectOption("36");
    await p.locator(".pdf-name input").fill("Album.pdf.pdf");
    await row.first().locator(".image-preview").click();
    await p.locator('dialog[open] [aria-label="Tutup pratinjau"]').click();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const previews = await p
      .locator(".image-preview svg")
      .evaluateAll((nodes) =>
        nodes.map((svg) => [
          svg.viewBox.baseVal.width,
          svg.viewBox.baseVal.height,
        ]),
      );
    const doc = await download(p, "Album.pdf");
    assert.equal(doc.getPageCount(), 3);
    const rendered = await inspect(p);
    for (const [i, page] of doc.getPages().entries()) {
      const [w, h] = previews[i];
      near(page.getWidth(), w);
      near(page.getHeight(), h);
      near(w, i === 0 ? 842 : 595);
      near(h, i === 0 ? 595 : 842);
      const r = rendered[i];
      assert.equal(r.dominant, [2, 0, 1][i]);
      near(r.width, r.height * [2, 0.5, 1][i]);
      near(r.left, (w - r.width) / 2);
      near(r.top, (h - r.height) / 2);
      near(Math.min(r.top, r.left), 36);
    }
    assert.deepEqual(rendered[2].center, [255, 255, 255]);
    await p.getByText("Edit lagi").click();
    assert.equal(await p.getByLabel("Margin").inputValue(), "36");
    assert.equal(await p.locator(".pdf-name input").inputValue(), "Album");
  });
test("EXIF orientation and manual rotation, native paper and zero margin", async (t) => {
  const p = await open(t, 390),
    [photo] = await images(p);
  // EXIF orientation 6 rotates the portrait pixels 90 degrees clockwise.
  const exif = Buffer.from(
    "ffe1002245786966000049492a0008000000010012010300010000000600000000000000",
    "hex",
  );
  photo.buffer = Buffer.concat([
    photo.buffer.subarray(0, 2),
    exif,
    photo.buffer.subarray(2),
  ]);
  await add(p, [photo]);
  await p.getByLabel("Ukuran kertas").selectOption("original");
  await p.getByLabel("Margin").selectOption("0");
  const doc = await download(p, "Foto.pdf");
  assert.deepEqual(doc.getPage(0).getSize(), { width: 400, height: 200 });
  const [r] = await inspect(p);
  assert.ok(r.corner.every((v) => v < 40));
  near(r.width, 400);
  near(r.height, 200);
  await p.getByText("Edit lagi").click();
  await p.getByLabel("Putar").tap();
  const rotated = await download(p, "Foto.pdf");
  assert.deepEqual(rotated.getPage(0).getSize(), { width: 200, height: 400 });
});
test("Forced orientation, invalid files, remove, cancel and retry", async (t) => {
  const p = await open(t, 1280),
    [photo, png] = await images(p);
  await add(p, [
    photo,
    png,
    { ...photo, name: "Rusak.jpg", buffer: Buffer.from("broken") },
    { ...png, name: "Kosong.png", buffer: Buffer.alloc(0) },
  ]);
  const error = await p.getByRole("alert").textContent();
  assert.match(error, /Rusak.jpg/);
  assert.match(error, /Kosong.png/);
  await p.getByLabel("Hapus").last().click();
  assert.equal(await p.locator("article").count(), 1);
  await p.getByLabel("Orientasi").selectOption("L");
  const field = p.locator(".pdf-name input");
  await field.fill(".pdf");
  assert.ok(await p.locator("aside .primary").isDisabled());
  await field.fill("Hasil");
  await p.route(
    "**/images.worker-*.js",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      await route.continue().catch(() => {});
    },
    { times: 1 },
  );
  await p.locator("aside .primary").click();
  await p.getByText("Batal").click();
  assert.equal(await field.inputValue(), "Hasil");
  const doc = await download(p, "Hasil.pdf");
  near(doc.getPage(0).getWidth(), 842);
  const [r] = await inspect(p);
  near(r.height, 595 - 32);
  near(r.width, r.height / 2);
  await p.getByText("Proses file lain").click();
  await p.waitForSelector(".drop");
});

test("Original size with margin, portrait override and repeated input", async (t) => {
  const p = await open(t, 390),
    [, , wide] = await images(p);
  await add(p, [wide, wide]);
  await p.locator("article").first().getByLabel("Hapus").tap();
  await p.locator("article").getByLabel("Putar").tap();
  await p.getByLabel("Ukuran kertas").selectOption("original");
  const native = await download(p, "Lanskap.pdf");
  assert.deepEqual(native.getPage(0).getSize(), { width: 232, height: 432 });
  const [r] = await inspect(p);
  near(r.top, 16);
  near(r.left, 16);
  assert.ok(r.corner.every((v) => v < 40));
  await p.getByText("Edit lagi").tap();
  await p.getByLabel("Ukuran kertas").selectOption("A4");
  await p.getByLabel("Orientasi").selectOption("P");
  await p.locator("article").getByLabel("Putar").tap();
  const portrait = await download(p, "Lanskap.pdf");
  near(portrait.getPage(0).getHeight(), 842);
  const [page] = await inspect(p);
  near(page.width, 595 - 32);
  near(page.height, page.width / 2);
});
