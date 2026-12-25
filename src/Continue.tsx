import { useState } from "react";
import {
  ArrowRight,
  FileImage,
  Files,
  Image as Photo,
  PenTool,
  Scissors,
  Shrink,
} from "lucide-react";
import type { Output } from "./pdf";
import "./Continue.css";

const icons = [Files, Scissors, Shrink, FileImage, Photo, PenTool];
// Tool ids in the order they are most likely to be useful.
const forPdf = [2, 5, 0, 1, 4],
  forImages = [3, 0],
  types: Record<string, string> = {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    png: "image/png",
  };
const extension = (name: string) => name.split(".").pop() ?? "";

async function openResult(out: Output, names: string[]) {
  if (!out.files)
    return [new File([out.blob], out.name, { type: out.blob.type })];
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(out.blob);
  return Promise.all(
    names.map(
      async (name) =>
        new File([await zip.file(name)!.async("blob")], name, {
          type: types[extension(name)],
        }),
    ),
  );
}

export default function Continue({
  id,
  out,
  titles,
  next,
}: {
  id: number;
  out: Output;
  titles: string[];
  next: (id: number, files: File[]) => void;
}) {
  const files = out.files ?? [out.name];
  const pdf = extension(files[0]) === "pdf";
  const [chosen, choose] = useState(0),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  // Most PDF tools take one file. Only merging takes the whole archive.
  const all = chosen === files.length;
  const targets = (pdf ? (all ? [0] : forPdf) : forImages).filter(
    (n) => n !== id,
  );
  async function start(target: number) {
    wait(true);
    fail("");
    try {
      next(
        target,
        await openResult(out, pdf && !all ? [files[chosen]] : files),
      );
    } catch {
      wait(false);
      fail("Hasil tidak bisa dibuka. Unduh file lalu pilih dari alat tujuan.");
    }
  }
  return (
    <section className="continue" aria-labelledby="continue-title">
      <h2 id="continue-title">Lanjutkan ke</h2>
      <p>
        {pdf || files.length === 1
          ? "Hasil ini langsung dibuka di alat berikutnya."
          : files.length + " gambar langsung dibuka di alat berikutnya."}
      </p>
      {pdf && files.length > 1 && (
        <label>
          File yang dilanjutkan
          <select
            value={chosen}
            onChange={(e) => choose(Number(e.target.value))}
          >
            {files.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
            <option value={files.length}>
              Semua file ({files.length}) untuk digabung
            </option>
          </select>
        </label>
      )}
      <div className="continue-tools">
        {targets.map((n) => {
          const Icon = icons[n];
          return (
            <button
              key={n}
              className="outline"
              disabled={busy}
              onClick={() => void start(n)}
            >
              <Icon size={18} />
              {titles[n]}
              <ArrowRight size={16} />
            </button>
          );
        })}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
