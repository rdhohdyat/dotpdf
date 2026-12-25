import { encodeOnPage, type RasterRequest } from "./raster";
import type { Source, Output } from "./pdf";
import type { Job, Reply, PageSettings } from "./imageLayout";
import { pdfName } from "./merge";

export function imagesToPdf(
  items: Source[],
  settings: PageSettings,
  name: string,
  signal: AbortSignal,
  progress: (value: string) => void,
): Promise<Output> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./images.worker.ts", import.meta.url), {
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
      reject(
        new Error(
          "Konversi tidak dapat dimulai. Muat ulang halaman dan coba lagi.",
        ),
      );
    };
    worker.onmessage = ({ data }: MessageEvent<Reply | RasterRequest>) => {
      if ("raster" in data) return encodeOnPage(data);
      if ("progress" in data) {
        progress(data.progress);
        return;
      }
      stop();
      if ("error" in data) reject(new Error(data.error));
      else
        resolve({
          name: pdfName(name) + ".pdf",
          blob: data.blob,
          count: items.length,
        });
    };
    worker.postMessage({
      images: items.map(({ file, rotation }) => ({ file, rotation })),
      settings,
    } satisfies Job);
  });
}
