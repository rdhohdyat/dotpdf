import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Check, ChevronLeft, ChevronRight, GripVertical } from "lucide-react";
import { pageThumb, type PageRef, type Source } from "./pdf";
import "./Split.css";
import "./PageSorter.css";

function Thumbnail({ source, page }: PageRef) {
  const [src, setSrc] = useState("");
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let abort = new AbortController();
    // Render a page only while it is near the screen. Long documents stay light.
    const observer = new IntersectionObserver(
      ([entry]) => {
        abort.abort();
        if (!entry.isIntersecting) return;
        const { signal } = (abort = new AbortController());
        pageThumb(source, page, signal)
          .then((url) => {
            if (signal.aborted) return;
            setSrc(url);
            observer.disconnect();
          })
          .catch(() => {
            if (!signal.aborted) setSrc("error");
          });
      },
      { rootMargin: "600px" },
    );
    observer.observe(box.current!);
    return () => {
      abort.abort();
      observer.disconnect();
    };
  }, [source, page]);
  return (
    <span className="page-preview" ref={box}>
      {src === "error" ? (
        "Pratinjau tidak tersedia"
      ) : src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        "Memuat…"
      )}
    </span>
  );
}

export default function PageSorter({
  sources,
  pages,
  move,
  reset,
  selection,
}: {
  sources: Source[];
  pages: PageRef[];
  move: (from: number, to: number) => void;
  // Only present when the pages are not in their original order.
  reset?: () => void;
  selection?: {
    pages: Set<number>;
    locked: boolean;
    toggle: (position: number) => void;
    all: () => void;
    none: () => void;
  };
}) {
  const [drag, setDrag] = useState<{ from: number; to: number }>();
  const [message, announce] = useState("");
  const cancel = useRef<() => void>(undefined);
  const dragged = useRef(false);
  useEffect(() => () => cancel.current?.(), []);

  function place(from: number, to: number) {
    move(from, to);
    announce("Halaman dipindahkan ke posisi " + (to + 1) + ".");
  }
  function start(e: PointerEvent<HTMLElement>, from: number) {
    const hit = e.target as Element;
    if (!e.isPrimary || e.button !== 0 || cancel.current) return;
    // Touch drags start on the handle, so the rest of the card still scrolls the page.
    if (
      e.pointerType === "mouse"
        ? hit.closest(".page-step")
        : !hit.closest(".page-grip")
    )
      return;
    const card = e.currentTarget,
      grid = card.parentElement!,
      cards = Array.from(grid.children) as HTMLElement[],
      { pointerId, pageX, pageY } = e,
      listeners = new AbortController(),
      options = { signal: listeners.signal };
    let x = e.clientX,
      y = e.clientY,
      to = from,
      active = false,
      frame = 0;
    dragged.current = false;

    function update() {
      card.style.transform = `translate(${x + scrollX - pageX}px, ${y + scrollY - pageY}px)`;
      const box = grid.getBoundingClientRect();
      let nearest = from,
        shortest = Infinity;
      for (const [i, c] of cards.entries()) {
        const distance = Math.hypot(
          box.left + c.offsetLeft + c.offsetWidth / 2 - x,
          box.top + c.offsetTop + c.offsetHeight / 2 - y,
        );
        if (distance < shortest) {
          shortest = distance;
          nearest = i;
        }
      }
      if (nearest !== to) {
        to = nearest;
        setDrag({ from, to });
      }
    }
    function scroll() {
      const box = grid.getBoundingClientRect(),
        edge = 80;
      // Stop at the grid. The moved card would otherwise keep extending the page.
      const up = y < edge && box.top < edge,
        down = y > innerHeight - edge && box.bottom > innerHeight - edge;
      if (up || down) {
        scrollBy(0, (up ? y - edge : y - innerHeight + edge) / 4);
        update();
      }
      frame = requestAnimationFrame(scroll);
    }
    function finish(commit: boolean) {
      listeners.abort();
      cancelAnimationFrame(frame);
      cancel.current = undefined;
      card.style.transform = "";
      setDrag(undefined);
      if (commit && active && to !== from) place(from, to);
    }
    cancel.current = () => finish(false);
    window.addEventListener(
      "pointermove",
      (ev) => {
        if (ev.pointerId !== pointerId) return;
        x = ev.clientX;
        y = ev.clientY;
        if (!active) {
          if (Math.hypot(ev.pageX - pageX, ev.pageY - pageY) < 6) return;
          active = dragged.current = true;
          card.setPointerCapture(pointerId);
          setDrag({ from, to });
          frame = requestAnimationFrame(scroll);
        }
        update();
      },
      options,
    );
    window.addEventListener(
      "pointerup",
      (ev) => {
        if (ev.pointerId === pointerId) finish(true);
      },
      options,
    );
    window.addEventListener("pointercancel", () => finish(false), options);
    window.addEventListener(
      "keydown",
      (ev) => {
        if (ev.key === "Escape") finish(false);
      },
      options,
    );
  }
  function step(button: HTMLButtonElement, from: number, to: number) {
    place(from, to);
    // The card moves in the page, so keep keyboard focus on its button.
    requestAnimationFrame(() => {
      const other =
        button.parentElement!.querySelector<HTMLButtonElement>(
          ".page-step:enabled",
        );
      (button.disabled ? other : button)?.focus();
    });
  }

  return (
    <section
      className={"page-sorter" + (drag ? " sorting" : "")}
      aria-label="Urutkan halaman"
    >
      <div className="pick-tools">
        <strong>
          {selection
            ? selection.pages.size + " dari " + pages.length + " halaman"
            : pages.length + " halaman"}
        </strong>
        {reset && <button onClick={reset}>Urutan awal</button>}
        {selection && !selection.locked && (
          <>
            <button onClick={selection.all}>Pilih semua</button>
            <button onClick={selection.none}>Kosongkan</button>
          </>
        )}
      </div>
      <p className="hint sort-hint">
        <span className="desk">Seret halaman untuk mengubah urutan.</span>
        <span className="mob">
          Tahan ikon titik lalu geser untuk mengubah urutan.
        </span>
      </p>
      <div className="sort-grid">
        {pages.map(({ source, page }, i) => {
          const checked = selection?.pages.has(i + 1);
          const content = (
            <>
              <Thumbnail source={source} page={page} />
              <span className="page-label">
                Halaman {i + 1}
                {checked && <Check size={17} />}
              </span>
            </>
          );
          const origin =
            sources.length > 1
              ? "Hal. " + page + " · " + source.file.name
              : page !== i + 1
                ? "Asal hal. " + page
                : "";
          return (
            <div
              key={sources.indexOf(source) + "-" + page}
              className={
                "page-card" +
                (checked ? " checked" : "") +
                (drag?.from === i ? " dragging" : "") +
                (drag && drag.to === i && drag.from !== i
                  ? drag.to < drag.from
                    ? " drop-before"
                    : " drop-after"
                  : "")
              }
              onPointerDown={(e) => start(e, i)}
              onClickCapture={(e) => {
                // Dropping a card must not also select it.
                if (dragged.current) e.stopPropagation();
                dragged.current = false;
              }}
            >
              {selection ? (
                <button
                  className="page-pick"
                  aria-label={"Halaman " + (i + 1)}
                  aria-pressed={checked}
                  aria-disabled={selection.locked}
                  onClick={() => {
                    if (!selection.locked) selection.toggle(i + 1);
                  }}
                >
                  {content}
                </button>
              ) : (
                <div className="page-pick">{content}</div>
              )}
              <span className="page-origin" title={origin}>
                {origin}
              </span>
              <div className="page-move">
                <span className="page-grip" aria-hidden="true">
                  <GripVertical size={18} />
                </span>
                <button
                  className="page-step"
                  aria-label={"Majukan halaman " + (i + 1)}
                  disabled={!i}
                  onClick={(e) => step(e.currentTarget, i, i - 1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  className="page-step"
                  aria-label={"Mundurkan halaman " + (i + 1)}
                  disabled={i === pages.length - 1}
                  onClick={(e) => step(e.currentTarget, i, i + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <span className="sr-only" role="status">
        {message}
      </span>
    </section>
  );
}
