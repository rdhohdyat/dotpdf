import { PDFDocument, type PDFPage } from "pdf-lib";
import type { MergeJob, MergeMessage } from "./merge";

function send(message: MergeMessage) {
  self.postMessage(message);
}

self.onmessage = async ({ data: { files, order } }: MessageEvent<MergeJob>) => {
  try {
    const merged = await PDFDocument.create();
    const copied: PDFPage[][] = [];
    for (const [i, { file, count }] of files.entries()) {
      send({
        progress:
          "Menggabungkan file " + (i + 1) + " dari " + files.length + "…",
      });
      try {
        const source = await PDFDocument.load(await file.arrayBuffer());
        if (source.getPageCount() !== count)
          throw new Error("Page count mismatch");
        copied.push(await merged.copyPages(source, source.getPageIndices()));
      } catch {
        send({
          error:
            file.name +
            " tidak dapat digabung. Hapus atau ganti file ini dengan PDF yang tidak rusak dan tidak diproteksi.",
        });
        return;
      }
    }
    send({ progress: "Menyiapkan PDF hasil…" });
    const pages = order
      ? order.map(([file, page]) => copied[file][page - 1])
      : copied.flat();
    for (const page of pages) merged.addPage(page);
    const bytes = await merged.save();
    send({
      blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      count: merged.getPageCount(),
    });
  } catch {
    send({ error: "PDF gagal dibuat. Coba kurangi jumlah atau ukuran file." });
  }
};
