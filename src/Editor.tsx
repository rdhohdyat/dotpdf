import {
  useEffect,
  useEffectEvent,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Folder,
  Trash2,
  GripVertical,
  Plus,
  Eye,
  ShieldCheck,
  RotateCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Stamp } from "./Art";
import { merge, pdfName } from "./merge";
import { describe, parsePages, split, splitName, togglePage } from "./split";
import { PagePicker, GroupPreview } from "./PagePicker";
import PageSorter from "./PageSorter";
import { compress, type Level } from "./compress";
import { CompressionOptions, SizeComparison } from "./Compression";
import ImagePreview from "./ImagePreview";
import { imageAsPdf, imagesToPdf } from "./imagesToPdf";
import { pdfToImages, imageName } from "./pdfToImages";
import { signPdf } from "./signPdf";
import Sign from "./Sign";
import Continue from "./Continue";
import Share from "./Share";
import {
  imageTypes,
  isEncrypted,
  read,
  release,
  type Ink,
  type Output,
  type PageRef,
  type Source,
  type Settings,
} from "./pdf";
function Processing({ text, cancel }: { text: string; cancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="processing"
      aria-label="Proses file"
      onCancel={cancel}
    >
      <p role="status">{text}</p>
      <button className="outline" onClick={cancel}>
        Batal
      </button>
    </dialog>
  );
}
const privacy = (
  <small>
    <ShieldCheck /> File tetap di perangkatmu.
  </small>
);
function Result({
  out,
  original,
  edit,
  reset,
  signed,
  compressed,
  downloaded,
  children,
}: {
  out: Output;
  original: Source;
  signed: boolean;
  compressed: boolean;
  downloaded: () => void;
  children: ReactNode;
  edit: () => void;
  reset: () => void;
}) {
  const [url, set] = useState("");
  const [preview, show] = useState("");
  useEffect(() => {
    let active = true;
    if (out.blob.type === "application/pdf")
      read(new File([out.blob], out.name), false)
        .then((s) => {
          if (active) show(s.thumb);
          release(s);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [out]);
  useEffect(() => {
    const value = URL.createObjectURL(out.blob);
    queueMicrotask(() => set(value));
    return () => URL.revokeObjectURL(value);
  }, [out]);
  const zip = out.name.endsWith(".zip");
  return (
    <section className="result">
      <Stamp done />
      <h1>
        {out.name.split(".").pop()?.toUpperCase()} siap diunduh
        <b />
      </h1>
      <p>
        {out.blob === original.file
          ? "Ukuran tidak berkurang. File asli dipertahankan."
          : compressed
            ? "Ukuran PDF berhasil diperkecil."
            : signed
              ? "Tanda tangan sudah ditambahkan."
              : "File selesai diproses."}
      </p>
      {out.note && <p className="result-note">{out.note}</p>}
      <div className="row summary">
        {zip ? (
          <Folder />
        ) : (
          <img
            src={
              out.blob.type.startsWith("image/")
                ? url
                : preview || original.thumb
            }
            alt=""
          />
        )}
        <div>
          <strong>{out.name}</strong>
          <p>
            {out.count} {zip ? "file" : "halaman"} ·{" "}
            {(out.blob.size / 1024).toLocaleString("id-ID", {
              maximumFractionDigits: 1,
            })}{" "}
            KB
          </p>
        </div>
        {!zip && (
          <a href={url} target="_blank" rel="noreferrer" aria-label="Pratinjau">
            <Eye />
          </a>
        )}
      </div>
      {compressed && (
        <SizeComparison before={original.file.size} after={out.blob.size} />
      )}
      <a
        className="primary"
        onClick={downloaded}
        download={out.name}
        href={url}
      >
        <Download />
        {out.blob === original.file
          ? "Unduh file asli"
          : "Unduh " + out.name.split(".").pop()?.toUpperCase()}
      </a>
      <Share out={out} />
      <div className="row">
        <button onClick={edit}>
          <ArrowLeft />
          Edit lagi
        </button>
        <button onClick={reset}>
          <Plus />
          Proses file lain
        </button>
      </div>
      {children}
      {privacy}
    </section>
  );
}
const defaultSettings: Settings = {
  mode: "select",
  paper: "A4",
  margin: 16,
  orientation: "auto",
  format: "jpg",
  scale: 2,
  quality: 75,
};
function pagesOf(source: Source): PageRef[] {
  return Array.from({ length: source.count }, (_, i) => ({
    source,
    page: i + 1,
  }));
}
export default function Editor({
  id,
  title,
  desc,
  back,
  onDirty,
  carried,
  titles,
  next,
}: {
  id: number;
  title: string;
  desc: string;
  back: ReactNode;
  onDirty: (v: boolean) => void;
  carried: File[];
  titles: string[];
  next: (id: number, files: File[]) => void;
}) {
  const [items, set] = useState<Source[]>([]),
    [error, fail] = useState(""),
    [over, hover] = useState(false),
    [busy, wait] = useState(""),
    [out, result] = useState<Output>(),
    [name, rename] = useState(""),
    [input, range] = useState(""),
    [ink, change] = useState<Ink[]>([]);
  const [level, choose] = useState<Level>("balanced");
  const [opt, update] = useState<Settings>(defaultSettings);
  // Set only when pages no longer follow the order of the files.
  const [order, arrange] = useState<PageRef[] | null>(null);
  const [byPage, showPages] = useState(false);
  const picker = useRef<HTMLInputElement>(null),
    session = useRef(new Set<Source>()),
    drag = useRef(-1),
    controller = useRef<AbortController | null>(null);
  const merging = id === 0,
    splitting = id === 1,
    compressing = id === 2,
    image = id === 3,
    exporting = id === 4,
    choosingPages = splitting || exporting,
    many = image || merging,
    // These tools also take images, which become PDF pages when they are added.
    mixed = merging || splitting,
    adding = many || splitting,
    sign = id === 5,
    namedPdf = merging || compressing || image || sign,
    first = items[0],
    total = items.reduce((a, f) => a + f.count, 0),
    selection = choosingPages ? parsePages(input, total, opt.mode) : null,
    groups = selection?.groups ?? [],
    pageCount = groups[0]?.length ?? 0;
  const pages = order ?? (mixed ? items.flatMap(pagesOf) : []);
  const [target, highlight] = useState(-1);
  useEffect(() => {
    const pool = session.current;
    return () => {
      controller.current?.abort();
      pool.forEach(release);
      pool.clear();
    };
  }, []);
  function replace(list: Source[]) {
    set(list);
    onDirty(!!list.length);
    if (!list.length) {
      change([]);
      update(defaultSettings);
      range("");
      rename("");
      choose("balanced");
      result(undefined);
      arrange(null);
      showPages(false);
    }
  }
  function sortPages(next: PageRef[]) {
    const original = items.flatMap(pagesOf);
    arrange(
      next.every(
        (p, i) =>
          p.source === original[i].source && p.page === original[i].page,
      )
        ? null
        : next,
    );
    if (splitting && opt.mode === "select" && groups.length) {
      // Keep the same pages selected. The result follows their new order.
      const chosen = new Set(groups[0].map((n) => pages[n - 1].page));
      range(
        describe(next.flatMap((p, i) => (chosen.has(p.page) ? [i + 1] : []))),
      );
    }
  }
  function movePage(from: number, to: number) {
    const next = pages.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    sortPages(next);
  }
  async function load(files: FileList | File[] | null) {
    if (!files?.length || busy) return;
    if (!adding && files.length > 1) {
      fail("Pilih satu PDF saja.");
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    wait("Membaca file…");
    fail("");
    const added: Source[] = [];
    const rejected: string[] = [];
    abort.signal.addEventListener(
      "abort",
      () => {
        for (const s of added) {
          session.current.delete(s);
          release(s);
        }
      },
      { once: true },
    );
    const batch = Array.from(files);
    for (const [i, file] of batch.entries()) {
      if (abort.signal.aborted) return;
      wait("Membaca file " + (i + 1) + " dari " + batch.length + "…");
      try {
        if (!file.size) {
          rejected.push(file.name + " kosong.");
          continue;
        }
        const item = await read(
          mixed ? await imageAsPdf(file, abort.signal, wait) : file,
          image,
        );
        if (item.pdf && !exporting && (await isEncrypted(item.pdf))) {
          release(item);
          rejected.push(
            file.name +
              " dilindungi dari perubahan. Gunakan salinan tanpa proteksi.",
          );
          continue;
        }
        if (merging || compressing) {
          // Only the thumbnail and page count are needed until export.
          release(item);
          delete item.pdf;
        }
        if (abort.signal.aborted) {
          release(item);
          return;
        }
        session.current.add(item);
        added.push(item);
      } catch (reason) {
        rejected.push(
          image || (mixed && file.type.startsWith("image/"))
            ? file.name +
                " tidak bisa dibaca. Gunakan gambar JPG, PNG, atau WebP."
            : file.name +
                (reason instanceof Error && reason.name === "PasswordException"
                  ? " membutuhkan kata sandi."
                  : " tidak bisa dibaca. Periksa format dan kondisi file."),
        );
      }
    }
    if (abort.signal.aborted) return;
    let list = [...items, ...added];
    if (merging && order) arrange([...order, ...added.flatMap(pagesOf)]);
    if (splitting && added.length && list.length > 1) {
      // Pages are picked from one document, so append the new files to it.
      try {
        const { blob, count } = await merge(list, "gabung", abort.signal, wait);
        const joined = await read(
          new File([blob], list[0].file.name, { type: "application/pdf" }),
          false,
        );
        if (abort.signal.aborted) {
          release(joined);
          return;
        }
        if (first) {
          const last = count === total + 1 ? count : total + 1 + "-" + count;
          if (order)
            arrange([
              ...order.map(({ page }) => ({ source: joined, page })),
              ...pagesOf(joined).slice(total),
            ]);
          range(
            pageCount === total && opt.mode === "select" && groups.length === 1
              ? "1-" + count
              : [input.trim(), last].filter(Boolean).join(","),
          );
        }
        for (const s of list) {
          session.current.delete(s);
          release(s);
        }
        session.current.add(joined);
        list = [joined];
      } catch (reason) {
        if (abort.signal.aborted) return;
        for (const s of added) {
          session.current.delete(s);
          release(s);
        }
        controller.current = null;
        fail(
          reason instanceof Error
            ? reason.message
            : "File gagal ditambahkan. Coba lagi.",
        );
        wait("");
        return;
      }
    }
    if (!first && added.length) {
      const item = added[0];
      const { count } = list[0];
      range(count === 1 ? "1" : "1-" + count);
      rename(
        item.file.name.replace(/\.[^.]*$/, "") +
          ["-gabung", "-pisah", "-kompres", "", "", "-ttd"][id],
      );
    }
    if (rejected.length)
      fail(rejected.join(" ") + " Pilih ulang file yang bermasalah.");
    controller.current = null;
    replace(list);
    wait("");
  }
  const open = useEffectEvent(() => void load(carried));
  useEffect(() => {
    // Wait a tick so a remount can cancel this before any file is read.
    const timer = setTimeout(open);
    return () => clearTimeout(timer);
  }, []);
  function move(from: number, to: number) {
    highlight(-1);
    drag.current = -1;
    if (from < 0 || to < 0 || to >= items.length) return;
    const next = items.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    set(next);
    arrange(null);
  }
  async function run() {
    const abort = new AbortController();
    controller.current = abort;
    fail("");
    wait("Memproses file…");
    try {
      let output: Output;
      if (image)
        output = await imagesToPdf(items, opt, name, abort.signal, wait);
      else if (compressing)
        output = await compress(first, name, level, abort.signal, wait);
      else if (splitting)
        output = await split(
          {
            file: first.file,
            total,
            groups: groups.map((g) => g.map((n) => pages[n - 1].page)),
            name: splitName(name),
          },
          abort.signal,
          wait,
        );
      else if (merging)
        output = await merge(
          items,
          name,
          abort.signal,
          wait,
          order?.map((p) => [items.indexOf(p.source), p.page]),
        );
      else if (exporting)
        output = await pdfToImages(
          first.pdf!,
          groups[0],
          opt,
          imageName(name),
          abort.signal,
          wait,
        );
      else output = await signPdf(first, ink, name, abort.signal, wait);
      if (!abort.signal.aborted) {
        result(output);
        window.scrollTo(0, 0);
      }
    } catch (reason) {
      if (!abort.signal.aborted)
        fail(
          reason instanceof Error
            ? reason.message
            : "File gagal diproses. Coba kurangi ukuran atau jumlah halaman.",
        );
    } finally {
      if (controller.current === abort) wait("");
    }
  }
  function options(
    key: keyof Settings,
    label: string,
    choices: Record<string, string>,
  ) {
    return (
      <label>
        {label}
        <select
          value={opt[key]}
          onChange={(e) =>
            update({
              ...opt,
              [key]:
                typeof opt[key] === "number"
                  ? Number(e.target.value)
                  : e.target.value,
            })
          }
        >
          {Object.entries(choices).map(([v, l]) => (
            <option value={v} key={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const invalid =
    (namedPdf && !pdfName(name)) ||
    (splitting && (!groups.length || !splitName(name))) ||
    (exporting && (!pageCount || !imageName(name)));
  if (out)
    return (
      <Result
        signed={sign}
        compressed={compressing}
        downloaded={() => onDirty(false)}
        out={out}
        original={first}
        edit={() => {
          onDirty(true);
          result(undefined);
        }}
        reset={() => {
          session.current.forEach(release);
          session.current.clear();
          fail("");
          replace([]);
        }}
      >
        <Continue id={id} out={out} titles={titles} next={next} />
      </Result>
    );
  return (
    <section className="editor">
      <input
        type="file"
        hidden
        multiple={adding}
        ref={picker}
        accept={[
          ...(image ? [] : ["application/pdf"]),
          ...(image || mixed ? imageTypes : []),
        ].join(",")}
        onChange={(e) => {
          void load(e.target.files);
          e.target.value = "";
        }}
      />
      {back}
      <div className="heading">
        <h1>
          {title}
          <b />
        </h1>
        <div className="heading-actions">
          {first && (choosingPages || sign) && (
            <button
              className="outline"
              onClick={() => {
                release(first);
                session.current.delete(first);
                replace([]);
                fail("");
              }}
            >
              Ganti file
            </button>
          )}
          {first && adding && (
            <button
              className={image ? "outline add-images" : "outline"}
              aria-label={image ? "Tambah gambar" : undefined}
              onClick={() => picker.current?.click()}
            >
              <Plus />
              {image ? (
                <>
                  Tambah<span>gambar</span>
                </>
              ) : (
                "Tambah file"
              )}
            </button>
          )}
        </div>
        <p>
          {!first
            ? desc
            : many
              ? image
                ? "Seret gambar untuk mengatur urutan. Ketuk gambar untuk melihat pratinjau."
                : byPage
                  ? "Susun halaman dari semua file."
                  : "Seret file untuk mengubah urutan."
              : first.file.name}
        </p>
      </div>
      {error && <p role="alert">{error}</p>}
      {!first ? (
        <>
          <section
            className={"drop " + (over ? "over" : "")}
            onDragOver={(e) => {
              e.preventDefault();
              hover(true);
            }}
            onDragLeave={() => hover(false)}
            onDrop={(e) => {
              e.preventDefault();
              hover(false);
              void load(e.dataTransfer.files);
            }}
          >
            <Stamp />
            <h2 className="desk">
              Tarik dan lepas{" "}
              {image ? "gambar" : mixed ? "PDF atau gambar" : "file PDF"} di
              sini
            </h2>
            <h2 className="mob">
              Pilih {image ? "gambar" : mixed ? "PDF atau gambar" : "PDF"} dari
              perangkatmu
            </h2>
            <p className="desk">atau</p>
            <button className="primary" onClick={() => picker.current?.click()}>
              <Folder />
              {image ? "Pilih gambar" : mixed ? "Pilih file" : "Pilih file PDF"}
            </button>
            <p>
              {image
                ? "JPG, PNG, atau WebP"
                : merging
                  ? "Pilih minimal 2 file. PDF, JPG, PNG, atau WebP."
                  : splitting
                    ? "PDF, JPG, PNG, atau WebP. Beberapa file akan digabung dulu."
                    : "Pilih satu file PDF."}
            </p>
          </section>
          <small>
            <ShieldCheck /> File diproses di perangkatmu tanpa diunggah ke
            server.
          </small>
        </>
      ) : (
        <div
          className={
            "workspace " +
            (sign ? "signing" : merging ? "merging" : image ? "images" : "")
          }
          onDragOver={(e) => {
            if (adding && e.dataTransfer.types.includes("Files"))
              e.preventDefault();
          }}
          onDrop={(e) => {
            if (adding && e.dataTransfer.files.length) {
              e.preventDefault();
              void load(e.dataTransfer.files);
            }
          }}
        >
          {splitting ? (
            <PageSorter
              sources={items}
              pages={pages}
              move={movePage}
              reset={order ? () => sortPages(pagesOf(first)) : undefined}
              selection={{
                pages: new Set(groups.flat()),
                locked: opt.mode === "each",
                toggle: (n) =>
                  range(togglePage(groups, n, opt.mode === "select")),
                all: () => range(total === 1 ? "1" : "1-" + total),
                none: () => range(""),
              }}
            />
          ) : exporting ? (
            <PagePicker
              scale={opt.scale}
              source={first}
              groups={groups}
              change={range}
            />
          ) : sign ? (
            <Sign source={first} ink={ink} change={change} />
          ) : (
            <div>
              {merging && (
                <div className="arrange" role="group" aria-label="Urutkan">
                  <button
                    aria-pressed={!byPage}
                    onClick={() => showPages(false)}
                  >
                    Per file
                  </button>
                  <button aria-pressed={byPage} onClick={() => showPages(true)}>
                    Per halaman
                  </button>
                </div>
              )}
              {merging && byPage ? (
                <PageSorter
                  sources={items}
                  pages={pages}
                  move={movePage}
                  reset={
                    order ? () => sortPages(items.flatMap(pagesOf)) : undefined
                  }
                />
              ) : (
                <>
                  {order && (
                    <p className="hint">
                      Halaman sudah diurutkan manual. Memindahkan file akan
                      mengembalikan urutan halaman.
                    </p>
                  )}
                  <div className={many ? "list" : "single"}>
                    {items.map((s, i) => (
                      <article
                        key={i}
                        aria-label={s.file.name}
                        className={i === target ? "drop-target" : ""}
                        draggable={many}
                        onDragStart={(e) => {
                          drag.current = i;
                          e.dataTransfer.setData("text/plain", String(i));
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => {
                          drag.current = -1;
                          highlight(-1);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (drag.current >= 0) highlight(i);
                        }}
                        onDrop={(e) => {
                          if (drag.current >= 0) {
                            e.preventDefault();
                            move(drag.current, i);
                          }
                        }}
                      >
                        {many && (
                          <div
                            className="grip"
                            onPointerDown={(e) => {
                              if (e.pointerType === "mouse") return;
                              const el = e.currentTarget;
                              el.setPointerCapture(e.pointerId);
                              el.onpointermove = (ev) => {
                                const row = document
                                  .elementFromPoint(ev.clientX, ev.clientY)
                                  ?.closest("article");
                                highlight(
                                  row
                                    ? Array.from(
                                        row.parentElement!.children,
                                      ).indexOf(row)
                                    : -1,
                                );
                              };
                              el.onlostpointercapture = () => {
                                highlight(-1);
                                el.onpointermove = null;
                                el.onpointerup = null;
                              };
                              el.onpointerup = (ev) => {
                                const target = document
                                  .elementFromPoint(ev.clientX, ev.clientY)
                                  ?.closest("article");
                                if (target)
                                  move(
                                    i,
                                    Array.from(
                                      target.parentElement!.children,
                                    ).indexOf(target),
                                  );
                              };
                            }}
                          >
                            <GripVertical />
                            {String(i + 1).padStart(2, "0")}
                          </div>
                        )}
                        {image ? (
                          <ImagePreview source={s} settings={opt} index={i} />
                        ) : (
                          <div className="thumb">
                            <img
                              src={s.thumb}
                              draggable={false}
                              alt={"Halaman pertama " + s.file.name}
                            />
                          </div>
                        )}
                        <div className="details">
                          <strong>{s.file.name}</strong>
                          <p>
                            {image ? (
                              <>
                                {s.rotation % 180
                                  ? s.dimensions?.height
                                  : s.dimensions?.width}{" "}
                                ×{" "}
                                {s.rotation % 180
                                  ? s.dimensions?.width
                                  : s.dimensions?.height}{" "}
                                px
                              </>
                            ) : (
                              s.count + " halaman"
                            )}
                          </p>
                        </div>
                        <div className="actions">
                          {many && (
                            <>
                              <button
                                aria-label="Majukan"
                                disabled={!i}
                                onClick={() => move(i, i - 1)}
                              >
                                <ChevronLeft />
                              </button>
                              <button
                                aria-label="Mundurkan"
                                disabled={i === items.length - 1}
                                onClick={() => move(i, i + 1)}
                              >
                                <ChevronRight />
                              </button>
                            </>
                          )}
                          {image && (
                            <button
                              aria-label="Putar"
                              onClick={() =>
                                set(
                                  items.map((a) =>
                                    a === s
                                      ? {
                                          ...s,
                                          rotation: (s.rotation + 90) % 360,
                                        }
                                      : a,
                                  ),
                                )
                              }
                            >
                              <RotateCw />
                            </button>
                          )}
                          <button
                            aria-label="Hapus"
                            onClick={() => {
                              release(s);
                              for (const a of session.current)
                                if (a === s || (image && a.thumb === s.thumb))
                                  session.current.delete(a);
                              if (order)
                                arrange(order.filter((p) => p.source !== s));
                              replace(items.filter((a) => a !== s));
                            }}
                          >
                            <Trash2 />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          <aside>
            {!sign && (
              <>
                <h2>{many ? "Ringkasan" : "Pengaturan"}</h2>
                {many && (
                  <div className="stats" aria-live="polite">
                    <p>
                      Jumlah file <span>{items.length}</span>
                    </p>
                    <p>
                      Total halaman <span>{total}</span>
                    </p>
                  </div>
                )}
                {splitting &&
                  options("mode", "Mode", {
                    select: "Ambil halaman",
                    group: "Pisah per rentang",
                    each: "Setiap halaman",
                  })}
                {selection && opt.mode !== "each" && (
                  <label>
                    Halaman
                    <input
                      value={input}
                      placeholder="1-3,5"
                      aria-invalid={!!selection?.error}
                      aria-describedby="range-help"
                      onChange={(e) => range(e.target.value)}
                    />
                    <span
                      id="range-help"
                      aria-live="polite"
                      className={selection.error ? "split-error" : "hint"}
                    >
                      {selection.error ||
                        (opt.mode === "group"
                          ? "Pisahkan tiap kelompok dengan koma, misalnya 1-2,5."
                          : "Pilih halaman di pratinjau atau ketik rentang.")}
                    </span>
                  </label>
                )}
                {splitting && !!groups.length && (
                  <GroupPreview groups={groups} />
                )}
                {image && (
                  <>
                    {options("paper", "Ukuran kertas", {
                      A4: "A4",
                      original: "Sesuai gambar",
                    })}
                    {opt.paper === "A4" &&
                      options("orientation", "Orientasi", {
                        auto: "Otomatis",
                        P: "Potret",
                        L: "Lanskap",
                      })}
                    {options("margin", "Margin", {
                      0: "Tanpa margin",
                      16: "Kecil (16 pt)",
                      36: "Besar (36 pt)",
                    })}
                  </>
                )}
                {exporting && (
                  <>
                    {options("format", "Format", { jpg: "JPG", png: "PNG" })}
                    {options("scale", "Resolusi", {
                      1: "72 dpi",
                      2: "144 dpi",
                      3: "216 dpi",
                    })}
                    {opt.format === "jpg" && (
                      <label>
                        Kualitas JPG · {opt.quality}%
                        <input
                          type="range"
                          min="1"
                          max="100"
                          value={opt.quality}
                          onChange={(e) =>
                            update({ ...opt, quality: e.target.valueAsNumber })
                          }
                        />
                      </label>
                    )}
                    {!!pageCount && (
                      <div className="split-summary" role="status">
                        {pageCount} {opt.format.toUpperCase()}
                        {pageCount > 1 ? " dalam ZIP" : ""}
                      </div>
                    )}
                  </>
                )}
                {compressing && (
                  <CompressionOptions
                    bytes={first.file.size}
                    level={level}
                    choose={choose}
                  />
                )}
              </>
            )}
            <label>
              Nama file hasil
              <span className="pdf-name">
                <input
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                  onBlur={() => {
                    if (namedPdf) rename(pdfName(name));
                    if (splitting) rename(splitName(name));
                    if (exporting) rename(imageName(name));
                  }}
                />
                {exporting && (
                  <span>.{pageCount > 1 ? "zip" : opt.format}</span>
                )}
                {namedPdf && <span>.pdf</span>}
                {splitting && (
                  <span>{groups.length > 1 ? ".zip" : ".pdf"}</span>
                )}
              </span>
            </label>
            {merging && items.length < 2 && (
              <p className="hint">
                Tambahkan satu PDF atau gambar lagi untuk menggabungkan file.
              </p>
            )}
            {((namedPdf && !pdfName(name)) ||
              (splitting && !splitName(name)) ||
              (exporting && !imageName(name))) && (
              <p className="hint">Isi nama file hasil.</p>
            )}
            <button
              className="primary"
              disabled={
                !!busy ||
                invalid ||
                !name.trim() ||
                (merging && items.length < 2) ||
                (sign && !ink.length)
              }
              onClick={run}
            >
              {image
                ? "Buat PDF"
                : exporting
                  ? "Buat gambar"
                  : sign
                    ? "Terapkan tanda tangan"
                    : title}
              {!sign && <ArrowRight />}
            </button>
            {mixed && (
              <p className="hint">
                Gambar yang ditambahkan otomatis menjadi halaman A4.
              </p>
            )}
            {(merging || splitting || sign) && (
              <p className="hint">
                Formulir interaktif dan tanda tangan digital mungkin tidak
                berfungsi setelah PDF diproses.
              </p>
            )}
            {privacy}
          </aside>
        </div>
      )}
      {busy && (
        <Processing
          text={busy}
          cancel={() => {
            controller.current?.abort();
            wait("");
          }}
        />
      )}
    </section>
  );
}
