type Raster = {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  rotation: number;
  type: "image/png" | "image/jpeg";
  quality: number;
};
export type RasterRequest = { raster: Raster; port: MessagePort };
function paint(canvas: HTMLCanvasElement | OffscreenCanvas, job: Raster) {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw Error();
  const { width, height, rotation, bitmap } = job;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.imageSmoothingQuality = "high";
  const [w, h] = rotation % 180 ? [height, width] : [width, height];
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
}

// Workers process one bitmap at a time. Some browsers only expose a DOM canvas.
export async function encodeBitmap(job: Raster): Promise<Blob> {
  if (
    typeof OffscreenCanvas !== "undefined" &&
    typeof OffscreenCanvas.prototype.convertToBlob === "function"
  ) {
    const canvas = new OffscreenCanvas(job.width, job.height);
    try {
      paint(canvas, job);
      return await canvas.convertToBlob({
        type: job.type,
        quality: job.quality,
      });
    } finally {
      canvas.width = canvas.height = 1;
    }
  }
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }: MessageEvent<Blob | null>) => {
      port1.close();
      if (data) resolve(data);
      else reject(Error());
    };
    self.postMessage({ raster: job, port: port2 } satisfies RasterRequest, {
      transfer: [job.bitmap, port2],
    });
  });
}

export function encodeOnPage({ raster, port }: RasterRequest) {
  const canvas = document.createElement("canvas");
  canvas.width = raster.width;
  canvas.height = raster.height;
  function finish(blob: Blob | null) {
    canvas.width = canvas.height = 1;
    port.postMessage(blob);
    port.close();
  }
  try {
    paint(canvas, raster);
    canvas.toBlob(finish, raster.type, raster.quality);
  } catch {
    finish(null);
  } finally {
    raster.bitmap.close();
  }
}
