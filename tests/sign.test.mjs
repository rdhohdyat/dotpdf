import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { PDFDocument, degrees, PDFName } from "pdf-lib";
import { spawnSync } from "node:child_process";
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
    page.setCropBox(10, 20, 300, 460);
    page.drawText(name + " " + (i + 1));
  }
  return {
    name: name + ".pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  };
}
const sample = await fixture("Contoh", 5, 0);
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
  await page.goto(base + "/tanda-tangan");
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

async function setup(t, width) {
  const p = await open(t, width);
  await add(p, [sample]);
  await p.waitForSelector(".paper");
  return p;
}

async function image(p, ext) {
  const buffer = await p.evaluate((type) => {
    const c = document.createElement("canvas");
    c.width = 200;
    c.height = 80;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#193965";
    ctx.fillRect(0, 0, 200, 80);
    return c.toDataURL(type).split(",")[1];
  }, "image/" + ext);
  await p.getByText("Buat tanda tangan", { exact: true }).click();
  await p
    .locator("dialog input")
    .setInputFiles({
      name: "Paraf." + ext,
      mimeType: "image/" + ext,
      buffer: Buffer.from(buffer, "base64"),
    });
  await p.waitForSelector(".ink.active");
}

async function position(p) {
  return p.locator(".ink.active").evaluate((el) => {
    const box = el.parentElement.getBoundingClientRect(),
      stamp = el.getBoundingClientRect();
    return [
      (stamp.x - box.x) / box.width,
      (stamp.y - box.y) / box.height,
      stamp.width / box.width,
      stamp.height / box.height,
    ];
  });
}
function near(a, b, delta = 0.002) {
  for (let i = 0; i < 4; i++)
    assert.ok(Math.abs(a[i] - b[i]) < delta, JSON.stringify({ a, b }));
}
const poppler = spawnSync("pdftoppm", ["-v"]).status === 0;
function rendered(bytes, n) {
  const result = spawnSync(
    "pdftoppm",
    ["-r", "72", "-cropbox", "-f", String(n), "-singlefile", "-"],
    { input: bytes },
  );
  assert.equal(result.status, 0, result.stderr.toString());
  const header = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(
    result.stdout.toString("ascii", 0, 50),
  );
  const w = Number(header[1]),
    h = Number(header[2]);
  const pixels = result.stdout.subarray(header[0].length);
  let left = w,
    top = h,
    right = -1,
    bottom = -1;
  for (let i = 0; i < w * h; i++) {
    if (pixels[3 * i + 2] - pixels[3 * i] < 40) continue;
    const x = i % w,
      y = Math.floor(i / w);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return null;
  return [left / w, top / h, (right - left + 1) / w, (bottom - top + 1) / h];
}

test("PNG/JPG placement after zoom and rotation, drag, resize, repeated download", async (t) => {
  const p = await setup(t, 1440);
  const expected = [];
  for (let i = 0; i < 4; i++) {
    if (i) await p.getByLabel("Berikutnya").click();
    await p.getByAltText("Halaman " + (i + 1), { exact: true }).waitFor();
    await image(p, i % 2 ? "jpeg" : "png");
    if (!i) {
      for (const [selector, dx, dy] of [
        [".ink", 50, -50],
        [".ink span", 30, 0],
      ]) {
        const b = await p.locator(selector).boundingBox();
        await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await p.mouse.down();
        await p.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, {
          steps: 4,
        });
        await p.mouse.up();
      }
      const [x, y, w] = await position(p);
      assert.ok(x > 0.2 && y < 0.55 && w > 0.38);
    }
    await p.getByLabel("Kanan tanda tangan").click();
    const pos = await position(p);
    await p.getByLabel("Perbesar", { exact: true }).click();
    near(await position(p), pos);
    expected.push(pos);
    await p.getByLabel("Atur ulang").click();
  }
  await p.locator(".pdf-name input").fill("Surat.pdf.pdf");
  const bytes = await download(p, "Surat.pdf");
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 5);
  for (const [i, page] of doc.getPages().entries()) {
    assert.equal(page.getRotation().angle, (i % 4) * 90);
    assert.equal(
      page.node.Resources().lookup(PDFName.of("XObject"))?.keys().length ?? 0,
      i === 4 ? 0 : 1,
    );
    if (poppler) {
      const box = rendered(bytes, i + 1);
      if (i === 4) assert.equal(box, null);
      else near(box, expected[i], 0.008);
    }
  }
  t.diagnostic(
    poppler
      ? "Compared all pages using Poppler"
      : "Install pdftoppm to also check rendered coordinates",
  );
  const [again] = await Promise.all([
    p.waitForEvent("download"),
    p.locator("a[download]").click(),
  ]);
  assert.deepEqual(await readFile(await again.path()), bytes);
  await p.getByText("Edit lagi").click();
  await p.waitForSelector(".ink");
  near(await position(p), expected[0]);
  await p.getByText("Ganti file").click();
  await add(p, [sample]);
  assert.ok(await p.locator("aside .primary").isDisabled());
});

async function stroke(p, touch) {
  const c = p.locator("canvas");
  const b = await c.boundingBox();
  const x = b.x + 40,
    y = b.y + 40;
  if (touch) {
    const session = await p.context().newCDPSession(p);
    for (const [type, dx, dy] of [
      ["touchStart", 0, 0],
      ["touchMove", 45, 27],
      ["touchMove", 110, 0],
      ["touchEnd", 0, 0],
    ]) {
      // Keep the final contact still so Chromium does not interpret a fast stroke as a fling.
      if (type === "touchEnd")
        await new Promise((resolve) => setTimeout(resolve, 180));
      await session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y: y + dy }],
      });
    }
    await p.locator(".draw-actions .primary:enabled").waitFor();
    await session.detach();
  } else {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 55, y + 30, { steps: 6 });
    await p.mouse.move(x + 110, y, { steps: 6 });
    await p.mouse.up();
  }
}

test("Touch drawing, color, clearing, multiple signatures, cancellation and reset", async (t) => {
  const p = await setup(t, 360);
  await p.getByText("Buat tanda tangan").tap();
  const use = p.getByRole("button", { name: "Gunakan" });
  assert.ok(await use.isDisabled());
  await stroke(p, true);
  await p.getByText("Bersihkan").tap();
  await p.locator(".draw-actions .primary:disabled").waitFor();
  assert.ok(await use.isDisabled());
  await stroke(p, true);
  await p.getByLabel("Biru").tap();
  await p.locator('[aria-label="Biru"][aria-pressed="true"]').waitFor();
  await use.tap();
  await p.waitForSelector(".ink.active");
  const pos = await position(p);
  await p.getByLabel("Atas tanda tangan").click();
  assert.ok((await position(p))[1] < pos[1]);
  await p.getByLabel("Salin tanda tangan 1 ke halaman 1").click();
  assert.equal(await p.locator(".sample").count(), 2);
  await p.getByLabel("Hapus tanda tangan 2").click();
  await p.route(
    "**/sign.worker-*.js",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue().catch(() => {});
    },
    { times: 1 },
  );
  await p.locator("aside .primary").tap();
  await p.getByText("Batal").tap();
  await p.locator(".processing").waitFor({ state: "hidden" });
  assert.equal(await p.locator(".sample").count(), 1);
  const bytes = await download(p, "Contoh-ttd.pdf");
  if (poppler)
    near(rendered(bytes, 1), [pos[0], pos[1] - 0.01, pos[2], pos[3]], 0.012);
  await p.getByText("Proses file lain").tap();
  await p.waitForSelector(".drop");
  await add(p, [sample]);
  await p.waitForSelector(".paper");
  assert.equal(await p.locator(".ink").count(), 0);
});

test("Invalid image, mouse drawing, responsive layout and delete", async (t) => {
  const p = await setup(t, 1366);
  await p.getByText("Buat tanda tangan").click();
  await p
    .locator("dialog input")
    .setInputFiles({
      name: "bad.png",
      mimeType: "image/png",
      buffer: Buffer.from("invalid"),
    });
  await p.getByRole("alert").waitFor();
  await p.getByLabel("Merah").click();
  await stroke(p, false);
  await p.getByRole("button", { name: "Gunakan" }).click();
  const pos = await position(p);
  for (const width of [1366, 768, 390, 360]) {
    await p.setViewportSize({ width, height: 820 });
    near(await position(p), pos);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "width " + width,
    );
  }
  await p.getByLabel("Berikutnya").click();
  await p.getByAltText("Halaman 2", { exact: true }).waitFor();
  await p.getByLabel("Salin tanda tangan 1 ke halaman 2").click();
  const copied = await position(p);
  assert.ok(
    Math.abs(
      ((copied[3] / copied[2]) * 300) / 460 - ((pos[3] / pos[2]) * 460) / 300,
    ) < 0.005,
  );
  await p.getByLabel("Hapus tanda tangan 2").click();
  await p.getByLabel("Hapus tanda tangan 1").click();
  assert.ok(await p.locator("aside .primary").isDisabled());
});
