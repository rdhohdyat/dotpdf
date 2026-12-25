import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright-core";
import { PDFDocument, PDFName } from "pdf-lib";
import JSZip from "jszip";
import { preview } from "vite";

const routes = [
  "gabung-pdf",
  "pisah-pdf",
  "kompres-pdf",
  "gambar-ke-pdf",
  "pdf-ke-gambar",
  "tanda-tangan",
];
let server, base;
before(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  base = "http://127.0.0.1:" + server.httpServer.address().port;
});
after(() => server?.httpServer.close());

const doc = await PDFDocument.create();
for (let i = 1; i <= 3; i++)
  doc.addPage([300 + i, 440]).drawText("DotPDF QA " + i, { x: 30, y: 390 });
const pdf = {
  name: "dokumen-" + "x".repeat(110) + ".pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from(await doc.save({ useObjectStreams: false })),
};

const second = await PDFDocument.create();
second.addPage([412, 500]);
const extra = {
  ...pdf,
  name: "second.pdf",
  buffer: Buffer.from(await second.save()),
};
async function png(p) {
  const data = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 100;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "blue";
    ctx.fillRect(5, 20, 200, 25);
    return c.toDataURL();
  });
  return {
    name: "paraf.png",
    mimeType: "image/png",
    buffer: Buffer.from(data.split(",")[1], "base64"),
  };
}
async function layout(p, stage) {
  await p.evaluate(() => document.fonts.ready);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    stage + " overflows",
  );
}
async function verify(bytes, id) {
  if (id === 4) {
    const archive = await JSZip.loadAsync(bytes);
    assert.deepEqual(Object.keys(archive.files), [
      "halaman-001.jpg",
      "halaman-002.jpg",
      "halaman-003.jpg",
    ]);
    return;
  }
  const result = await PDFDocument.load(bytes);
  assert.equal(result.getPageCount(), [4, 2, 3, 1, 0, 3][id]);
  if (id === 0) assert.equal(result.getPage(0).getWidth(), 412);
  if (id === 1) assert.equal(result.getPage(1).getWidth(), 303);
  if (id === 5)
    assert.equal(
      result.getPage(0).node.Resources().lookup(PDFName.of("XObject")).keys()
        .length,
      1,
    );
}
async function flow(t, browser, width, id) {
  const touch = width < 600;
  const p = await browser.newPage({
    viewport: { width, height: 860 },
    isMobile: touch,
    hasTouch: touch,
  });
  p.setDefaultTimeout(8000);
  const problems = [];
  p.on("pageerror", (e) => problems.push(e.message));
  p.on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      (r.method() !== "GET" ||
        !r.url().startsWith(base + "/") ||
        r.url().includes("?") ||
        r.url().includes("dokumen-"))
    )
      problems.push(r.url());
  });
  t.after(async () => {
    await p.close();
    assert.deepEqual(problems, []);
  });
  const press = (locator) => (touch ? locator.tap() : locator.click());
  const route = "/" + routes[id];
  await p.goto(base + route);
  await p.waitForSelector(".drop");
  await layout(p, "upload");
  const image = await png(p);
  const input = p.locator(".editor > input[type=file]");
  const files = id === 3 ? [image] : id === 0 ? [pdf, extra] : [pdf];
  if (id === 0) {
    await input.setInputFiles([
      ...files,
      { ...pdf, name: "empty.pdf", buffer: Buffer.alloc(0) },
      { ...pdf, name: "broken.pdf", buffer: Buffer.from("invalid") },
    ]);
    const error = await p.getByRole("alert").innerText();
    assert.match(error, /empty.pdf/);
    assert.match(error, /broken.pdf/);
    await p.getByLabel("Majukan").last().press("Enter");
  } else await input.setInputFiles(files);
  await p.waitForSelector(".workspace");
  if (id === 3) await p.getByLabel("Ukuran kertas").selectOption("original");
  if (id === 1) await p.getByPlaceholder("1-3,5").fill("1,3");
  if (id === 5) {
    await press(p.getByRole("button", { name: "Buat tanda tangan" }));
    await p.locator("dialog input").setInputFiles(image);
    await p.waitForSelector(".ink");
  }
  await layout(p, "workspace");
  const action = p.locator("aside .primary");
  await press(action);
  const link = p.locator("a[download]");
  await link.waitFor();
  await layout(p, "result");
  const download = async () => {
    const [file] = await Promise.all([p.waitForEvent("download"), press(link)]);
    return readFile(await file.path());
  };
  const bytes = await download();
  await verify(bytes, id);
  assert.deepEqual(await download(), bytes);
  await press(p.getByText("Edit lagi", { exact: true }));
  await action.waitFor();
  if (id === 3)
    assert.equal(await p.getByLabel("Ukuran kertas").inputValue(), "original");
  assert.ok(await action.isEnabled());
  await press(action);
  await link.waitFor();
  await press(p.getByText("Proses file lain", { exact: true }));
  await p.waitForSelector(".drop");
  const storage = await p.evaluate(async () => ({
    keys: Object.keys(localStorage),
    theme: localStorage.theme,
    session: sessionStorage.length,
    cookie: document.cookie,
    databases: indexedDB.databases ? (await indexedDB.databases()).length : 0,
    caches: (await caches.keys()).length,
  }));
  assert.deepEqual(storage, {
    keys: ["theme"],
    theme: "light",
    session: 0,
    cookie: "",
    databases: 0,
    caches: 0,
  });
  await input.setInputFiles(files);
  await p.waitForSelector(".workspace");
  if (id === 3)
    assert.equal(await p.getByLabel("Ukuran kertas").inputValue(), "A4");
  p.once("dialog", (dialog) => dialog.accept());
  await p.reload();
  await p.waitForSelector(".drop");
  assert.equal(new URL(p.url()).pathname, route);
  assert.equal(await p.locator(".workspace").count(), 0);
}
async function navigation(t, browser) {
  const p = await browser.newPage({
    viewport: { width: 390, height: 820 },
    isMobile: true,
    hasTouch: true,
  });
  t.after(() => p.close());
  p.setDefaultTimeout(6000);
  await p.goto(base);
  await p.waitForSelector(".cards");
  await p.getByLabel("Ubah tema").tap();
  await p.waitForSelector("html.dark");
  const descriptions = new Set();
  for (const route of routes) {
    const menu = p.getByLabel("Menu", { exact: true });
    await menu.tap();
    await p.locator(".dropdown").waitFor();
    await p.keyboard.press("Escape");
    await p.locator(".dropdown").waitFor({ state: "hidden" });
    await menu.tap();
    await p.locator('.dropdown a[href="/' + route + '"]').tap();
    await p.waitForSelector(".drop");
    assert.equal(new URL(p.url()).pathname, "/" + route);
    descriptions.add(
      await p.locator('meta[name="description"]').getAttribute("content"),
    );
    for (const width of [360, 390, 768, 1366, 1440]) {
      await p.setViewportSize({ width, height: 820 });
      await layout(p, route);
    }
    await p.setViewportSize({ width: 390, height: 820 });
    await p.locator(".back").tap();
    await p.waitForSelector(".cards");
  }
  assert.equal(descriptions.size, 6);
  await p.reload();
  await p.waitForSelector("html.dark");
  await p.locator('.card[href="/pisah-pdf"]').tap();
  await p.locator("input[type=file]").setInputFiles(pdf);
  await p.waitForSelector(".workspace");
  p.once("dialog", (d) => d.dismiss());
  await p.locator(".back").tap();
  await p.waitForSelector(".workspace");
  p.once("dialog", (d) => d.accept());
  await p.locator(".back").tap();
  await p.waitForSelector(".cards");
}
const targets = [
  [chromium, 1366],
  [chromium, 360],
];
if (process.env.QA_ALL) targets.push([firefox, 1440], [webkit, 390]);
test("Production flows", { concurrency: 2 }, async (t) => {
  await Promise.all(
    targets.map(([engine, width]) =>
      t.test(engine.name() + " " + width, async (t) => {
        const browser = await engine.launch(
          engine === chromium ? { channel: "chrome" } : {},
        );
        t.after(() => browser.close());
        t.diagnostic(browser.version());
        if (width === 360)
          await t.test("Menu, routes, theme and unsaved work", (t) =>
            navigation(t, browser),
          );
        for (const [id, name] of routes.entries())
          await t.test(name, (t) => flow(t, browser, width, id));
      }),
    ),
  );
});
