import type { Output } from "./pdf";
export type Mode = "select" | "group" | "each";
export type SplitJob = {
  file: File;
  name: string;
  groups: number[][];
  total: number;
};
export type Reply = Output | { error: string } | { progress: string };

export function parsePages(input: string, total: number, mode: Mode) {
  const groups: number[][] = [];
  const seen = new Set<number>();
  const invalid = (error: string) => ({ error, groups: [] as number[][] });
  if (mode === "each")
    return {
      error: "",
      groups: Array.from({ length: total }, (_, i) => [i + 1]),
    };
  if (!input.trim()) return invalid("Pilih minimal satu halaman.");
  for (const part of input.split(",")) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m)
      return invalid("Gunakan angka, tanda hubung, dan koma. Contoh 1-2,5.");
    const first = Number(m[1]),
      last = Number(m[2] ?? m[1]);
    if (first < 1 || last < 1 || first > total || last > total)
      return invalid("Nomor halaman harus antara 1 dan " + total + ".");
    if (last < first)
      return invalid("Rentang terbalik. Gunakan " + last + "-" + first + ".");
    const group = [];
    for (let i = first; i <= last; i++) {
      if (seen.has(i))
        return invalid(
          "Halaman " + i + " sudah dipilih. Hapus nomor yang berulang.",
        );
      seen.add(i);
      group.push(i);
    }
    groups.push(group);
  }
  return { error: "", groups: mode === "select" ? [groups.flat()] : groups };
}
export function describe(pages: number[]) {
  const parts: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    const start = pages[i];
    while (pages[i + 1] === pages[i] + 1) i++;
    parts.push(start === pages[i] ? String(start) : start + "-" + pages[i]);
  }
  return parts.join(",");
}
export function togglePage(
  groups: number[][],
  page: number,
  // One result follows the order on screen, not the order of the clicks.
  sorted = false,
) {
  if (sorted) {
    const pages = groups.flat();
    return describe(
      (pages.includes(page)
        ? pages.filter((n) => n !== page)
        : [...pages, page]
      ).sort((a, b) => a - b),
    );
  }
  if (!groups.some((g) => g.includes(page)))
    return [...groups.map(describe), String(page)].join(",");
  return groups
    .map((g) => describe(g.filter((n) => n !== page)))
    .filter(Boolean)
    .join(",");
}
export function splitName(value: string) {
  return value
    .trim()
    .replace(/(?:\.(?:pdf|zip))+$/i, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/[. ]+$/, "");
}
export function fileLabel(name: string, index: number, count: number) {
  return (
    name +
    (count > 1
      ? "-" + String(index + 1).padStart(String(count).length, "0")
      : "") +
    ".pdf"
  );
}
export function split(
  job: SplitJob,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<Output> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./split.worker.ts", import.meta.url), {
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
      reject(new Error("Tidak dapat menjalankan pemisahan. Coba lagi."));
    };
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ("progress" in data) {
        progress(data.progress);
        return;
      }
      stop();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data);
    };
    worker.postMessage(job);
  });
}
