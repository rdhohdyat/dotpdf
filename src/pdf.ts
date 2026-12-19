import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument } from "pdf-lib";
GlobalWorkerOptions.workerSrc = worker;
export type Source = {
  file: File;
  pdf?: PDFDocumentProxy;
  thumb: string;
  count: number;
  rotation: number;
};
export type Ink = {
  url: string;
  x: number;
  y: number;
  w: number;
  page: number;
};
export type Settings = {
  format: string;
  quality: number;
  paper: string;
  orientation: string;
  margin: number;
  mode: string;
  scale: number;
};
export async function render(pdf: PDFDocumentProxy, n: number, width: number) {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({
    scale: Math.min(
      width / base.width,
      4096 / Math.max(base.height, base.width),
    ),
  });
  const c = document.createElement("canvas");
  c.width = viewport.width;
  c.height = viewport.height;
  await page.render({ canvasContext: c.getContext("2d")!, viewport }).promise;
  return c;
}
export async function read(file: File, image: boolean): Promise<Source> {
  if (image) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
      throw Error();
    const bitmap = await createImageBitmap(file);
    bitmap.close();
    return { file, count: 1, rotation: 0, thumb: URL.createObjectURL(file) };
  }
  const pdf = await getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
  }).promise;
  try {
    return {
      file,
      pdf,
      count: pdf.numPages,
      rotation: 0,
      thumb: (await render(pdf, 1, 480)).toDataURL(),
    };
  } catch (e) {
    await pdf.destroy();
    throw e;
  }
}
export function release(s: Source) {
  if (s.pdf) void s.pdf.destroy();
  else URL.revokeObjectURL(s.thumb);
}
export function ranges(input: string, total: number) {
  const result: number[][] = [];
  for (const part of input.split(",")) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) return [];
    const a = Number(match[1]),
      b = Number(match[2] ?? a);
    if (a < 1 || b < a || b > total) return [];
    result.push(Array.from({ length: b - a + 1 }, (_, i) => i + a));
  }
  const pages = result.flat();
  return pages.length === new Set(pages).size ? result : [];
}
export type Output = { blob: Blob; name: string; count: number };
export async function processFiles(
  id: number,
  items: Source[],
  settings: Settings,
  groups: number[][],
  ink: Ink[],
  name: string,
  signal: AbortSignal,
): Promise<Output> {
  const first = items[0],
    doc = await PDFDocument.create();
  const files: Output[] = [];
  const save = async (pdf: PDFDocument, name: string) =>
    files.push({
      name: name + ".pdf",
      blob: new Blob([new Uint8Array(await pdf.save())], {
        type: "application/pdf",
      }),
      count: pdf.getPageCount(),
    });
  if (id === 0 || id === 1) {
    for (const s of items) {
      signal.throwIfAborted();
      const src = await PDFDocument.load(await s.file.arrayBuffer());
      const sets =
        id === 0
          ? [src.getPageIndices()]
          : settings.mode === "each"
            ? src.getPageIndices().map((n) => [n])
            : (settings.mode === "group" ? groups : [groups.flat()]).map((g) =>
                g.map((n) => n - 1),
              );
      for (const [i, set] of sets.entries()) {
        signal.throwIfAborted();
        const out = id === 0 ? doc : await PDFDocument.create();
        for (const p of await out.copyPages(src, set)) out.addPage(p);
        if (id === 1)
          await save(out, name + (sets.length > 1 ? "-" + (i + 1) : ""));
      }
    }
  } else if (id === 3) {
    for (const s of items) {
      signal.throwIfAborted();
      const img = await createImageBitmap(s.file);
      const c = document.createElement("canvas"),
        ctx = c.getContext("2d")!;
      c.width = s.rotation % 180 ? img.height : img.width;
      c.height = s.rotation % 180 ? img.width : img.height;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((s.rotation * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      img.close();
      const pic = await doc.embedJpg(c.toDataURL("image/jpeg", 0.95));
      const landscape =
        settings.orientation === "L" ||
        (settings.orientation === "auto" && pic.width > pic.height);
      const m = settings.margin;
      const [w, h] =
        settings.paper === "A4"
          ? landscape
            ? [842, 595]
            : [595, 842]
          : [pic.width + 2 * m, pic.height + 2 * m];
      const size = pic.scaleToFit(w - 2 * m, h - 2 * m);
      doc
        .addPage([w, h])
        .drawImage(pic, {
          ...size,
          x: (w - size.width) / 2,
          y: (h - size.height) / 2,
        });
    }
  } else if (id === 5) {
    const src = await PDFDocument.load(await first.file.arrayBuffer());
    for (const sig of ink) {
      const page = src.getPage(sig.page - 1),
        img = await src.embedPng(sig.url);
      const view = (await first.pdf!.getPage(sig.page)).getViewport({
        scale: 1,
      });
      const w = sig.w * view.width,
        h = (w * img.height) / img.width;
      const [x, y] = view.convertToPdfPoint(
        sig.x * view.width,
        sig.y * view.height + h,
      );
      page.drawImage(img, {
        x,
        y,
        width: w,
        height: h,
        rotate: page.getRotation(),
      });
    }
    await save(src, name);
  } else {
    for (const n of groups.flat()) {
      signal.throwIfAborted();
      const p = await first.pdf!.getPage(n),
        v = p.getViewport({ scale: 1 });
      const jpg = id === 2 || settings.format === "jpg";
      const canvas = await render(
        first.pdf!,
        n,
        id === 2 ? 600 + settings.quality * 10 : v.width * settings.scale,
      );
      const url = canvas.toDataURL(
        jpg ? "image/jpeg" : "image/png",
        settings.quality / 100,
      );
      if (id === 2) {
        const img = await doc.embedJpg(url);
        doc
          .addPage([v.width, v.height])
          .drawImage(img, { width: v.width, height: v.height });
      } else
        files.push({
          name: name + "-" + String(n).padStart(3, "0") + "." + settings.format,
          blob: await (await fetch(url)).blob(),
          count: 1,
        });
    }
  }
  if (doc.getPageCount()) await save(doc, name);
  signal.throwIfAborted();
  if (id === 2 && files[0].blob.size >= first.file.size)
    return { name: first.file.name, blob: first.file, count: first.count };
  if (files.length === 1) return files[0];
  const { default: Zip } = await import("jszip");
  const zip = new Zip();
  files.forEach((f) => zip.file(f.name, f.blob));
  return {
    name: name + ".zip",
    count: files.length,
    blob: await zip.generateAsync({ type: "blob" }),
  };
}
