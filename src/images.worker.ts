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
      const canvas = new OffscreenCanvas(
        Math.max(1, Math.round(w * scale)),
        Math.max(1, Math.round(h * scale)),
      );
      try {
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) throw new Error();
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.imageSmoothingQuality = "high";
        const width = sideways ? canvas.height : canvas.width,
          height = sideways ? canvas.width : canvas.height;
        ctx.drawImage(bitmap, -width / 2, -height / 2, width, height);
      } finally {
        bitmap.close();
      }
      const png = file.type === "image/png";
      const blob = await canvas.convertToBlob({
        type: png ? "image/png" : "image/jpeg",
        quality: 0.95,
      });
      canvas.width = canvas.height = 1;
      const bytes = await blob.arrayBuffer();
      const pic =
        blob.type === "image/png"
          ? await doc.embedPng(bytes)
          : await doc.embedJpg(bytes);
      doc
        .addPage([pageWidth, pageHeight])
        .drawImage(pic, {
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
