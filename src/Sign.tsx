import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Plus,
  Minus,
  Trash2,
  CopyPlus,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { render, type Ink, type Source } from "./pdf";
import SignatureDialog, { type Signature } from "./SignatureDialog";

function adjust(start: Ink, dx: number, dy: number, dw: number): Ink {
  const w = Math.min(
    1 - start.x,
    (1 - start.y) / start.ratio,
    Math.max(Math.min(0.05, 0.05 / start.ratio), start.w + dw),
  );
  const x = Math.max(0, Math.min(1 - w, start.x + dx));
  const y = Math.max(0, Math.min(1 - w * start.ratio, start.y + dy));
  return { ...start, x, y, w };
}
const controls = [
  ["Kiri", ArrowLeft, -0.01, 0, 0],
  ["Atas", ArrowUp, 0, -0.01, 0],
  ["Bawah", ArrowDown, 0, 0.01, 0],
  ["Kanan", ArrowRight, 0.01, 0, 0],
  ["Kecilkan", Minus, 0, 0, -0.02],
  ["Besarkan", Plus, 0, 0, 0.02],
] as const;
export default function Sign({
  source,
  ink,
  change,
}: {
  source: Source;
  ink: Ink[];
  change: (i: Ink[]) => void;
}) {
  const [page, setPage] = useState(ink[0]?.page ?? 1),
    [zoom, setZoom] = useState(100),
    [selected, select] = useState(0),
    [drawing, draw] = useState(false);
  const [preview, show] = useState<{
    page: number;
    url: string;
    aspect: number;
  }>();
  const stage = useRef<HTMLDivElement>(null);
  const current = preview?.page === page ? preview : undefined;
  const active = ink[selected]?.page === page ? ink[selected] : undefined;
  useEffect(() => {
    let alive = true;
    stage.current?.scrollTo(0, 0);
    const pdf = source.pdf!;
    Promise.all([render(pdf, page, 1200), pdf.getPage(page)])
      .then(([canvas, p]) => {
        if (!alive) return;
        const view = p.getViewport({ scale: 1 });
        show({
          page,
          url: canvas.toDataURL(),
          aspect: view.width / view.height,
        });
      })
      .catch(() => {
        if (alive) show({ page, url: "", aspect: 1 });
      });
    return () => {
      alive = false;
    };
  }, [source, page]);

  function add(signature: Signature) {
    if (!current?.url) return;
    const aspect = signature.width / signature.height;
    const ratio = current.aspect / aspect;
    const w = Math.min(0.34, 0.3 / ratio);
    const offset = ink.filter((s) => s.page === page).length % 4;
    select(ink.length);
    change([
      ...ink,
      {
        url: signature.url,
        aspect,
        x: 0.12 + offset * 0.08,
        y: 0.6 - offset * 0.15,
        w,
        ratio,
        page,
      },
    ]);
    draw(false);
  }
  function remove(i: number) {
    change(ink.filter((_, j) => j !== i));
    if (i <= selected) select(Math.max(0, selected - 1));
  }
  function replace(i: number, sig: Ink) {
    change(ink.map((s, j) => (j === i ? sig : s)));
  }
  function drag(e: PointerEvent<HTMLDivElement>, i: number) {
    if (!e.isPrimary || e.button !== 0) return;
    select(i);
    e.preventDefault();
    const el = e.currentTarget,
      box = el.parentElement!.getBoundingClientRect(),
      start = ink[i],
      resize = e.target instanceof HTMLSpanElement;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = (ev.clientX - e.clientX) / box.width,
        dy = (ev.clientY - e.clientY) / box.height;
      replace(i, resize ? adjust(start, 0, 0, dx) : adjust(start, dx, dy, 0));
    };
    el.onlostpointercapture = () => {
      el.onpointermove = null;
    };
  }

  return (
    <>
      <section className="viewer">
        <div className="bar">
          <button
            aria-label="Sebelumnya"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          {page} / {source.count}
          <button
            aria-label="Berikutnya"
            disabled={page >= source.count}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
          <button
            aria-label="Perkecil"
            disabled={zoom <= 50}
            onClick={() => setZoom(zoom - 25)}
          >
            <Minus />
          </button>
          {zoom}%
          <button
            aria-label="Perbesar"
            disabled={zoom >= 250}
            onClick={() => setZoom(zoom + 25)}
          >
            <Plus />
          </button>
          <button aria-label="Atur ulang" onClick={() => setZoom(100)}>
            <Maximize />
          </button>
        </div>

        <div className="stage" ref={stage}>
          {current?.url ? (
            <div
              className="paper"
              style={{
                width: "calc(var(--paper) * " + zoom / 100 + ")",
                aspectRatio: current.aspect,
              }}
            >
              <img
                src={current.url}
                alt={"Halaman " + page}
                draggable={false}
              />
              {ink.map(
                (s, i) =>
                  s.page === page && (
                    <div
                      key={i}
                      className={"ink " + (i === selected ? "active" : "")}
                      onPointerDown={(e) => drag(e, i)}
                      style={{
                        left: s.x * 100 + "%",
                        top: s.y * 100 + "%",
                        width: s.w * 100 + "%",
                        height: s.w * s.ratio * 100 + "%",
                      }}
                    >
                      <img
                        draggable={false}
                        src={s.url}
                        alt={"Tanda tangan " + (i + 1)}
                      />
                      {i === selected && <span />}
                    </div>
                  ),
              )}
            </div>
          ) : (
            <p role="status">
              {current ? "Halaman tidak bisa ditampilkan." : "Memuat halaman…"}
            </p>
          )}
        </div>
      </section>
      <section className="sign">
        <h2>Tanda tangan saya</h2>
        {ink.map((s, i) => (
          <div className="row sample" key={i}>
            <button
              aria-label={"Pilih tanda tangan " + (i + 1)}
              aria-pressed={i === selected && page === s.page}
              onClick={() => {
                select(i);
                setPage(s.page);
              }}
            >
              <img src={s.url} alt="" />
              Hal. {s.page}
            </button>
            <button
              aria-label={
                "Salin tanda tangan " + (i + 1) + " ke halaman " + page
              }
              title={"Salin ke halaman " + page}
              disabled={!current?.url}
              onClick={() => add({ url: s.url, width: s.aspect, height: 1 })}
            >
              <CopyPlus size={19} />
            </button>
            <button
              aria-label={"Hapus tanda tangan " + (i + 1)}
              onClick={() => remove(i)}
            >
              <Trash2 />
            </button>
          </div>
        ))}
        <button
          className="outline"
          disabled={!current?.url}
          onClick={() => draw(true)}
        >
          <Plus />
          Buat tanda tangan
        </button>
        {drawing && <SignatureDialog add={add} close={() => draw(false)} />}
        {active && (
          <>
            <p>
              Geser tanda tangan dan tarik sudutnya untuk mengubah ukuran, atau
              gunakan tombol berikut.
            </p>
            <div className="adjust" role="group" aria-label="Posisi dan ukuran">
              {controls.map(([label, Icon, dx, dy, dw]) => (
                <button
                  key={label}
                  aria-label={label + " tanda tangan"}
                  title={label}
                  onClick={() => replace(selected, adjust(active, dx, dy, dw))}
                >
                  <Icon size={18} />
                </button>
              ))}
            </div>
          </>
        )}
        <p>Tanda tangan ini berupa gambar tanpa sertifikat digital.</p>
      </section>
    </>
  );
}
