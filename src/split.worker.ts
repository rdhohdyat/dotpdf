import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { fileLabel, type Reply, type SplitJob } from "./split";

function send(message: Reply) {
  self.postMessage(message);
}
self.onmessage = async ({
  data: { file, name, groups, total },
}: MessageEvent<SplitJob>) => {
  try {
    const src = await PDFDocument.load(await file.arrayBuffer());
    if (src.getPageCount() !== total || !groups.length) throw new Error();
    const archive = new JSZip();
    for (const [i, pages] of groups.entries()) {
      send({
        progress: "Membuat PDF " + (i + 1) + " dari " + groups.length + "…",
      });
      const doc = await PDFDocument.create();
      for (const page of await doc.copyPages(
        src,
        pages.map((n) => n - 1),
      ))
        doc.addPage(page);
      const bytes = await doc.save(),
        filename = fileLabel(name, i, groups.length);
      if (groups.length === 1) {
        send({
          name: filename,
          count: pages.length,
          blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
        });
        return;
      }
      archive.file(filename, bytes);
    }
    send({ progress: "Menyiapkan ZIP…" });
    send({
      name: name + ".zip",
      count: groups.length,
      files: groups.map((_, i) => fileLabel(name, i, groups.length)),
      blob: await archive.generateAsync({ type: "blob" }),
    });
  } catch {
    send({
      error:
        "Gagal memisahkan PDF. Coba pilih lebih sedikit halaman atau periksa apakah PDF diproteksi.",
    });
  }
};
