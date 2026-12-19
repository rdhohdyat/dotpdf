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
  dimensions?: import("./imageLayout").Dimensions;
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
  mode: import("./split").Mode;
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
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return {
      file,
      dimensions,
      count: 1,
      rotation: 0,
      thumb: URL.createObjectURL(file),
    };
  }
  const task = getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
  });
  try {
    const pdf = await task.promise;
    return {
      file,
      pdf,
      count: pdf.numPages,
      rotation: 0,
      thumb: (await render(pdf, 1, 480)).toDataURL(),
    };
  } catch (e) {
    await task.destroy();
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
  if (id === 5) {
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
      const jpg = settings.format === "jpg";
      const canvas = await render(first.pdf!, n, v.width * settings.scale);
      const url = canvas.toDataURL(
        jpg ? "image/jpeg" : "image/png",
        settings.quality / 100,
      );
      files.push({
        name: name + "-" + String(n).padStart(3, "0") + "." + settings.format,
        blob: await (await fetch(url)).blob(),
        count: 1,
      });
    }
  }
  if (doc.getPageCount()) await save(doc, name);
  signal.throwIfAborted();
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
