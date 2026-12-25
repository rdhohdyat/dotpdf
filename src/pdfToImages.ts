import type { PDFPageProxy, PDFDocumentProxy } from "pdfjs-dist";
import type { Output, Settings } from "./pdf";

export function imageName(name: string) {
  return name
    .trim()
    .replace(/(?:\.(?:jpe?g|png|zip|pdf))+$/i, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/[. ]+$/, "");
}

export function imageSize(page: PDFPageProxy, scale: number) {
  const base = page.getViewport({ scale });
  const factor = Math.min(
    1,
    8192 / Math.max(base.width, base.height),
    Math.sqrt(16_000_000 / (base.width * base.height)),
  );
  const viewport =
    factor === 1 ? base : page.getViewport({ scale: scale * factor });
  const pixels = factor === 1 ? Math.round : Math.floor;
  return {
    viewport,
    width: Math.max(1, pixels(viewport.width)),
    height: Math.max(1, pixels(viewport.height)),
    limited: factor < 1,
  };
}

async function encode(
  page: PDFPageProxy,
  settings: Settings,
  signal: AbortSignal,
) {
  const { viewport, width, height } = imageSize(page, settings.scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const canvasContext = canvas.getContext("2d", { alpha: false });
    if (!canvasContext) throw Error();
    const task = page.render({ canvasContext, viewport, background: "#fff" });
    const cancel = () => task.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await task.promise;
    } finally {
      signal.removeEventListener("abort", cancel);
    }
    signal.throwIfAborted();
    const type = settings.format === "jpg" ? "image/jpeg" : "image/png";
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob?.type === type ? resolve(blob) : reject(Error())),
        type,
        settings.quality / 100,
      );
    });
  } finally {
    canvas.width = canvas.height = 0;
    page.cleanup();
  }
}

function archive(files: { name: string; blob: Blob }[], signal: AbortSignal) {
  return new Promise<Blob>((resolve, reject) => {
    const worker = new Worker(new URL("./archive.worker.ts", import.meta.url), {
      type: "module",
    });
    function stop() {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
    }
    function cancel() {
      stop();
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = () => {
      stop();
      reject(Error());
    };
    worker.onmessage = ({ data }: MessageEvent<Blob | null>) => {
      stop();
      if (data) resolve(data);
      else reject(Error());
    };
    worker.postMessage(files);
  });
}

export async function pdfToImages(
  pdf: PDFDocumentProxy,
  pages: number[],
  settings: Settings,
  name: string,
  signal: AbortSignal,
  progress: (text: string) => void,
): Promise<Output> {
  const files = [];
  const count = pages.length;
  for (const n of pages) {
    signal.throwIfAborted();
    progress(
      "Mengubah halaman " +
        n +
        " (" +
        (files.length + 1) +
        " dari " +
        count +
        ")…",
    );
    try {
      const page = await pdf.getPage(n);
      signal.throwIfAborted();
      const blob = await encode(page, settings, signal);
      signal.throwIfAborted();
      if (count === 1)
        return { blob, name: name + "." + settings.format, count };
      files.push({
        name: "halaman-" + String(n).padStart(3, "0") + "." + settings.format,
        blob,
      });
    } catch {
      signal.throwIfAborted();
      throw Error(
        "Halaman " +
          n +
          " gagal diubah. Coba resolusi yang lebih rendah atau pilih halaman lain.",
      );
    }
  }
  progress("Menyiapkan ZIP…");
  try {
    return {
      name: name + ".zip",
      count,
      files: files.map((f) => f.name),
      blob: await archive(files, signal),
    };
  } catch {
    signal.throwIfAborted();
    throw Error("ZIP gagal dibuat. Coba pilih lebih sedikit halaman.");
  }
}
