import { PDFDocument } from "pdf-lib";
import type { MergeInput, MergeMessage } from "./merge";

function send(message: MergeMessage) {
  self.postMessage(message);
}

self.onmessage = async ({ data }: MessageEvent<MergeInput[]>) => {
  try {
    const merged = await PDFDocument.create();
    for (const [i, { file, count }] of data.entries()) {
      send({
        progress:
          "Menggabungkan file " + (i + 1) + " dari " + data.length + "…",
      });
      try {
        const source = await PDFDocument.load(await file.arrayBuffer());
        if (source.getPageCount() !== count)
          throw new Error("Page count mismatch");
        const pages = await merged.copyPages(source, source.getPageIndices());
        for (const page of pages) merged.addPage(page);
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
    const bytes = await merged.save();
    send({
      blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      count: merged.getPageCount(),
    });
  } catch {
    send({ error: "PDF gagal dibuat. Coba kurangi jumlah atau ukuran file." });
  }
};
