import {
  useState,
  useEffect,
  useRef,
  lazy,
  Suspense,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  ChevronDown,
  Sun,
  Moon,
  Globe,
  Menu,
  X,
} from "lucide-react";
import { Mark, Stack } from "./Art";
import "@fontsource-variable/geist/index.css";
import "./App.css";
const Editor = lazy(() => import("./Editor"));
const tools = [
  [
    "gabung-pdf",
    "Gabung PDF",
    "Satukan beberapa PDF jadi satu file.",
    "Satukan file PDF.",
    "Satukan PDF dan gambar sesuai urutan yang kamu pilih.",
  ],
  [
    "pisah-pdf",
    "Pisah PDF",
    "Pisahkan halaman pilihan dari PDF.",
    "Pisahkan halaman.",
    "Pilih halaman dari PDF atau gambar untuk disimpan sebagai PDF.",
  ],
  [
    "kompres-pdf",
    "Kompres PDF",
    "Perkecil ukuran file PDF.",
    "Perkecil ukuran file.",
    "Perkecil ukuran PDF sambil mempertahankan teks.",
  ],
  [
    "gambar-ke-pdf",
    "Gambar ke PDF",
    "Ubah foto atau gambar menjadi PDF.",
    "Ubah foto jadi PDF.",
    "Susun gambar sesuai urutan yang kamu pilih.",
  ],
  [
    "pdf-ke-gambar",
    "PDF ke Gambar",
    "Simpan halaman sebagai JPG atau PNG.",
    "Simpan ke JPG atau PNG.",
    "Pilih halaman dan format gambar hasil.",
  ],
  [
    "tanda-tangan",
    "Tanda Tangan",
    "Tambahkan tanda tangan ke PDF.",
    "Tanda tangani PDF.",
    "Tambahkan tanda tangan visual ke dokumenmu.",
  ],
];
const info = {
  Tentang:
    "DotPDF menyediakan enam alat untuk mengolah PDF di browser. Kamu bisa menggunakannya tanpa membuat akun.",
  Privasi:
    "Dokumen dan tanda tangan diproses di perangkatmu. Unduh hasil sebelum menutup atau memuat ulang halaman. DotPDF hanya menyimpan preferensi tema.",
  Bantuan:
    "Pilih alat, pilih file dari perangkat, lalu periksa pratinjau dan pengaturan. PDF yang dilindungi sandi belum didukung. Jika perangkat melambat, coba kurangi jumlah halaman.",
  Bahasa: "Bahasa Indonesia adalah bahasa yang tersedia saat ini.",
};
const description = document.querySelector<HTMLMetaElement>(
  'meta[name="description"]',
);
const homeDescription = description?.content ?? "";
const route = () => tools.findIndex((t) => location.pathname === "/" + t[0]);
export default function App() {
  const [id, setId] = useState(route),
    [dark, setDark] = useState(() => localStorage.theme === "dark"),
    [menu, toggle] = useState(false),
    [topic, setTopic] = useState<keyof typeof info>("Tentang");
  const modal = useRef<HTMLDialogElement>(null);
  const dirty = useRef(false);
  // Files passed from one tool's result to the next tool.
  const [carried, carry] = useState<File[]>([]);
  function show(t: keyof typeof info) {
    toggle(false);
    setTopic(t);
    modal.current?.showModal();
  }
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    function pop() {
      if (
        dirty.current &&
        !confirm(
          "Tinggalkan pekerjaan ini? Perubahan yang belum diunduh akan hilang.",
        )
      ) {
        history.pushState(null, "", "/" + tools[id][0]);
        return;
      }
      dirty.current = false;
      carry([]);
      setId(route());
      toggle(false);
    }
    function close(e: Event) {
      if (!(e.target as Element).closest("nav")) toggle(false);
    }
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") toggle(false);
    }
    function warn(e: BeforeUnloadEvent) {
      if (dirty.current) e.preventDefault();
    }
    document.title =
      id < 0 ? "DotPDF · Alat PDF gratis" : tools[id][1] + " · DotPDF";
    if (description)
      description.content = id < 0 ? homeDescription : tools[id][4];
    window.scrollTo(0, 0);
    window.addEventListener("popstate", pop);
    // Check containment before React swaps the menu icon and detaches the click target.
    document.addEventListener("click", close, true);
    document.addEventListener("keydown", esc);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("popstate", pop);
      document.removeEventListener("click", close, true);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("beforeunload", warn);
    };
  }, [id]);
  function link(n: number, content: ReactNode, cls = "") {
    const path = n < 0 ? "/" : "/" + tools[n][0];
    return (
      <a
        key={n}
        href={path}
        className={cls}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          toggle(false);
          if (n === id) return;
          if (
            dirty.current &&
            !confirm(
              "Tinggalkan pekerjaan ini? Perubahan yang belum diunduh akan hilang.",
            )
          )
            return;
          dirty.current = false;
          carry([]);
          history.pushState(null, "", path);
          setId(n);
        }}
      >
        {content}
      </a>
    );
  }
  return (
    <>
      <header>
        {link(
          -1,
          <>
            DotPDF
            <b />
          </>,
          "logo",
        )}
        <nav>
          <button
            className="desk"
            aria-expanded={menu}
            onClick={() => toggle(!menu)}
          >
            Semua alat <ChevronDown size={16} />
          </button>
          <button className="desk" onClick={() => show("Tentang")}>
            Tentang
          </button>
          <button className="desk lang" onClick={() => show("Bahasa")}>
            <Globe size={17} /> ID
          </button>
          <button aria-label="Ubah tema" onClick={() => setDark(!dark)}>
            {dark ? <Moon /> : <Sun />}
          </button>
          <button
            aria-label="Menu"
            aria-expanded={menu}
            className="mob"
            onClick={() => toggle(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
          {menu && (
            <section className="dropdown">
              {tools.map((t, n) => link(n, t[1]))}
              <button onClick={() => show("Tentang")}>Tentang</button>
            </section>
          )}
        </nav>
      </header>
      <main key={id}>
        {id < 0 ? (
          <>
            <section className="hero">
              <h1>
                Olah PDF langsung
                <br />
                di perangkatmu
                <b />
              </h1>
              <p>Gabung, pisah, atau kompres PDF gratis tanpa perlu daftar.</p>
              <Stack />
            </section>
            <section className="cards">
              {tools.map((t, n) =>
                link(
                  n,
                  <>
                    <Mark id={n} />
                    <ArrowUpRight className="arrow" size={19} />
                    <h2>{t[1]}</h2>
                    <p className="desk">{t[2]}</p>
                    <p className="mob">{t[3]}</p>
                  </>,
                  "card",
                ),
              )}
            </section>
          </>
        ) : (
          <Suspense fallback={<p>Memuat alat…</p>}>
            <Editor
              id={id}
              title={tools[id][1]}
              desc={tools[id][4]}
              back={link(
                -1,
                <>
                  <ArrowLeft size={17} /> Semua alat
                </>,
                "back",
              )}
              onDirty={(v) => (dirty.current = v)}
              carried={carried}
              titles={tools.map((t) => t[1])}
              next={(n, files) => {
                dirty.current = false;
                carry(files);
                history.pushState(null, "", "/" + tools[n][0]);
                setId(n);
              }}
            />
          </Suspense>
        )}
      </main>
      <footer>
        © 2026 DotPDF<button onClick={() => show("Privasi")}>Privasi</button>
        <button onClick={() => show("Bantuan")}>Bantuan</button>
      </footer>
      <dialog ref={modal}>
        <button
          className="close"
          aria-label="Tutup"
          onClick={() => modal.current?.close()}
        >
          <X />
        </button>
        <h2>{topic}</h2>
        <p>{info[topic]}</p>
      </dialog>
    </>
  );
}
