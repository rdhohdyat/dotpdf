import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument, degrees } from "pdf-lib";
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
const proposal = await fixture("Proposal", 4, 1),
  budget = await fixture("Anggaran", 2, 5),
  appendix = await fixture("Lampiran", 3, 7);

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
  await page.goto(base + "/gabung-pdf");
  await page.waitForSelector(".drop");
  return page;
}
async function add(page, files) {
  await page.locator("input[type=file]").setInputFiles(files);
  await page.locator(".processing").waitFor({ state: "hidden" });
}

for (const width of [1440, 360])
  test(
    "Merge, verify all nine pages and edit again at " + width + "px",
    async (t) => {
      const p = await open(t, width);
      const row = p.locator("article");
      await add(p, [proposal, budget, appendix]);
      assert.deepEqual(await p.locator(".stats span").allTextContents(), [
        "3",
        "9",
      ]);
      if (width === 1440) {
        await row.nth(2).dragTo(row.first());
      } else {
        const touch = await p.context().newCDPSession(p);
        const start = await row.last().locator(".grip").boundingBox(),
          end = await row.first().boundingBox();
        for (const [type, y] of [
          ["touchStart", start.y + 18],
          ["touchMove", end.y + 30],
          ["touchEnd", 0],
        ]) {
          await touch.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: y ? [{ x: start.x + 15, y }] : [],
          });
        }
      }
      const expected = ["Lampiran.pdf", "Proposal.pdf", "Anggaran.pdf"];
      await p.waitForFunction(
        () =>
          document.querySelector("article strong")?.textContent ===
          "Lampiran.pdf",
      );
      assert.deepEqual(await row.locator("strong").allTextContents(), expected);
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      const field = p.locator(".pdf-name input");
      await field.fill("Final.pdf.pdf");
      await p.locator("aside .primary").click();
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        p.locator("[download]").click(),
      ]);
      assert.equal(download.suggestedFilename(), "Final.pdf");
      const bytes = await readFile(await download.path());
      const merged = await PDFDocument.load(bytes);
      assert.equal(merged.getPageCount(), 9);
      const order = [7, 8, 9, 1, 2, 3, 4, 5, 6];
      for (const [i, page] of merged.getPages().entries()) {
        const n = order[i];
        assert.deepEqual(page.getSize(), { width: 320 + n, height: 500 + n });
        assert.equal(page.getRotation().angle, (n % 4) * 90);
      }
      // Read the exported file with a separate PDF parser in the browser.
      await p.route("**/node_modules/pdfjs-dist/build/*.mjs", (route) =>
        route.fulfill({
          path: new URL(route.request().url()).pathname.slice(1),
          contentType: "text/javascript",
        }),
      );
      const text = await p.evaluate(async (data) => {
        const { getDocument, GlobalWorkerOptions } =
          await import("/node_modules/pdfjs-dist/build/pdf.mjs");
        GlobalWorkerOptions.workerSrc =
          "/node_modules/pdfjs-dist/build/pdf.worker.mjs";
        const doc = await getDocument({ data: new Uint8Array(data) }).promise;
        const labels = [];
        for (let n = 1; n <= doc.numPages; n++)
          labels.push(
            (await (await doc.getPage(n)).getTextContent()).items[0].str,
          );
        await doc.destroy();
        return labels;
      }, Array.from(bytes));
      assert.deepEqual(text, [
        "Lampiran 1",
        "Lampiran 2",
        "Lampiran 3",
        "Proposal 1",
        "Proposal 2",
        "Proposal 3",
        "Proposal 4",
        "Anggaran 1",
        "Anggaran 2",
      ]);
      await p.getByText("Edit lagi").click();
      assert.deepEqual(await row.locator("strong").allTextContents(), expected);
      assert.equal(await field.inputValue(), "Final");
    },
  );

test("Invalid files, minimum count, reorder, delete and reset", async (t) => {
  const p = await open(t, 390);
  await add(p, [
    proposal,
    { ...budget, name: "empty.pdf", buffer: Buffer.alloc(0) },
    { ...budget, name: "broken.pdf", buffer: Buffer.from("broken") },
  ]);
  const alert = await p.getByRole("alert").textContent();
  assert.match(alert, /empty.pdf/);
  assert.match(alert, /broken.pdf/);
  const action = p.locator("aside .primary");
  assert.ok(await action.isDisabled());
  await add(p, [budget]);
  await p.getByLabel("Majukan").last().press("Enter");
  assert.equal(
    await p.locator("article strong").first().textContent(),
    "Anggaran.pdf",
  );
  await p.getByLabel("Hapus").first().click();
  assert.ok(await action.isDisabled());
  await add(p, [appendix]);
  await p.locator(".pdf-name input").fill(".pdf");
  assert.ok(await action.isDisabled());
  await p.locator(".pdf-name input").fill("Hasil");
  await action.click();
  await p.getByText("Proses file lain").click();
  await p.waitForSelector(".drop");
  assert.equal(await p.locator("article").count(), 0);
});

test("Cancel the merge worker and retry without losing files", async (t) => {
  const p = await open(t, 1280);
  await add(p, [proposal, budget]);
  await p.route("**/merge.worker-*.js", (route) => route.abort(), { times: 1 });
  const action = p.locator("aside .primary");
  await action.click();
  await p.getByRole("alert").waitFor();
  await p.route(
    "**/merge.worker-*.js",
    (route) =>
      new Promise((resolve) => setTimeout(resolve, 800))
        .then(() => route.continue())
        .catch(() => {}),
    { times: 1 },
  );
  await action.click();
  await p.getByText("Batal").click();
  assert.equal(await p.locator("article").count(), 2);
  await action.click();
  await p.waitForSelector("[download]");
});
