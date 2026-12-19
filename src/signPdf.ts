import type { Source, Ink, Output } from "./pdf";
import { pdfName } from "./merge";
export type Stamp = {
  url: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type SignJob = { file: File; stamps: Stamp[] };
export type SignMessage =
  { progress: string } | { error: string } | Pick<Output, "blob" | "count">;

export async function signPdf(
  source: Source,
  ink: Ink[],
  name: string,
  signal: AbortSignal,
  progress: (text: string) => void,
): Promise<Output> {
  const stamps: Stamp[] = [];
  for (const s of ink) {
    signal.throwIfAborted();
    const page = await source.pdf!.getPage(s.page);
    const view = page.getViewport({ scale: 1 });
    // PDF drawing starts at the lower left of the rotated image. Account for CropBox and UserUnit.
    const [x, y] = view.convertToPdfPoint(
      s.x * view.width,
      (s.y + s.w * s.ratio) * view.height,
    );
    const width = (s.w * view.width) / page.userUnit;
    const height = (s.w * s.ratio * view.height) / page.userUnit;
    stamps.push({ url: s.url, page: s.page, x, y, width, height });
  }
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./sign.worker.ts", import.meta.url), {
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
          "Tidak dapat menjalankan proses tanda tangan. Muat ulang halaman dan coba lagi.",
        ),
      );
    };
    worker.onmessage = ({ data }: MessageEvent<SignMessage>) => {
      if ("progress" in data) {
        progress(data.progress);
        return;
      }
      stop();
      if ("error" in data) reject(new Error(data.error));
      else resolve({ ...data, name: pdfName(name) + ".pdf" });
    };
    worker.postMessage({ file: source.file, stamps } satisfies SignJob);
  });
}
