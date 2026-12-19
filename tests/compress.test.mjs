import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument, degrees, PDFName, PDFRawStream } from "pdf-lib";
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
  await page.goto(base + "/kompres-pdf");
  await page.waitForSelector(".drop");
  return page;
}
async function add(page, files) {
  await page.locator("input[type=file]").setInputFiles(files);
  await page.locator(".processing").waitFor({ state: "hidden" });
}

function input(bytes, name = "Dokumen.pdf") {
  return { name, mimeType: "application/pdf", buffer: Buffer.from(bytes) };
}
async function documentWithText(compact = false) {
  const doc = await PDFDocument.create();
  for (let n = 1; n <= 4; n++) {
    const page = doc.addPage([400 + n, 600 + n]);
    page.setRotation(degrees((n - 1) * 90));
    page.drawText("Bagian " + n, { x: 50, y: 450 });
    if (!compact) {
      const content = doc.context.stream("q 0 0 10 10 re S Q\n".repeat(200));
      page.node.addContentStream(doc.context.register(content));
    }
  }
  return input(await doc.save({ useObjectStreams: compact }));
}
async function scan(p, format) {
  const url = await p.evaluate((format) => {
    const c = document.createElement("canvas");
    c.width = 1700;
    c.height = 2200;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#243541";
    ctx.fillRect(100, 100, 1500, 160);
    ctx.fillStyle = "white";
    ctx.font = "bold 68px Arial";
    ctx.fillText("Laporan kegiatan", 180, 204);
    ctx.font = "40px Arial";
    ctx.fillStyle = "black";
    for (let i = 1; i <= 26; i++)
      ctx.fillText(
        i + ". Rincian laporan bulanan dan jumlah pengeluaran",
        125,
        300 + 65 * i,
      );
    return c.toDataURL("image/" + format, 1);
  }, format);
  const doc = await PDFDocument.create();
  const image =
    format === "jpeg" ? await doc.embedJpg(url) : await doc.embedPng(url);
  const page = doc.addPage([510, 660]);
  page.drawImage(image, { x: 0, y: 0, width: 510, height: 660 });
  page.drawText("Arsip 2026", { x: 50, y: 12, size: 12 });
  return input(await doc.save(), "Scan.pdf");
}

async function exportPdf(p, source) {
  await p.locator("aside .primary").click();
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.locator("[download]").click(),
  ]);
  const bytes = await readFile(await file.path());
  assert.ok(bytes.length <= source.buffer.length);
  const sizes = await p.locator(".size-comparison dd").allTextContents();
  assert.equal(
    sizes[0],
    source.buffer.length.toLocaleString("id-ID") + " byte",
  );
  assert.equal(sizes[1], bytes.length.toLocaleString("id-ID") + " byte");
  if (bytes.length < source.buffer.length) {
    assert.ok(
      sizes[2].startsWith(
        (source.buffer.length - bytes.length).toLocaleString("id-ID") + " byte",
      ),
    );
  } else {
    assert.deepEqual(bytes, source.buffer);
    assert.equal(file.suggestedFilename(), source.name);
    assert.ok(await p.getByText("Unduh file asli").isVisible());
  }
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  return { bytes, name: file.suggestedFilename() };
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
    const doc = await getDocument({
      data: await (
        await fetch(document.querySelector("[download]").href)
      ).arrayBuffer(),
    }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const canvasContext = canvas.getContext("2d");
      await page.render({ canvasContext, viewport }).promise;
      pages.push({
        text: (await page.getTextContent()).items.map((i) => i.str).join(""),
        rotation: page.rotate,
        shade: canvasContext.getImageData(36, 36, 1, 1).data[0],
      });
    }
    await doc.destroy();
    return pages;
  });
}

test("Preserve searchable text, count, dimensions and rotations in all modes", async (t) => {
  const p = await open(t, 1440),
    source = await documentWithText();
  await add(p, [source]);
  assert.ok(await p.locator("[value=balanced]").isChecked());
  for (const mode of ["light", "balanced", "maximum"]) {
    await p.locator("[value=" + mode + "]").check();
    await p.locator(".pdf-name input").fill("Arsip.pdf.pdf");
    const { bytes, name } = await exportPdf(p, source);
    assert.equal(name, "Arsip.pdf");
    assert.ok(bytes.length < source.buffer.length);
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), 4);
    const pages = await inspect(p);
    for (let i = 0; i < 4; i++) {
      assert.deepEqual(doc.getPage(i).getSize(), {
        width: 401 + i,
        height: 601 + i,
      });
      assert.equal(pages[i].text, "Bagian " + (i + 1));
      assert.equal(pages[i].rotation, i * 90);
    }
    await p.getByText("Edit lagi").click();
    assert.ok(await p.locator("[value=" + mode + "]").isChecked());
  }
});

for (const format of ["jpeg", "png"])
  test(
    "Scanned page with " + format + " image and searchable text on mobile",
    async (t) => {
      const p = await open(t, 360),
        source = await scan(p, format);
      await add(p, [source]);
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      for (const mode of ["balanced", "maximum"]) {
        await p.locator("[value=" + mode + "]").tap();
        const { bytes } = await exportPdf(p, source);
        console.log(format, mode, source.buffer.length, "->", bytes.length);
        // Flat PNG line art can be smaller than JPEG. Keep the exact original in that case.
        if (
          format === "png" &&
          mode === "balanced" &&
          bytes.length === source.buffer.length
        )
          assert.deepEqual(bytes, source.buffer);
        else assert.ok(bytes.length < source.buffer.length);
        const doc = await PDFDocument.load(bytes);
        const stream = doc.context
          .enumerateIndirectObjects()
          .map(([, obj]) => obj)
          .find(
            (obj) =>
              obj instanceof PDFRawStream &&
              obj.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
          );
        assert.equal(
          stream.dict.get(PDFName.of("Height")).asNumber(),
          mode === "maximum" ? 1450 : 2200,
        );
        const [page] = await inspect(p);
        assert.equal(page.text, "Arsip 2026");
        assert.ok(page.shade < 100);
        await p.getByText("Edit lagi").tap();
      }
    },
  );
test("Already optimized input returns original bytes, including after cancel and retry", async (t) => {
  const p = await open(t, 390),
    source = await documentWithText(true);
  await add(p, [input([], "Kosong.pdf")]);
  assert.match(await p.getByRole("alert").textContent(), /kosong/i);
  await add(p, [source]);
  const field = p.locator(".pdf-name input");
  await field.fill(".pdf");
  assert.ok(await p.locator("aside .primary").isDisabled());
  await field.fill("Coba");
  await p.route(
    "**/compress.worker-*.js",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue().catch(() => {});
    },
    { times: 1 },
  );
  await p.locator("aside .primary").tap();
  await p.getByText("Batal").tap();
  assert.equal(await field.inputValue(), "Coba");
  const { bytes } = await exportPdf(p, source);
  assert.deepEqual(bytes, source.buffer);
  await p.getByText("Proses file lain").click();
  await p.waitForSelector(".drop");
});

test("Keep text and links in a PDF printed by Chrome", async (t) => {
  const p = await open(t, 1440);
  const print = await browser.newPage();
  await print.setContent(
    '<h1>Laporan</h1><a href="https://example.org/">Lampiran</a><p style="break-before:page">Catatan</p>',
  );
  const source = input(await print.pdf({ format: "A4" }));
  await print.close();
  await add(p, [source]);
  const { bytes } = await exportPdf(p, source);
  const pages = await inspect(p);
  assert.equal(pages.length, 2);
  assert.match(pages[0].text, /Laporan/);
  assert.match(pages[1].text, /Catatan/);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPage(0).node.Annots().size(), 1);
});
test("Do not rewrite a PDF with a signature dictionary", async (t) => {
  const p = await open(t, 1280);
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.context.register(
    doc.context.obj({
      Type: "Sig",
      ByteRange: [0, 100, 200, 100],
      Contents: PDFName.of("Placeholder"),
    }),
  );
  await add(p, [input(await doc.save())]);
  await p.locator("aside .primary").click();
  assert.match(
    await p.getByRole("alert").textContent(),
    /tanda tangan digital/,
  );
  assert.equal(await p.locator("[download]").count(), 0);
});
