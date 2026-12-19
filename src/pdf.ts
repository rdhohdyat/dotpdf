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
export type Output = { blob: Blob; name: string; count: number };
export async function signPdf(
  first: Source,
  ink: Ink[],
  name: string,
  signal: AbortSignal,
): Promise<Output> {
  const src = await PDFDocument.load(await first.file.arrayBuffer());
  for (const sig of ink) {
    signal.throwIfAborted();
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

  signal.throwIfAborted();
  return {
    name: name + ".pdf",
    count: src.getPageCount(),
    blob: new Blob([new Uint8Array(await src.save())], {
      type: "application/pdf",
    }),
  };
}
