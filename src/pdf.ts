import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
GlobalWorkerOptions.workerSrc = worker;
export const imageTypes = ["image/png", "image/jpeg", "image/webp"];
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
  aspect: number;
  // Normalized height divided by normalized width on this page.
  ratio: number;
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
    if (!imageTypes.includes(file.type)) throw Error();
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
    // Needed for Chinese, Japanese and Korean fonts that are not embedded.
    cMapUrl: new URL(import.meta.env.BASE_URL + "cmaps/", location.origin).href,
    cMapPacked: true,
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
// PDF.js opens files that only restrict editing, but pdf-lib cannot process them.
export async function isEncrypted(pdf: PDFDocumentProxy) {
  const { info } = await pdf.getMetadata();
  return !!(info as { EncryptFilterName?: string | null }).EncryptFilterName;
}
export function release(s: Source) {
  if (s.pdf) void s.pdf.destroy();
  else URL.revokeObjectURL(s.thumb);
}
export type Output = { blob: Blob; name: string; count: number };
