import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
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
function input(bytes, name) {
  return { name, mimeType: "application/pdf", buffer: Buffer.from(bytes) };
}
async function open(t, route) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 880 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("request", (req) => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(base + "/"))
      errors.push(req.url());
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
async function run(page) {
  await page.locator("aside .primary").click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("a[download]").click(),
  ]);
  return readFile(await file.path());
}

// Write objects by hand for features that pdf-lib cannot create.
function rawPdf(objects, trailer = "") {
  let text = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = text.length;
    text += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, "0") + " 00000 n \n";
  });
  const size = objects.length + 1;
  return Buffer.from(
    `${text}xref\n0 ${size}\n0000000000 65535 f \n${offsets.join("")}` +
      `trailer\n<</Size ${size}/Root 1 0 R${trailer}>>\nstartxref\n${text.length}\n%%EOF`,
    "latin1",
  );
}

function rc4(secret, data) {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + secret[i % secret.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  let a = 0,
    b = 0;
  return Buffer.from(
    data.map((value) => {
      a = (a + 1) & 255;
      b = (b + s[a]) & 255;
      [s[a], s[b]] = [s[b], s[a]];
      return value ^ s[(s[a] + s[b]) & 255];
    }),
  );
}
// An owner password restricts editing. The empty user password still opens the file.
function restricted() {
  const pad = Buffer.from(
    "28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A",
    "hex",
  );
  const secret = (...parts) =>
    createHash("md5").update(Buffer.concat(parts)).digest().subarray(0, 5);
  const owner = Buffer.concat([Buffer.from("owner"), pad]).subarray(0, 32);
  const O = rc4(secret(owner), pad),
    id = Buffer.alloc(16, 7),
    permissions = Buffer.alloc(4);
  permissions.writeInt32LE(-44);
  const U = rc4(secret(pad, O, permissions, id), pad);
  const hex = (b) => "<" + b.toString("hex") + ">";
  return input(
    rawPdf(
      [
        "<</Type/Catalog/Pages 2 0 R>>",
        "<</Type/Pages/Kids[3 0 R]/Count 1>>",
        "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>",
        `<</Filter/Standard/V 1/R 2/P -44/O${hex(O)}/U${hex(U)}>>`,
      ],
      `/Encrypt 4 0 R/ID[${hex(id)}${hex(id)}]`,
    ),
    "terkunci.pdf",
  );
}

function findImage(doc) {
  return doc.context
    .enumerateIndirectObjects()
    .map(([, obj]) => obj)
    .find(
      (obj) =>
        obj instanceof PDFRawStream &&
        obj.dict.get(key("Subtype")) === key("Image"),
    );
}
const samplePixels = (page, bytes) =>
  page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]), {
      colorSpaceConversion: "none",
    });
    const canvas = new OffscreenCanvas(4, 1);
    const ctx = canvas.getContext("2d");
    for (let i = 0; i < 4; i++)
      ctx.drawImage(
        bitmap,
        ((i + 0.4) * bitmap.width) / 4,
        bitmap.height * 0.02,
        20,
        20,
        i,
        0,
        1,
        1,
      );
    return Array.from(ctx.getImageData(0, 0, 4, 1).data);
  }, Array.from(bytes));

test("Compress RGB images with an ICC profile without shifting colors", async (t) => {
  const p = await open(t, "kompres-pdf");
  // A Display P3 canvas also embeds a profile in the JPEG itself.
  const url = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 2600;
    c.height = 1800;
    const x = c.getContext("2d", { colorSpace: "display-p3" });
    for (let i = 0; i < 9000; i++) {
      x.fillStyle = `hsl(${(i * 37) % 360} 70% ${(i * 13) % 100}%)`;
      x.fillRect((i * 71) % 2600, (i * 53) % 1800, 60, 40);
    }
    ["red", "lime", "blue", "orange"].forEach((color, i) => {
      x.fillStyle = color;
      x.fillRect(i * 650, 0, 650, 200);
    });
    return c.toDataURL("image/jpeg", 0.97);
  });
  const doc = await PDFDocument.create();
  const image = await doc.embedJpg(url);
  doc.addPage([600, 420]).drawImage(image, { width: 600, height: 420 });
  await doc.flush();
  const profile = doc.context.register(
    doc.context.stream(new Uint8Array(128), { N: 3 }),
  );
  const original = doc.context.lookup(image.ref);
  original.dict.set(
    key("ColorSpace"),
    doc.context.obj([key("ICCBased"), profile]),
  );
  const source = input(await doc.save(), "icc.pdf");
  await add(p, [source]);
  await p.locator("[value=maximum]").check();
  const bytes = await run(p);
  assert.ok(bytes.length < source.buffer.length / 2);
  const result = findImage(await PDFDocument.load(bytes));
  assert.equal(
    result.dict.lookup(key("ColorSpace")).lookup(0),
    key("ICCBased"),
  );
  const expected = await samplePixels(p, original.getContents());
  const actual = await samplePixels(p, result.getContents());
  for (const [i, value] of expected.entries())
    assert.ok(
      Math.abs(value - actual[i]) <= 6,
      "expected " + expected + ", got " + actual,
    );
});

test("Compress grayscale images with an ICC profile", async (t) => {
  const p = await open(t, "kompres-pdf");
  const doc = await PDFDocument.create();
  const width = 1800,
    height = 1200;
  // Seeded noise keeps the source as hard to deflate as a real scan.
  let seed = 1;
  const pixels = new Uint8Array(width * height).map((_, i) => {
    seed = (seed * 48271) % 2147483647;
    return 120 + 80 * Math.sin((i % width) / 40) + (seed % 13);
  });
  const profile = doc.context.register(
    doc.context.stream(new Uint8Array(128), { N: 1 }),
  );
  const image = doc.context.register(
    doc.context.flateStream(pixels, {
      Type: "XObject",
      Subtype: "Image",
      Width: width,
      Height: height,
      BitsPerComponent: 8,
      ColorSpace: [key("ICCBased"), profile],
    }),
  );
  doc.addPage([600, 400]).node.newXObject("Scan", image);
  const source = input(await doc.save(), "abu.pdf");
  await add(p, [source]);
  await p.locator("[value=maximum]").check();
  const bytes = await run(p);
  assert.ok(bytes.length < source.buffer.length / 2);
  // The new JPEG has three channels, so a one-channel profile no longer applies.
  assert.equal(
    findImage(await PDFDocument.load(bytes)).dict.get(key("ColorSpace")),
    key("DeviceRGB"),
  );
});

test("Reject PDFs with editing restrictions when they are selected", async (t) => {
  for (const route of ["pisah-pdf", "kompres-pdf", "tanda-tangan"]) {
    const p = await open(t, route);
    await add(p, [restricted()]);
    assert.match(
      await p.getByRole("alert").innerText(),
      /terkunci\.pdf dilindungi dari perubahan/,
    );
    assert.ok(await p.locator(".drop").isVisible());
  }
  const doc = await PDFDocument.create();
  doc.addPage();
  const merge = await open(t, "gabung-pdf");
  await add(merge, [input(await doc.save(), "biasa.pdf"), restricted()]);
  assert.match(await merge.getByRole("alert").innerText(), /terkunci\.pdf/);
  assert.deepEqual(await merge.locator("article strong").allTextContents(), [
    "biasa.pdf",
  ]);
  const images = await open(t, "pdf-ke-gambar");
  await add(images, [restricted()]);
  assert.equal((await run(images)).subarray(0, 3).toString("hex"), "ffd8ff");
});

test("Render Chinese text when the font is not embedded", async (t) => {
  const p = await open(t, "pdf-ke-gambar");
  const maps = [];
  p.on("response", (r) => {
    if (r.url().includes("/cmaps/")) maps.push(r.url().split("/").pop());
  });
  const content = "BT /F1 80 Tf 40 200 Td <4F60597D> Tj ET";
  await add(p, [
    input(
      rawPdf([
        "<</Type/Catalog/Pages 2 0 R>>",
        "<</Type/Pages/Kids[3 0 R]/Count 1>>",
        "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        `<</Length ${content.length}>>stream\n${content}\nendstream`,
        "<</Type/Font/Subtype/Type0/BaseFont/STSong-Light/Encoding/UniGB-UCS2-H/DescendantFonts[6 0 R]>>",
        "<</Type/Font/Subtype/CIDFontType0/BaseFont/STSong-Light/CIDSystemInfo<</Registry(Adobe)/Ordering(GB1)/Supplement 4>>/FontDescriptor 7 0 R>>",
        "<</Type/FontDescriptor/FontName/STSong-Light/Flags 6/FontBBox[-25 -254 1000 880]/ItalicAngle 0/Ascent 880/Descent -120/CapHeight 880/StemV 93>>",
      ]),
      "mandarin.pdf",
    ),
  ]);
  const jpg = await run(p);
  const dark = await p.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    return ctx
      .getImageData(0, 0, bitmap.width, bitmap.height)
      .data.filter((v, i) => i % 4 === 0 && v < 128).length;
  }, Array.from(jpg));
  assert.ok(maps.includes("UniGB-UCS2-H.bcmap"));
  assert.ok(dark > 500, "dark pixels: " + dark);
});
