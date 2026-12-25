import { encodeOnPage, type RasterRequest } from "./raster";
import type { Output, Source } from "./pdf";
import { pdfName } from "./merge";

export const levels = [
  {
    id: "light",
    label: "Ringan",
    detail: "Rapikan struktur PDF tanpa mengurangi kualitas gambar.",
  },
  {
    id: "balanced",
    label: "Seimbang",
    detail: "Perkecil gambar besar sambil menjaga keterbacaan.",
  },
  {
    id: "maximum",
    label: "Maksimal",
    detail: "Utamakan ukuran file. Detail gambar bisa kurang tajam.",
  },
] as const;
export type Level = (typeof levels)[number]["id"];
export type CompressionJob = { file: File; count: number; level: Level };
export type CompressionMessage =
  { progress: string } | { error: string } | { blob: Blob; note: string };

export function compress(
  source: Source,
  name: string,
  level: Level,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<Output> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const { file, count } = source;
    const worker = new Worker(
      new URL("./compress.worker.ts", import.meta.url),
      { type: "module" },
    );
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
      reject(new Error("Kompresi tidak dapat dimulai. Coba lagi."));
    };
    worker.onmessage = ({
      data,
    }: MessageEvent<CompressionMessage | RasterRequest>) => {
      if ("raster" in data) return encodeOnPage(data);
      if ("progress" in data) {
        progress(data.progress);
        return;
      }
      stop();
      if ("error" in data) {
        reject(new Error(data.error));
        return;
      }
      // Use the exact original File when a rewrite would not save bytes.
      resolve(
        data.blob.size < file.size
          ? { name: pdfName(name) + ".pdf", count, blob: data.blob }
          : { name: file.name, count, blob: file, note: data.note },
      );
    };
    worker.postMessage({ file, count, level } satisfies CompressionJob);
  });
}
