import { useState, useEffect, useRef, type PointerEvent } from "react";
import SignaturePad from "signature_pad";
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Plus,
  Minus,
  Trash2,
} from "lucide-react";
import { render, type Ink, type Source } from "./pdf";
export default function Sign({
  source,
  ink,
  change,
}: {
  source: Source;
  ink: Ink[];
  change: (i: Ink[]) => void;
}) {
  const [page, setPage] = useState(1),
    [zoom, setZoom] = useState(100),
    [url, setUrl] = useState(source.thumb),
    [color, choose] = useState("#111111"),
    [selected, select] = useState(0);
  const pad = useRef<SignaturePad | null>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let alive = true;
    render(source.pdf!, page, 1100)
      .then((c) => {
        if (alive) setUrl(c.toDataURL());
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [source, page]);
  useEffect(() => {
    const p = new SignaturePad(canvas.current!);
    pad.current = p;
    return () => p.off();
  }, []);
  function add(url: string) {
    select(ink.length);
    change([...ink, { url, x: 0.12, y: 0.6, w: 0.34, page }]);
    modal.current?.close();
  }
  function drag(e: PointerEvent<HTMLDivElement>, i: number) {
    select(i);
    e.preventDefault();
    const el = e.currentTarget,
      box = el.parentElement!.getBoundingClientRect(),
      start = ink[i],
      resize = e.target instanceof HTMLSpanElement;
    const ratio = el.offsetHeight / box.height / start.w;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => {
      const dx = (ev.clientX - e.clientX) / box.width,
        dy = (ev.clientY - e.clientY) / box.height;
      const w = resize
        ? Math.min(
            1 - start.x,
            (1 - start.y) / ratio,
            Math.max(0.1, start.w + dx),
          )
        : start.w;
      const x = resize ? start.x : Math.max(0, Math.min(1 - w, start.x + dx));
      const y = resize
        ? start.y
        : Math.max(0, Math.min(1 - w * ratio, start.y + dy));
      change(ink.map((s, j) => (j === i ? { ...start, w, x, y } : s)));
    };
    el.onlostpointercapture = () => (el.onpointermove = null);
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
        <div className="stage">
          <div
            className="paper"
            style={{ width: "calc(var(--paper) * " + zoom / 100 + ")" }}
          >
            <img src={url} alt={"Halaman " + page} />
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
                    }}
                  >
                    <img draggable={false} src={s.url} alt="Tanda tangan" />
                    <span />
                  </div>
                ),
            )}
          </div>
        </div>
      </section>
      <section className="sign">
        <h2>Tanda tangan saya</h2>
        {ink.map((s, i) => (
          <div className="row sample" key={i}>
            <button
              onClick={() => {
                select(i);
                setPage(s.page);
              }}
            >
              <img src={s.url} alt={"Pilih tanda tangan " + (i + 1)} />
            </button>
            <button
              aria-label="Hapus tanda tangan"
              onClick={() => change(ink.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </button>
          </div>
        ))}
        <button
          className="outline"
          onClick={() => {
            pad.current!.clear();
            pad.current!.penColor = color;
            modal.current?.showModal();
            const c = canvas.current!;
            c.getContext("2d")!.setTransform(
              c.width / c.clientWidth,
              0,
              0,
              c.height / c.clientHeight,
              0,
              0,
            );
          }}
        >
          <Plus />
          Buat tanda tangan
        </button>
        <div className="row colors">
          Warna tinta{" "}
          {["#111111", "#193965", "#e42118"].map((c, i) => (
            <button
              key={c}
              aria-label={["Hitam", "Biru", "Merah"][i]}
              aria-pressed={color === c}
              onClick={() => {
                choose(c);
                const sig = ink[selected];
                if (!sig) return;
                const img = new Image();
                img.onload = () => {
                  const can = document.createElement("canvas");
                  can.width = img.width;
                  can.height = img.height;
                  const ctx = can.getContext("2d")!;
                  ctx.drawImage(img, 0, 0);
                  ctx.globalCompositeOperation = "source-in";
                  ctx.fillStyle = c;
                  ctx.fillRect(0, 0, can.width, can.height);
                  change(
                    ink.map((s, j) =>
                      selected === j ? { ...s, url: can.toDataURL() } : s,
                    ),
                  );
                };
                img.src = sig.url;
              }}
            >
              <i style={{ background: c }} />
            </button>
          ))}
        </div>
        <p>
          Geser tanda tangan untuk mengatur posisi. Tarik sudut kanan bawah
          untuk mengubah ukuran.
        </p>
        <dialog ref={modal}>
          <h2>Buat tanda tangan</h2>
          <canvas
            ref={canvas}
            width="700"
            height="280"
            style={{ touchAction: "none" }}
          />
          <div className="row">
            <button onClick={() => modal.current?.close()}>Batal</button>
            <button onClick={() => pad.current?.clear()}>Bersihkan</button>
            <button
              className="primary"
              onClick={() => {
                if (!pad.current!.isEmpty()) add(pad.current!.toDataURL());
              }}
            >
              Gunakan
            </button>
          </div>
        </dialog>
      </section>
    </>
  );
}
