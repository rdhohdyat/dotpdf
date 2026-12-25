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

async function document(name, count) {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= count; i++) doc.addPage([300 + i, 400]);
  return {
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  };
}
const report = await document("laporan.pdf", 3);
const portrait = [595, 842],
  landscape = [842, 595];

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
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.goto(base + "/" + route);
  await page.waitForSelector(".drop");
  return page;
}
async function picture(page, name, width, height) {
  const mimeType = "image/" + name.split(".").pop().replace("jpg", "jpeg");
  const url = await page.evaluate(
    ([w, h, type]) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "teal";
      ctx.fillRect(0, 0, w, h);
      return c.toDataURL(type);
    },
    [width, height, mimeType],
  );
  return { name, mimeType, buffer: Buffer.from(url.split(",")[1], "base64") };
}
async function add(page, files) {
  await page.locator(".editor > input[type=file]").setInputFiles(files);
  await page.locator(".processing").waitFor({ state: "hidden" });
}
async function drop(page, target, files) {
  const data = await page.evaluateHandle(
    (files) => {
      const transfer = new DataTransfer();
      for (const { name, mimeType, bytes } of files)
        transfer.items.add(
          new File([new Uint8Array(bytes)], name, { type: mimeType }),
        );
      return transfer;
    },
    files.map((f) => ({
      ...f,
      buffer: undefined,
      bytes: Array.from(f.buffer),
    })),
  );
  await page.dispatchEvent(target, "drop", { dataTransfer: data });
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
const sizes = async (bytes) =>
  (await PDFDocument.load(bytes))
    .getPages()
    .map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
const pages = (p) => p.locator(".page-sorter .pick-tools strong").innerText();
const range = (p) => p.getByPlaceholder("1-3,5");

for (const width of [1280, 360])
  test("Merge PDFs and images in the chosen order at " + width, async (t) => {
    const p = await open(t, "gabung-pdf", width);
    const files = [
      report,
      await picture(p, "tinggi.jpg", 300, 500),
      await picture(p, "lebar.png", 500, 300),
      await picture(p, "foto.webp", 300, 400),
    ];
    await drop(p, ".drop", files.slice(0, 2));
    await drop(p, ".workspace", files.slice(2));
    assert.deepEqual(
      await p.locator("article strong").allTextContents(),
      files.map((f) => f.name),
    );
    // Move the landscape image to the front.
    await p.getByLabel("Majukan").nth(2).click();
    await p.getByLabel("Majukan").nth(1).click();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(await sizes(await run(p)), [
      landscape,
      [301, 400],
      [302, 400],
      [303, 400],
      portrait,
      portrait,
    ]);
  });

test("Merge accepts images only and names an unreadable image", async (t) => {
  const p = await open(t, "gabung-pdf");
  const a = await picture(p, "a.jpg", 300, 500);
  await add(p, [a, { ...a, name: "rusak.jpg", buffer: Buffer.from("x") }]);
  assert.match(await p.getByRole("alert").innerText(), /rusak\.jpg tidak bisa/);
  assert.ok(await p.locator("aside .primary").isDisabled());
  await add(p, [a]);
  assert.equal(await p.getByRole("alert").count(), 0);
  assert.equal(await p.locator(".pdf-name input").inputValue(), "a-gabung");
  assert.deepEqual(await sizes(await run(p)), [portrait, portrait]);
});

for (const width of [1280, 360])
  test("Split pages from a PDF with added files at " + width, async (t) => {
    const p = await open(t, "pisah-pdf", width);
    await add(p, [report]);
    await drop(p, ".workspace", [await picture(p, "lebar.png", 500, 300)]);
    assert.equal(await pages(p), "4 dari 4 halaman");
    assert.equal(await range(p).inputValue(), "1-4");
    // Keep an existing selection and add only the new pages to it.
    await range(p).fill("2");
    await add(p, [await document("lampiran.pdf", 2)]);
    assert.equal(await range(p).inputValue(), "2,5-6");
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await range(p).fill("2,4,6");
    assert.deepEqual(await sizes(await run(p)), [
      [302, 400],
      landscape,
      [302, 400],
    ]);
    await p.getByText("Edit lagi").click();
    await p.getByLabel("Mode").selectOption("group");
    const zip = await JSZip.loadAsync(await run(p));
    assert.equal(Object.keys(zip.files).length, 3);
  });

test("Start a split with images and keep pages after a failed or canceled addition", async (t) => {
  const p = await open(t, "pisah-pdf");
  const image = await picture(p, "a.jpg", 300, 500);
  await add(p, [image, report]);
  assert.equal(await pages(p), "4 dari 4 halaman");
  assert.equal(await p.locator(".pdf-name input").inputValue(), "a-pisah");
  await range(p).fill("1,3");
  await p.route("**/merge.worker-*.js", (route) => route.abort(), { times: 1 });
  await add(p, [image]);
  await p.getByRole("alert").waitFor();
  assert.equal(await range(p).inputValue(), "1,3");
  await p.route(
    "**/merge.worker-*.js",
    (route) =>
      new Promise((resolve) => setTimeout(resolve, 800))
        .then(() => route.continue())
        .catch(() => {}),
    { times: 1 },
  );
  await p.locator(".editor > input[type=file]").setInputFiles([image]);
  await p.getByText("Batal").click();
  assert.equal(await pages(p), "2 dari 4 halaman");
  assert.deepEqual(await sizes(await run(p)), [portrait, [302, 400]]);
});

test("Other PDF tools still reject images", async (t) => {
  const p = await open(t, "kompres-pdf");
  await add(p, [await picture(p, "a.jpg", 300, 500)]);
  assert.match(await p.getByRole("alert").innerText(), /a\.jpg tidak bisa/);
  assert.ok(await p.locator(".drop").isVisible());
});
