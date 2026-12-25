import { before, after, test } from "node:test";
import assert from "node:assert/strict";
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

async function fixture(count) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < count; i++) doc.addPage([301 + i, 420]).drawText("Tes");
  return {
    name: "laporan.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  };
}

// The system menu cannot open in a test, so record what the page hands to it.
function fakeShare(mode) {
  if (mode === "missing") {
    delete Navigator.prototype.share;
    delete Navigator.prototype.canShare;
    return;
  }
  window.shared = [];
  // Keep the browser's own canShare, which knows the allowed file types.
  if (mode === "refused") navigator.canShare = () => false;
  navigator.share = async ({ files }) => {
    window.shared.push(
      await Promise.all(
        files.map(async (f) => ({
          name: f.name,
          type: f.type,
          active: navigator.userActivation.isActive,
          bytes: Array.from(new Uint8Array(await f.arrayBuffer())),
        })),
      ),
    );
    if (window.reject) throw new DOMException("", window.reject);
  };
}

async function open(t, route, pages, mode = "ok", width = 1280) {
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
  await page.addInitScript(fakeShare, mode);
  await page.goto(base + "/" + route);
  await page.waitForSelector(".drop");
  await page
    .locator(".editor > input[type=file]")
    .setInputFiles(await fixture(pages));
  await page.locator(".processing").waitFor({ state: "hidden" });
  return page;
}
async function process(page) {
  await page.locator("aside .primary").click();
  await page.waitForSelector("a[download]");
}
const button = (p) => p.getByRole("button", { name: /Bagikan ke WhatsApp/ });
async function share(p) {
  await button(p).click();
  await p.waitForFunction(() => window.shared.length);
  await p.waitForFunction(
    () => !document.querySelector(".share button").disabled,
  );
  return p.evaluate(() => window.shared.pop());
}
const widths = async (file) =>
  (await PDFDocument.load(Uint8Array.from(file.bytes)))
    .getPages()
    .map((p) => p.getWidth() - 300);

for (const width of [1280, 360])
  test("Share one PDF at " + width, async (t) => {
    const p = await open(t, "pisah-pdf", 3, "ok", width);
    await p.getByPlaceholder("1-3,5").fill("1,3");
    await process(p);
    const files = await share(p);
    assert.equal(files.length, 1);
    assert.equal(files[0].name, "laporan-pisah.pdf");
    assert.equal(files[0].type, "application/pdf");
    assert.ok(files[0].active);
    assert.deepEqual(await widths(files[0]), [1, 3]);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  });

test("Share the files inside an archive instead of the ZIP", async (t) => {
  const p = await open(t, "pisah-pdf", 3);
  await p.getByLabel("Mode").selectOption("each");
  await process(p);
  const files = await share(p);
  assert.deepEqual(
    files.map((f) => f.name),
    ["laporan-pisah-1.pdf", "laporan-pisah-2.pdf", "laporan-pisah-3.pdf"],
  );
  assert.deepEqual(await Promise.all(files.map(widths)), [[1], [2], [3]]);

  const images = await open(t, "pdf-ke-gambar", 2);
  await process(images);
  assert.deepEqual(
    (await share(images)).map((f) => [f.name, f.type]),
    [
      ["halaman-001.jpg", "image/jpeg"],
      ["halaman-002.jpg", "image/jpeg"],
    ],
  );
});

test("Closing the menu is silent and a failure can be retried", async (t) => {
  const p = await open(t, "kompres-pdf", 1);
  await process(p);
  await p.evaluate(() => (window.reject = "AbortError"));
  await share(p);
  assert.equal(await p.locator(".share [role=alert]").count(), 0);
  await p.evaluate(() => (window.reject = "NotAllowedError"));
  await share(p);
  assert.match(
    await p.locator(".share [role=alert]").innerText(),
    /gagal dibagikan/,
  );
  await p.evaluate(() => (window.reject = ""));
  await share(p);
  assert.equal(await p.locator(".share [role=alert]").count(), 0);
});

test("Explain what to do when files cannot be shared", async (t) => {
  for (const mode of ["missing", "refused"]) {
    const p = await open(t, "kompres-pdf", 1, mode);
    await process(p);
    await p.getByText("Browser ini belum bisa membagikan file.").waitFor();
    assert.equal(await button(p).count(), 0);
  }
  const many = await open(t, "pisah-pdf", 11);
  await many.getByLabel("Mode").selectOption("each");
  await process(many);
  await many.getByText("Maksimal 10 file sekali berbagi.").waitFor();
  assert.equal(await button(many).count(), 0);
});
