import { encodeOnPage, type RasterRequest } from "./raster";
import { imageTypes, type Source, type Output } from "./pdf";
import type { Job, Reply, PageSettings } from "./imageLayout";
import { pdfName } from "./merge";

// Turn one image into an A4 page so PDF tools can treat it like any other PDF.
// Keep the original file name because it is what the user recognizes.
export async function imageAsPdf(
  file: File,
  signal: AbortSignal,
  progress: (value: string) => void,
) {
  if (!imageTypes.includes(file.type)) return file;
  progress("Mengubah " + file.name + " menjadi PDF…");
  const { blob } = await imagesToPdf(
    [{ file, rotation: 0 }],
    { paper: "A4", orientation: "auto", margin: 16 },
    file.name,
    signal,
    () => {},
  );
  return new File([blob], file.name, { type: "application/pdf" });
}

export function imagesToPdf(
  items: Pick<Source, "file" | "rotation">[],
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
