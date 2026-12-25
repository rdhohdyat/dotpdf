import type { Source, Output } from "./pdf";

export type MergeInput = Pick<Source, "file" | "count">;
// Each entry is a file index and a page number that starts at 1.
export type PageOrder = [file: number, page: number][];
export type MergeJob = { files: MergeInput[]; order?: PageOrder };
export type MergeMessage =
  { progress: string } | { error: string } | Pick<Output, "blob" | "count">;

export function pdfName(value: string) {
  return value
    .trim()
    .replace(/(?:\.pdf)+$/i, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/[. ]+$/, "");
}

export function merge(
  items: MergeInput[],
  name: string,
  signal: AbortSignal,
  progress: (text: string) => void,
  order?: PageOrder,
): Promise<Output> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    if (items.length < 2 || !pdfName(name))
      throw new Error("Pilih minimal dua PDF dan isi nama file hasil.");
    const worker = new Worker(new URL("./merge.worker.ts", import.meta.url), {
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
          "Tidak dapat menjalankan penggabungan. Muat ulang halaman dan coba lagi.",
        ),
      );
    };
    worker.onmessage = ({ data }: MessageEvent<MergeMessage>) => {
      if ("progress" in data) {
        progress(data.progress);
        return;
      }
      stop();
      if ("error" in data) reject(new Error(data.error));
      else resolve({ ...data, name: pdfName(name) + ".pdf" });
    };
    worker.postMessage({
      files: items.map(({ file, count }) => ({ file, count })),
      order,
    } satisfies MergeJob);
  });
}
