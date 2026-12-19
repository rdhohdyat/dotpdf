import { useEffect, useRef, useState } from "react";
import SignaturePad from "signature_pad";
import { Upload } from "lucide-react";

export type Signature = { url: string; width: number; height: number };

function trim(canvas: HTMLCanvasElement): Signature | null {
  const { width, height } = canvas;
  const pixels = canvas
    .getContext("2d")!
    .getImageData(0, 0, width, height).data;
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let i = 3; i < pixels.length; i += 4) {
    if (!pixels[i]) continue;
    const x = ((i - 3) / 4) % width,
      y = Math.floor((i - 3) / 4 / width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return null;
  const cropped = document.createElement("canvas");
  cropped.width = right - left + 1;
  cropped.height = bottom - top + 1;
  cropped.getContext("2d")!.drawImage(canvas, -left, -top);
  return {
    url: cropped.toDataURL(),
    width: cropped.width,
    height: cropped.height,
  };
}

async function importImage(file: File): Promise<Signature> {
  if (!["image/png", "image/jpeg"].includes(file.type)) throw Error();
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    const ratio = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return {
      url: canvas.toDataURL(),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    bitmap.close();
  }
}

export default function SignatureDialog({
  add,
  close,
}: {
  add: (signature: Signature) => void;
  close: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    pad = useRef<SignaturePad | null>(null),
    picker = useRef<HTMLInputElement>(null);
  const [color, choose] = useState("#111111"),
    [empty, setEmpty] = useState(true),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    const dialog = modal.current!,
      c = canvas.current!;
    dialog.showModal();
    const p = new SignaturePad(c, { penColor: "#111111" });
    pad.current = p;
    function finish() {
      setEmpty(p.isEmpty());
    }
    p.addEventListener("endStroke", finish);
    function resize() {
      if (!c.clientWidth) return;
      const scale = c.width / c.clientWidth;
      const previous = c.getContext("2d")!.getTransform().a;
      const strokes = p.toData();
      c.getContext("2d")!.setTransform(scale, 0, 0, scale, 0, 0);
      for (const stroke of strokes)
        for (const point of stroke.points) {
          point.x *= previous / scale;
          point.y *= previous / scale;
        }
      p.fromData(strokes);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(c);
    return () => {
      observer.disconnect();
      p.removeEventListener("endStroke", finish);
      p.off();
      dialog.close();
    };
  }, []);
  async function upload(file: File) {
    fail("");
    wait(true);
    try {
      const signature = await importImage(file);
      if (modal.current?.open) add(signature);
    } catch {
      fail("Gambar tidak bisa dibaca. Pilih file PNG atau JPG lain.");
    } finally {
      wait(false);
    }
  }
  return (
    <dialog
      className="signature-dialog"
      aria-labelledby="draw-title"
      ref={modal}
      onCancel={close}
    >
      <h2 id="draw-title">Buat tanda tangan</h2>
      <p>Gambar di area putih atau pilih file PNG atau JPG.</p>
      <canvas
        ref={canvas}
        width="1000"
        height="400"
        aria-label="Gambar tanda tangan"
      />
      <div className="row colors">
        Warna tinta
        {["#111111", "#193965", "#e42118"].map((c, i) => (
          <button
            key={c}
            aria-label={["Hitam", "Biru", "Merah"][i]}
            aria-pressed={color === c}
            onClick={() => {
              choose(c);
              const p = pad.current!;
              p.penColor = c;
              p.fromData(
                p.toData().map((stroke) => ({ ...stroke, penColor: c })),
              );
            }}
          >
            <i style={{ background: c }} />
          </button>
        ))}
      </div>
      <input
        hidden
        ref={picker}
        type="file"
        accept="image/png,image/jpeg"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      <button
        className="outline"
        disabled={busy}
        onClick={() => picker.current?.click()}
      >
        <Upload />
        {busy ? "Membaca…" : "Pilih PNG atau JPG"}
      </button>
      {error && <p role="alert">{error}</p>}
      <div className="row draw-actions">
        <button onClick={close}>Batal</button>
        <button
          disabled={empty || busy}
          onClick={() => {
            pad.current!.clear();
            setEmpty(true);
          }}
        >
          Bersihkan
        </button>
        <button
          className="primary"
          disabled={empty || busy}
          onClick={() => {
            const signature = trim(canvas.current!);
            if (signature) add(signature);
          }}
        >
          Gunakan
        </button>
      </div>
    </dialog>
  );
}
