import { PDFDocument } from "pdf-lib";
import type { SignJob, SignMessage } from "./signPdf";
function send(message: SignMessage) {
  self.postMessage(message);
}
self.onmessage = async ({ data: { file, stamps } }: MessageEvent<SignJob>) => {
  try {
    const doc = await PDFDocument.load(await file.arrayBuffer());
    for (const [i, s] of stamps.entries()) {
      send({
        progress: `Menambahkan tanda tangan ${i + 1} dari ${stamps.length}…`,
      });
      const page = doc.getPage(s.page - 1);
      const image = await doc.embedPng(s.url);
      page.drawImage(image, {
        x: s.x,
        y: s.y,
        width: s.width,
        height: s.height,
        rotate: page.getRotation(),
      });
    }
    send({ progress: "Menyimpan PDF…" });
    send({
      blob: new Blob([new Uint8Array(await doc.save())], {
        type: "application/pdf",
      }),
      count: doc.getPageCount(),
    });
  } catch {
    send({
      error:
        "Tanda tangan gagal diterapkan. Periksa apakah PDF dilindungi atau rusak.",
    });
  }
};
