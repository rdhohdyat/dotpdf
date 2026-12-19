import { useRef } from "react";
import { X } from "lucide-react";
import type { Source } from "./pdf";
import { imageLayout, type PageSettings } from "./imageLayout";
import "./ImagePreview.css";

export default function ImagePreview({
  source,
  settings,
  index,
}: {
  source: Source;
  settings: PageSettings;
  index: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  if (!source.dimensions) return null;
  const { pageWidth, pageHeight, drawWidth, drawHeight, sideways } =
    imageLayout(source.dimensions, source.rotation, settings);
  const width = sideways ? drawHeight : drawWidth,
    height = sideways ? drawWidth : drawHeight;
  const paper = (
    <svg
      className="image-paper"
      viewBox={"0 0 " + pageWidth + " " + pageHeight}
      aria-hidden="true"
    >
      <rect width={pageWidth} height={pageHeight} fill="white" />
      <image
        href={source.thumb}
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        transform={
          "translate(" +
          pageWidth / 2 +
          " " +
          pageHeight / 2 +
          ") rotate(" +
          source.rotation +
          ")"
        }
      />
    </svg>
  );
  return (
    <>
      <button
        className="image-preview"
        aria-label={"Pratinjau halaman " + (index + 1)}
        onClick={() => dialog.current?.showModal()}
      >
        {paper}
      </button>
      <dialog
        ref={dialog}
        className="image-dialog"
        aria-label="Pratinjau halaman"
      >
        <div className="row">
          <h2>Halaman {index + 1}</h2>
          <button
            aria-label="Tutup pratinjau"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <div className="image-zoom">{paper}</div>
        <p>{source.file.name}</p>
      </dialog>
    </>
  );
}
