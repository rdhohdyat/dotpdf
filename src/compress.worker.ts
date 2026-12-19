import {
  PDFDocument,
  PDFRawStream,
  PDFName,
  PDFNumber,
  PDFDict,
} from "pdf-lib";
import type { CompressionJob, CompressionMessage } from "./compress";

function send(message: CompressionMessage) {
  self.postMessage(message);
}

const key = PDFName.of;
const profiles = {
  balanced: { longestSide: 2400, quality: 0.82 },
  maximum: { longestSide: 1450, quality: 0.58 },
};

// Decode only plain 8-bit samples. Limit inflated data to the declared pixel count.
async function samples(stream: PDFRawStream, size: number) {
  const data = stream.getContents();
  if (!stream.dict.has(key("Filter")))
    return data.length === size ? data : null;
  const reader = new Blob([new Uint8Array(data)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  return offset === size ? bytes : null;
}

async function decodeImage(
  stream: PDFRawStream,
  width: number,
  height: number,
  gray: boolean,
) {
  const filter = stream.dict.lookup(key("Filter"));
  if (filter === key("DCTDecode")) {
    const blob = new Blob([new Uint8Array(stream.getContents())], {
      type: "image/jpeg",
    });
    return createImageBitmap(blob, { imageOrientation: "none" });
  }
  if (filter && filter !== key("FlateDecode")) return null;
  const pixels = await samples(stream, width * height * (gray ? 1 : 3));
  if (!pixels) return null;
  const image = new ImageData(width, height);
  for (let i = 0, j = 0; i < image.data.length; i += 4) {
    const r = pixels[j++];
    image.data[i] = r;
    image.data[i + 1] = gray ? r : pixels[j++];
    image.data[i + 2] = gray ? r : pixels[j++];
    image.data[i + 3] = 255;
  }
  return createImageBitmap(image);
}

async function optimizeImage(
  stream: PDFRawStream,
  profile: typeof profiles.balanced,
) {
  const { dict } = stream;
  const color = dict.lookup(key("ColorSpace"));
  if (color !== key("DeviceRGB") && color !== key("DeviceGray")) return;
  // Preserve transparency, custom decoding, indexed colors and other nonstandard images.
  if (
    [
      "Mask",
      "SMask",
      "ImageMask",
      "Decode",
      "DecodeParms",
      "Alternates",
      "F",
    ].some((k) => dict.has(key(k)))
  )
    return;
  const number = (k: string) =>
    dict.lookupMaybe(key(k), PDFNumber)?.asNumber() ?? 0;
  const width = number("Width"),
    height = number("Height");
  if (
    number("BitsPerComponent") !== 8 ||
    width < 1 ||
    height < 1 ||
    width * height > 16000000 ||
    stream.getContentsSize() < 8192
  )
    return;
  const bitmap = await decodeImage(
    stream,
    width,
    height,
    color === key("DeviceGray"),
  );
  if (!bitmap) return;
  try {
    if (bitmap.width !== width || bitmap.height !== height) return;
    const ratio = Math.min(1, profile.longestSide / Math.max(width, height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * ratio)),
      Math.max(1, Math.round(height * ratio)),
    );
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpg = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: profile.quality,
    });
    if (jpg.type !== "image/jpeg" || jpg.size >= stream.getContentsSize())
      return;
    const updated = dict.clone();
    updated.set(key("Filter"), key("DCTDecode"));
    updated.set(key("ColorSpace"), key("DeviceRGB"));
    updated.set(key("Width"), PDFNumber.of(canvas.width));
    updated.set(key("Height"), PDFNumber.of(canvas.height));
    return PDFRawStream.of(updated, new Uint8Array(await jpg.arrayBuffer()));
  } finally {
    bitmap.close();
  }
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
    let index = 0;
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
      if (dict.lookup(key("Subtype")) === key("Image") && level !== "light") {
        send({
          progress:
            "Mengoptimalkan gambar " + ++index + " dari " + images.length + "…",
        });
        if (masks.has(obj)) continue;
        try {
          const smaller = await optimizeImage(obj, profiles[level]);
          if (smaller) {
            doc.context.assign(ref, smaller);
            continue;
          }
        } catch {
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
    });
  } catch {
    send({
      error:
        "Kompresi gagal. Periksa apakah PDF rusak, diproteksi, atau terlalu besar untuk perangkat ini.",
    });
  }
};
