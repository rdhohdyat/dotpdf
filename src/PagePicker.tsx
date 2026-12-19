import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { render, type Source } from "./pdf";
import { describe, togglePage, type Mode } from "./split";
import { imageSize } from "./pdfToImages";
import "./Split.css";

function Dimensions({
  source,
  page,
  scale,
}: {
  source: Source;
  page: number;
  scale: number;
}) {
  const [pdfPage, setPage] = useState<import("pdfjs-dist").PDFPageProxy>();
  useEffect(() => {
    let active = true;
    source
      .pdf!.getPage(page)
      .then((p) => {
        if (active) setPage(p);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [source, page]);
  if (!pdfPage) return null;
  const { width, height, limited } = imageSize(pdfPage, scale);
  return (
    <span id={"size-" + page} className="page-size">
      {width} × {height} px{limited && " (diperkecil)"}
    </span>
  );
}

function Thumbnail({ source, page }: { source: Source; page: number }) {
  const [src, setSrc] = useState(page === 1 ? source.thumb : "");
  useEffect(() => {
    if (page === 1) return;
    let active = true;
    render(source.pdf!, page, 300)
      .then((canvas) => {
        if (active) setSrc(canvas.toDataURL());
      })
      .catch(() => {
        if (active) setSrc("error");
      });
    return () => {
      active = false;
    };
  }, [source, page]);
  if (src === "error") return <span>Pratinjau tidak tersedia</span>;
  return src ? (
    <img src={src} alt="" draggable={false} />
  ) : (
    <span>Memuat…</span>
  );
}

const batchSize = 6;
export function PagePicker({
  source,
  groups,
  mode,
  scale,
  change,
}: {
  source: Source;
  groups: number[][];
  mode: Mode;
  scale?: number;
  change: (text: string) => void;
}) {
  const [offset, setOffset] = useState(0);
  const end = Math.min(offset + batchSize, source.count);
  const all = mode === "each";
  const selected = new Set(groups.flat());
  return (
    <section className="page-picker" aria-label="Pilih halaman">
      <div className="pick-tools">
        <strong>
          {selected.size} dari {source.count} halaman
        </strong>
        {!all && (
          <>
            <button
              onClick={() =>
                change(source.count === 1 ? "1" : "1-" + source.count)
              }
            >
              Pilih semua
            </button>
            <button onClick={() => change("")}>Kosongkan</button>
          </>
        )}
      </div>
      <div className="page-grid">
        {Array.from({ length: end - offset }, (_, i) => {
          const page = offset + i + 1,
            checked = selected.has(page);
          return (
            <button
              key={page}
              aria-label={"Halaman " + page}
              aria-describedby={scale ? "size-" + page : undefined}
              aria-pressed={checked}
              disabled={all}
              onClick={() => change(togglePage(groups, page))}
            >
              <span className="page-preview">
                <Thumbnail source={source} page={page} />
              </span>
              <span className="page-label">
                Halaman {page}
                {checked && <Check size={17} />}
              </span>
              {scale && (
                <Dimensions source={source} page={page} scale={scale} />
              )}
            </button>
          );
        })}
      </div>
      {source.count > batchSize && (
        <div className="pick-pager">
          <button
            aria-label="Sebelumnya"
            disabled={!offset}
            onClick={() => setOffset(offset - batchSize)}
          >
            <ChevronLeft />
          </button>
          <span aria-live="polite">
            {offset + 1}–{end} dari {source.count}
          </span>
          <button
            aria-label="Berikutnya"
            disabled={end === source.count}
            onClick={() => setOffset(end)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}
export function GroupPreview({ groups }: { groups: number[][] }) {
  const [expanded, expand] = useState(false);
  const shown = expanded ? groups : groups.slice(0, 10);
  return (
    <div className="split-summary">
      <strong aria-live="polite">
        {groups.length === 1 ? "1 PDF" : groups.length + " PDF dalam ZIP"}
      </strong>
      <ol>
        {shown.map((pages, i) => (
          <li key={i}>Halaman {describe(pages)}</li>
        ))}
      </ol>
      {groups.length > 10 && (
        <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? "Tampilkan 10 pertama" : "Tampilkan semua kelompok"}
        </button>
      )}
    </div>
  );
}
