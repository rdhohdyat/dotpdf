import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFString,
  decodePDFRawStream,
  type PDFObject,
} from "pdf-lib";

const key = PDFName.of;
// Raw samples use far more memory than a JPEG that the browser decodes itself.
const maxJpegPixels = 64_000_000,
  maxRawPixels = 40_000_000,
  maxBitmapPixels = 16_000_000;

export type DecodedImage = {
  bitmap: ImageBitmap;
  // Color space for a three-channel JPEG made from this image.
  colorSpace: PDFObject;
};

// Return the number of color channels for spaces whose samples can be kept as is.
function channels(color: unknown) {
  if (color === key("DeviceRGB")) return 3;
  if (color === key("DeviceGray")) return 1;
  if (!(color instanceof PDFArray) || color.lookup(0) !== key("ICCBased"))
    return;
  const profile = color.lookup(1);
  if (!(profile instanceof PDFRawStream)) return;
  const count = profile.dict.lookup(key("N"));
  if (!(count instanceof PDFNumber)) return;
  const n = count.asNumber();
  return n === 1 || n === 3 ? n : undefined;
}

// A single filter or its parameters may be wrapped in a one-item array.
function single(value: PDFObject | undefined) {
  if (!(value instanceof PDFArray)) return value;
  return value.size() === 1 ? value.lookup(0) : null;
}
function number(dict: PDFDict, name: string, fallback = 0) {
  const value = dict.lookup(key(name));
  return value instanceof PDFNumber ? value.asNumber() : fallback;
}
function usesDefaultDecode(dict: PDFDict, max: number) {
  const decode = dict.lookup(key("Decode"));
  if (!decode) return true;
  return (
    decode instanceof PDFArray &&
    decode.asArray().every((_, i) => {
      const value = decode.lookup(i);
      return (
        value instanceof PDFNumber && value.asNumber() === (i % 2 ? max : 0)
      );
    })
  );
}

// Never inflate past the size that the image declares.
async function inflate(data: Uint8Array, size: number) {
  const reader = new Blob([new Uint8Array(data)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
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
  } catch (reason) {
    // Some files have stray bytes after complete image data.
    if (offset !== size) throw reason;
  }
  return offset === size ? bytes : null;
}

function undoPngPredictor(
  data: Uint8Array,
  row: number,
  height: number,
  step: number,
) {
  const out = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const type = data[y * (row + 1)],
      from = y * (row + 1) + 1,
      to = y * row;
    if (type > 4) return null;
    for (let i = 0; i < row; i++) {
      const left = i >= step ? out[to + i - step] : 0,
        up = y ? out[to + i - row] : 0;
      let guess = 0;
      if (type === 1) guess = left;
      else if (type === 2) guess = up;
      else if (type === 3) guess = (left + up) >> 1;
      else if (type === 4) {
        const corner = y && i >= step ? out[to + i - row - step] : 0;
        const p = left + up - corner,
          a = Math.abs(p - left),
          b = Math.abs(p - up),
          c = Math.abs(p - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[to + i] = data[from + i] + guess;
    }
  }
  return out;
}

// Read uncompressed or Flate samples, packed exactly as the PDF describes them.
async function samples(
  stream: PDFRawStream,
  width: number,
  height: number,
  colors: number,
  bits: number,
) {
  const { dict } = stream;
  const row = Math.ceil((width * colors * bits) / 8),
    size = row * height,
    data = stream.getContents();
  const filter = single(dict.lookup(key("Filter")));
  if (!filter)
    return !dict.has(key("Filter")) && data.length === size ? data : null;
  if (filter !== key("FlateDecode")) return null;
  const parms = single(dict.lookup(key("DecodeParms")));
  const predictor =
    parms instanceof PDFDict ? number(parms, "Predictor", 1) : 1;
  if (predictor === 1) return inflate(data, size);
  if (
    !(parms instanceof PDFDict) ||
    number(parms, "Columns", 1) !== width ||
    number(parms, "Colors", 1) !== colors ||
    number(parms, "BitsPerComponent", 8) !== bits
  )
    return null;
  if (predictor >= 10) {
    const raw = await inflate(data, size + height);
    const step = Math.max(1, (colors * bits) / 8);
    return raw && undoPngPredictor(raw, row, height, step);
  }
  if (predictor !== 2 || bits !== 8) return null;
  const out = await inflate(data, size);
  if (out)
    for (let y = 0; y < height; y++)
      for (let i = y * row + colors; i < (y + 1) * row; i++)
        out[i] += out[i - colors];
  return out;
}

// Convert palette entries to RGB triples.
function readPalette(color: PDFArray) {
  const base = color.lookup(1),
    last = color.lookup(2),
    table = color.lookup(3),
    n = channels(base);
  if (!n || !base || !(last instanceof PDFNumber)) return;
  const bytes =
    table instanceof PDFString || table instanceof PDFHexString
      ? table.asBytes()
      : table instanceof PDFRawStream
        ? decodePDFRawStream(table).decode()
        : null;
  const count = last.asNumber() + 1;
  if (!bytes || count < 1 || count > 256 || bytes.length < count * n) return;
  const rgb = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++)
    for (let c = 0; c < 3; c++)
      rgb[i * 3 + c] = bytes[Math.min(i, count - 1) * n + (n === 3 ? c : 0)];
  return { rgb, colorSpace: n === 3 ? base : key("DeviceRGB") };
}

// Hidden pixels are often black. Give them a nearby visible color, or resizing
// and JPEG would draw a dark edge around transparent images.
function fillHidden(pixels: Uint8ClampedArray, width: number, height: number) {
  const data = new Uint32Array(pixels.buffer);
  const visible = (i: number) => pixels[i * 4 + 3] > 0;
  let previous = -1;
  const empty: number[] = [];
  for (let y = 0; y < height; y++) {
    const start = y * width,
      end = start + width;
    let first = start;
    while (first < end && !visible(first)) first++;
    if (first === end) {
      if (previous < 0) empty.push(y);
      else data.copyWithin(start, previous, previous + width);
      continue;
    }
    data.fill(data[first], start, first);
    let i = first;
    while (i < end) {
      if (visible(i)) {
        i++;
        continue;
      }
      let next = i;
      while (next < end && !visible(next)) next++;
      const middle = next === end ? end : (i + next) >> 1;
      data.fill(data[i - 1], i, middle);
      if (next < end) data.fill(data[next], middle, next);
      i = next;
    }
    previous = start;
    for (const row of empty.splice(0))
      data.copyWithin(row * width, start, start + width);
  }
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
}

// Decode an image that can safely become a JPEG. Return null for other formats.
export async function decodeImage(
  stream: PDFRawStream,
): Promise<DecodedImage | null> {
  const { dict } = stream;
  if (["Mask", "ImageMask", "Alternates", "F"].some((k) => dict.has(key(k))))
    return null;
  const width = number(dict, "Width"),
    height = number(dict, "Height"),
    bits = number(dict, "BitsPerComponent");
  if (width < 1 || height < 1) return null;
  const color = dict.lookup(key("ColorSpace"));
  const palette =
    color instanceof PDFArray && color.lookup(0) === key("Indexed")
      ? readPalette(color)
      : undefined;
  const colors = palette ? 1 : channels(color);
  // Black and white scans stay as they are. JPEG would blur their text.
  if (!color || !colors || (bits !== 8 && !(palette && bits === 4)))
    return null;
  if (!usesDefaultDecode(dict, palette ? 2 ** bits - 1 : 1)) return null;
  const colorSpace =
    palette?.colorSpace ?? (colors === 3 ? color : key("DeviceRGB"));

  const mask = dict.lookup(key("SMask"));
  // Matte means the colors are already blended with a background.
  if (mask && (!(mask instanceof PDFRawStream) || mask.dict.has(key("Matte"))))
    return null;

  if (single(dict.lookup(key("Filter"))) === key("DCTDecode")) {
    if (palette || dict.has(key("DecodeParms"))) return null;
    if (width * height > maxJpegPixels) return null;
    const blob = new Blob([new Uint8Array(stream.getContents())], {
      type: "image/jpeg",
    });
    // The PDF color space applies, so ignore any profile inside the JPEG.
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: "none",
      colorSpaceConversion: "none",
    });
    if (bitmap.width === width && bitmap.height === height)
      return { bitmap, colorSpace };
    bitmap.close();
    return null;
  }

  if (width * height > maxRawPixels) return null;
  let alpha: Uint8Array | null = null;
  if (mask) {
    if (
      number(mask.dict, "Width") !== width ||
      number(mask.dict, "Height") !== height ||
      number(mask.dict, "BitsPerComponent") !== 8 ||
      !usesDefaultDecode(mask.dict, 1)
    )
      return null;
    alpha = await samples(mask, width, height, 1, 8);
    if (!alpha) return null;
  }
  const data = await samples(stream, width, height, colors, bits);
  if (!data) return null;

  // Average blocks of pixels when the full image would not fit in one bitmap.
  const step = Math.ceil(Math.sqrt((width * height) / maxBitmapPixels)),
    w = Math.ceil(width / step),
    h = Math.ceil(height / step),
    row = Math.ceil((width * colors * bits) / 8);
  const image = new ImageData(w, h);
  for (let y = 0, o = 0; y < h; y++)
    for (let x = 0; x < w; x++, o += 4) {
      let r = 0,
        g = 0,
        b = 0,
        weight = 0;
      const bottom = Math.min(height, (y + 1) * step),
        right = Math.min(width, (x + 1) * step);
      for (let sy = y * step; sy < bottom; sy++)
        for (let sx = x * step; sx < right; sx++) {
          const a = alpha ? alpha[sy * width + sx] : 1;
          if (!a) continue;
          weight += a;
          if (palette) {
            const entry =
              bits === 8
                ? data[sy * row + sx]
                : (data[sy * row + (sx >> 1)] >> (sx & 1 ? 0 : 4)) & 15;
            r += palette.rgb[entry * 3] * a;
            g += palette.rgb[entry * 3 + 1] * a;
            b += palette.rgb[entry * 3 + 2] * a;
          } else {
            const i = sy * row + sx * colors;
            r += data[i] * a;
            g += data[colors === 3 ? i + 1 : i] * a;
            b += data[colors === 3 ? i + 2 : i] * a;
          }
        }
      if (!weight) continue;
      image.data[o] = r / weight;
      image.data[o + 1] = g / weight;
      image.data[o + 2] = b / weight;
      image.data[o + 3] = 255;
    }
  if (alpha) fillHidden(image.data, w, h);
  return { bitmap: await createImageBitmap(image), colorSpace };
}
