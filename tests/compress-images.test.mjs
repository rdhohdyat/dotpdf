import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument, PDFHexString, PDFName, PDFRawStream, rgb } from "pdf-lib";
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

const key = PDFName.of;
async function open(t) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 880 },
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.route("**/node_modules/pdfjs-dist/build/*.mjs", (route) =>
    route.fulfill({
      path: new URL(route.request().url()).pathname.slice(1),
      contentType: "text/javascript",
    }),
  );
  await page.goto(base + "/kompres-pdf");
  await page.waitForSelector(".drop");
  return page;
}
async function run(page, buffer, mode = "maximum") {
  await page.locator(".editor > input[type=file]").setInputFiles({
    name: "gambar.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  await page.waitForSelector(".workspace");
  await page.locator("[value=" + mode + "]").check();
  await page.locator("aside .primary").click();
  const link = page.locator("a[download]");
  await link.waitFor();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    link.click(),
  ]);
  const note = page.locator(".result-note");
  return {
    bytes: await readFile(await file.path()),
    note: (await note.count()) ? await note.innerText() : "",
  };
}
// Render both files with PDF.js and compare every pixel.
const compare = (page, before, after) =>
  page.evaluate(
    async (files) => {
      const { getDocument, GlobalWorkerOptions } =
        await import("/node_modules/pdfjs-dist/build/pdf.mjs");
      GlobalWorkerOptions.workerSrc =
        "/node_modules/pdfjs-dist/build/pdf.worker.mjs";
      const [a, b] = await Promise.all(
        files.map(async (data) => {
          const task = getDocument({ data: new Uint8Array(data) });
          const page = await (await task.promise).getPage(1);
          const viewport = page.getViewport({ scale: 1 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const canvasContext = canvas.getContext("2d");
          await page.render({ canvasContext, viewport }).promise;
          return canvasContext.getImageData(0, 0, canvas.width, canvas.height)
            .data;
        }),
      );
      let sum = 0,
        far = 0;
      for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i]);
        sum += d;
        if (d > 40) far++;
      }
      return { mean: sum / a.length, far: far / a.length };
    },
    [Array.from(before), Array.from(after)],
  );

// Smooth color with noise, like a photo that deflate cannot shrink much.
function photo(width, height, grain = 9) {
  let seed = 7;
  const out = new Uint8Array(width * height * 3);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      seed = (seed * 48271) % 2147483647;
      const noise = seed % grain;
      out[i++] = 60 + (150 * x) / width + noise;
      out[i++] = 60 + (150 * y) / height + noise;
      out[i++] = 120 + 60 * Math.sin((x + y) / 90) + noise;
    }
  return out;
}
// Use every PNG row filter in turn.
function pngFilter(data, row, step) {
  const height = data.length / row,
    out = new Uint8Array(data.length + height);
  for (let y = 0; y < height; y++) {
    const type = y % 5;
    out[y * (row + 1)] = type;
    for (let i = 0; i < row; i++) {
      const at = y * row + i,
        left = i >= step ? data[at - step] : 0,
        up = y ? data[at - row] : 0,
        corner = y && i >= step ? data[at - row - step] : 0,
        p = left + up - corner;
      const paeth = [left, up, corner].reduce((best, v) =>
        Math.abs(p - v) < Math.abs(p - best) ? v : best,
      );
      const guess = [0, left, up, (left + up) >> 1, paeth][type];
      out[y * (row + 1) + 1 + i] = data[at] - guess;
    }
  }
  return out;
}
async function pdf(build) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 420]);
  page.drawRectangle({ width: 600, height: 420, color: rgb(0.95, 0.9, 0.3) });
  const stream = (data, dict) =>
    doc.context.register(
      PDFRawStream.of(
        doc.context.obj({
          Type: "XObject",
          Subtype: "Image",
          BitsPerComponent: 8,
          Filter: "FlateDecode",
          ...dict,
        }),
        deflateSync(data),
      ),
    );
  const ref = build(doc, stream);
  const name = page.node.newXObject("Gambar", ref);
  page.node.addContentStream(
    doc.context.register(
      doc.context.stream(`q 540 0 0 360 30 30 cm ${name} Do Q`),
    ),
  );
  return Buffer.from(await doc.save());
}
async function image(bytes) {
  const doc = await PDFDocument.load(bytes);
  return doc.context
    .enumerateIndirectObjects()
    .map(([, obj]) => obj)
    .find(
      (obj) =>
        obj instanceof PDFRawStream &&
        obj.dict.get(key("Subtype")) === key("Image") &&
        obj.dict.get(key("Filter")) === key("DCTDecode"),
    );
}
const width = 1800,
  height = 1200;

const cases = {
  "PNG predictors": () =>
    pdf((doc, stream) =>
      stream(pngFilter(photo(width, height), width * 3, 3), {
        Width: width,
        Height: height,
        ColorSpace: "DeviceRGB",
        Decode: [0, 1, 0, 1, 0, 1],
        DecodeParms: {
          Predictor: 15,
          Colors: 3,
          Columns: width,
          BitsPerComponent: 8,
        },
      }),
    ),
  "TIFF predictor in one-item arrays": () =>
    pdf((doc, stream) => {
      const data = photo(width, height),
        out = data.slice();
      for (let i = 0; i < data.length; i++)
        if (i % (width * 3) >= 3) out[i] = data[i] - data[i - 3];
      return stream(out, {
        Width: width,
        Height: height,
        ColorSpace: "DeviceRGB",
        Filter: ["FlateDecode"],
        DecodeParms: [{ Predictor: 2, Colors: 3, Columns: width }],
      });
    }),
  "indexed colors": () =>
    pdf((doc, stream) => {
      const data = photo(width, height),
        out = new Uint8Array(width * height);
      // Six levels per channel.
      for (let i = 0; i < out.length; i++)
        out[i] = [0, 1, 2].reduce(
          (n, c) => n * 6 + Math.round(data[i * 3 + c] / 51),
          0,
        );
      const table = Array.from({ length: 216 }, (_, i) =>
        [Math.floor(i / 36), Math.floor(i / 6) % 6, i % 6].map((v) => v * 51),
      ).flat();
      return stream(out, {
        Width: width,
        Height: height,
        ColorSpace: [
          "Indexed",
          "DeviceRGB",
          215,
          PDFHexString.of(Buffer.from(table).toString("hex")),
        ],
      });
    }),
  "a transparent background": () =>
    pdf((doc, stream) => {
      const data = photo(width, height),
        alpha = new Uint8Array(width * height);
      for (let y = 0, i = 0; y < height; y++)
        for (let x = 0; x < width; x++, i++) {
          const d = Math.hypot(x - width / 2, y - height / 2);
          alpha[i] = Math.max(0, Math.min(255, (500 - d) * 8));
          // Image editors usually leave black below transparent pixels.
          if (!alpha[i]) data.fill(0, i * 3, i * 3 + 3);
        }
      const mask = stream(pngFilter(alpha, width, 1), {
        Width: width,
        Height: height,
        ColorSpace: "DeviceGray",
        DecodeParms: { Predictor: 15, Colors: 1, Columns: width },
      });
      return stream(data, {
        Width: width,
        Height: height,
        ColorSpace: "DeviceRGB",
        SMask: mask,
      });
    }),
};
for (const [name, build] of Object.entries(cases))
  test("Compress an image with " + name, async (t) => {
    const p = await open(t),
      source = await build();
    const { bytes, note } = await run(p, source);
    t.diagnostic(source.length + " -> " + bytes.length);
    assert.ok(bytes.length < source.length / 2);
    assert.equal(note, "");
    const { dict } = await image(bytes);
    assert.equal(dict.get(key("Width")).asNumber(), 1450);
    assert.equal(dict.get(key("DecodeParms")), undefined);
    assert.equal(dict.has(key("SMask")), name.includes("transparent"));
    const { mean, far } = await compare(p, source, bytes);
    t.diagnostic("mean " + mean.toFixed(2) + ", far " + far.toFixed(5));
    // Palette noise is averaged away when the image becomes smaller.
    assert.ok(mean < (name.includes("indexed") ? 8 : 3), "mean " + mean);
    assert.ok(far < 0.001, "far " + far);
  });

test("Compress images above 16 megapixels", async (t) => {
  const p = await open(t);
  // Less grain keeps the test file below the upload limit of Playwright.
  const w = 4800,
    h = 3600,
    data = photo(w, h, 1);
  const source = await pdf((doc, stream) =>
    stream(data, { Width: w, Height: h, ColorSpace: "DeviceRGB" }),
  );
  const { bytes } = await run(p, source, "balanced");
  t.diagnostic(source.length + " -> " + bytes.length);
  assert.ok(bytes.length < source.length / 4);
  assert.equal((await image(bytes)).dict.get(key("Width")).asNumber(), 2400);
  assert.ok((await compare(p, source, bytes)).mean < 3);
});

test("Compress a JPEG that has a transparency mask", async (t) => {
  const p = await open(t);
  const jpg = await p.evaluate(
    ([data, w, h]) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const pixels = new ImageData(w, h);
      for (let i = 0; i < w * h; i++) {
        for (let k = 0; k < 3; k++)
          pixels.data[i * 4 + k] = data.charCodeAt(i * 3 + k);
        pixels.data[i * 4 + 3] = 255;
      }
      c.getContext("2d").putImageData(pixels, 0, 0);
      return c.toDataURL("image/jpeg", 0.98).split(",")[1];
    },
    [Buffer.from(photo(width, height)).toString("latin1"), width, height],
  );
  const source = await pdf((doc, stream) => {
    const alpha = new Uint8Array(300 * 200).map((_, i) =>
      i % 300 < 150 ? 255 : 90,
    );
    const mask = stream(alpha, {
      Width: 300,
      Height: 200,
      ColorSpace: "DeviceGray",
    });
    return doc.context.register(
      PDFRawStream.of(
        doc.context.obj({
          Type: "XObject",
          Subtype: "Image",
          Width: width,
          Height: height,
          BitsPerComponent: 8,
          ColorSpace: "DeviceRGB",
          Filter: "DCTDecode",
          SMask: mask,
        }),
        new Uint8Array(Buffer.from(jpg, "base64")),
      ),
    );
  });
  const { bytes } = await run(p, source);
  t.diagnostic(source.length + " -> " + bytes.length);
  assert.ok(bytes.length < source.length / 2);
  assert.ok((await image(bytes)).dict.has(key("SMask")));
  assert.ok((await compare(p, source, bytes)).mean < 3);
});

test("Explain why the size did not change", async (t) => {
  const text = await PDFDocument.create();
  text.addPage().drawText("Hanya teks");
  const empty = Buffer.from(await text.save());
  let result = await run(await open(t), empty);
  assert.deepEqual(result.bytes, empty);
  assert.match(result.note, /tidak berisi gambar/);

  const noise = new Uint8Array(400 * 400 * 4);
  let seed = 3;
  for (let i = 0; i < noise.length; i++)
    noise[i] = seed = (seed * 48271) % 2147483647;
  const cmyk = await pdf((doc, stream) =>
    stream(noise, { Width: 400, Height: 400, ColorSpace: "DeviceCMYK" }),
  );
  result = await run(await open(t), cmyk);
  assert.deepEqual(result.bytes, cmyk);
  assert.match(result.note, /belum bisa diperkecil/);
  result = await run(await open(t), cmyk, "light");
  assert.match(result.note, /Mode Ringan tidak mengubah gambar/);
});
