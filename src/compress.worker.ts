import { decodeImage } from "./pdfImage";
import { encodeBitmap } from "./raster";
import {
  PDFDocument,
  PDFRawStream,
  PDFName,
  PDFNumber,
  PDFDict,
} from "pdf-lib";
import type { CompressionJob, CompressionMessage, Level } from "./compress";

function send(message: CompressionMessage) {
  self.postMessage(message);
}

const key = PDFName.of;
const profiles = {
  balanced: { longestSide: 2400, quality: 0.82 },
  maximum: { longestSide: 1450, quality: 0.58 },
};

// Return the smaller image, or whether the original format cannot be handled.
async function optimizeImage(
  stream: PDFRawStream,
  profile: typeof profiles.balanced,
): Promise<PDFRawStream | "kept" | "unsupported"> {
  if (stream.getContentsSize() < 8192) return "kept";
  const decoded = await decodeImage(stream);
  if (!decoded) return "unsupported";
  const { bitmap, colorSpace } = decoded;
  try {
    const { width, height } = bitmap;
    const ratio = Math.min(1, profile.longestSide / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * ratio)),
      targetHeight = Math.max(1, Math.round(height * ratio));
    const jpg = await encodeBitmap({
      bitmap,
      width: targetWidth,
      height: targetHeight,
      rotation: 0,
      type: "image/jpeg",
      quality: profile.quality,
    });
    if (jpg.type !== "image/jpeg") return "unsupported";
    if (jpg.size >= stream.getContentsSize()) return "kept";
    // Transparency stays in its own mask, which may keep a higher resolution.
    const updated = stream.dict.clone();
    updated.delete(key("DecodeParms"));
    updated.delete(key("Decode"));
    updated.set(key("Filter"), key("DCTDecode"));
    updated.set(key("ColorSpace"), colorSpace);
    updated.set(key("BitsPerComponent"), PDFNumber.of(8));
    updated.set(key("Width"), PDFNumber.of(targetWidth));
    updated.set(key("Height"), PDFNumber.of(targetHeight));
    return PDFRawStream.of(updated, new Uint8Array(await jpg.arrayBuffer()));
  } finally {
    bitmap.close();
  }
}

// Explain an unchanged size, so people know whether another mode can help.
function explain(level: Level, images: number, unsupported: number) {
  if (!images)
    return "PDF ini tidak berisi gambar yang bisa diperkecil. Isinya terutama teks dan font.";
  if (level === "light")
    return "Mode Ringan tidak mengubah gambar. Coba Seimbang atau Maksimal.";
  const tip = level === "balanced" ? " Coba mode Maksimal." : "";
  if (unsupported === images)
    return "Format gambar di PDF ini belum bisa diperkecil.";
  if (unsupported)
    return (
      unsupported +
      " dari " +
      images +
      " gambar memakai format yang belum bisa diperkecil. Sisanya sudah ringkas." +
      tip
    );
  return "Gambar di PDF ini sudah ringkas." + tip;
}

self.onmessage = async ({
  data: { file, count, level },
}: MessageEvent<CompressionJob>) => {
  try {
    const doc = await PDFDocument.load(await file.arrayBuffer(), {
      updateMetadata: false,
    });
    if (doc.getPageCount() !== count) throw new Error();
    const objects = doc.context.enumerateIndirectObjects();
    const images = objects.filter(
      ([, obj]) =>
        obj instanceof PDFRawStream &&
        obj.dict.lookup(key("Subtype")) === key("Image"),
    );
    // A grayscale image can be the alpha channel of another image.
    const masks = new Set(
      images.flatMap(([, obj]) =>
        obj instanceof PDFRawStream
          ? [obj.dict.lookup(key("SMask")), obj.dict.lookup(key("Mask"))]
          : [],
      ),
    );
    const visible = images.filter(([, obj]) => !masks.has(obj)).length;
    let index = 0,
      unsupported = 0;
    for (const [ref, obj] of objects) {
      if (
        obj instanceof PDFDict &&
        obj.has(key("ByteRange")) &&
        obj.has(key("Contents"))
      ) {
        send({
          error:
            "PDF ini memiliki tanda tangan digital. Gunakan salinan yang belum ditandatangani agar tanda tangan tetap valid.",
        });
        return;
      }
      if (!(obj instanceof PDFRawStream)) continue;
      const dict = obj.dict;
      if (
        dict.lookup(key("Subtype")) === key("Image") &&
        level !== "light" &&
        !masks.has(obj)
      ) {
        send({
          progress:
            "Mengoptimalkan gambar " + ++index + " dari " + visible + "…",
        });
        try {
          const smaller = await optimizeImage(obj, profiles[level]);
          if (smaller instanceof PDFRawStream) {
            doc.context.assign(ref, smaller);
            continue;
          }
          if (smaller === "unsupported") unsupported++;
        } catch {
          unsupported++;
          // Keep original image bytes when the browser cannot decode this format.
        }
      }
      if (
        !dict.has(key("Filter")) &&
        !dict.has(key("DecodeParms")) &&
        !dict.has(key("F")) &&
        obj.getContentsSize() > 256
      ) {
        const packed = doc.context.flateStream(obj.getContents()).getContents();
        if (packed.length + 32 < obj.getContentsSize()) {
          const updated = dict.clone();
          updated.set(key("Filter"), key("FlateDecode"));
          doc.context.assign(ref, PDFRawStream.of(updated, packed));
        }
      }
    }
    send({ progress: "Menyiapkan PDF hasil…" });
    const bytes = await doc.save({
      useObjectStreams: true,
      updateFieldAppearances: false,
    });
    send({
      blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      note: explain(level, visible, unsupported),
    });
  } catch {
    send({
      error:
        "Kompresi gagal. Periksa apakah PDF rusak, diproteksi, atau terlalu besar untuk perangkat ini.",
    });
  }
};
