import { encodeBitmap } from "./raster";
import { PDFDocument } from "pdf-lib";
import { imageLayout, type Job, type Reply } from "./imageLayout";

function send(message: Reply) {
  self.postMessage(message);
}

self.onmessage = async ({ data: { images, settings } }: MessageEvent<Job>) => {
  let current = "";
  try {
    const doc = await PDFDocument.create();
    for (const [index, { file, rotation }] of images.entries()) {
      current = file.name;
      send({
        progress:
          "Menyiapkan gambar " + (index + 1) + " dari " + images.length + "…",
      });
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      const { pageWidth, pageHeight, drawWidth, drawHeight, sideways } =
        imageLayout(bitmap, rotation, settings);
      const w = sideways ? bitmap.height : bitmap.width,
        h = sideways ? bitmap.width : bitmap.height;
      // Bound the temporary canvas for large camera photos. Process one file at a time.
      const scale = Math.min(
        1,
        8192 / Math.max(w, h),
        Math.sqrt(16000000 / (w * h)),
      );
      let blob: Blob;
      try {
        blob = await encodeBitmap({
          bitmap,
          width: Math.max(1, Math.round(w * scale)),
          height: Math.max(1, Math.round(h * scale)),
          rotation,
          type: file.type === "image/png" ? "image/png" : "image/jpeg",
          quality: 0.95,
        });
      } finally {
        bitmap.close();
      }
      const bytes = await blob.arrayBuffer();
      const pic =
        blob.type === "image/png"
          ? await doc.embedPng(bytes)
          : await doc.embedJpg(bytes);
      doc.addPage([pageWidth, pageHeight]).drawImage(pic, {
        width: drawWidth,
        height: drawHeight,
        x: (pageWidth - drawWidth) / 2,
        y: (pageHeight - drawHeight) / 2,
      });
      await doc.flush();
    }
    current = "";
    send({ progress: "Menyiapkan PDF…" });
    const bytes = await doc.save();
    send({
      blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
    });
  } catch {
    send({
      error: current
        ? current +
          " gagal diproses. Coba ganti gambar atau kurangi resolusinya."
        : "PDF gagal dibuat. Coba kurangi jumlah gambar.",
    });
  }
};
