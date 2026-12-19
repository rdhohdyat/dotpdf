import type { Settings, Source } from "./pdf";
export type PageSettings = Pick<Settings, "paper" | "orientation" | "margin">;
export type Dimensions = { width: number; height: number };

export function imageLayout(
  { width, height }: Dimensions,
  rotation: number,
  { paper, orientation, margin }: PageSettings,
) {
  const sideways = rotation % 180 !== 0;
  const [w, h] = sideways ? [height, width] : [width, height];
  const landscape = orientation === "L" || (orientation === "auto" && w > h);
  // PDF dimensions are in points. Keep native-sized pages inside the PDF page limit.
  const nativeScale = Math.min(1, (14400 - 2 * margin) / Math.max(w, h));
  const [pageWidth, pageHeight] =
    paper === "A4"
      ? landscape
        ? [841.89, 595.28]
        : [595.28, 841.89]
      : [w * nativeScale + margin * 2, h * nativeScale + margin * 2];
  const fit = Math.min(
    (pageWidth - 2 * margin) / w,
    (pageHeight - 2 * margin) / h,
  );
  return {
    pageWidth,
    pageHeight,
    drawWidth: w * fit,
    drawHeight: h * fit,
    sideways,
  };
}

export type Job = {
  images: Pick<Source, "file" | "rotation">[];
  settings: PageSettings;
};
export type Reply = { progress: string } | { error: string } | { blob: Blob };
