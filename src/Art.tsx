import {
  File,
  PenTool,
  Image as Photo,
  ArrowRight,
  Check,
  Plus,
} from "lucide-react";
import { useEffect, useRef } from "react";
export function Mark({ id }: { id: number }) {
  return (
    <span className={"mark m" + id} aria-hidden>
      {id === 0 ? (
        <>
          <Sheets />
          <Plus />
        </>
      ) : id === 1 ? (
        <>
          <File />
          <i />
        </>
      ) : id === 2 ? (
        <>
          <svg
            viewBox="0 0 46 46"
            stroke="currentColor"
            fill="none"
            style={{ strokeWidth: 2.4 }}
          >
            <path d="M2 2l13 13H6M15 15V6M44 2L31 15h9M31 15V6M2 44l13-13H6M15 31v9M44 44L31 31h9M31 31v9" />
          </svg>
          <b />
        </>
      ) : id === 5 ? (
        <>
          <svg viewBox="0 0 58 30">
            <path
              stroke="var(--red)"
              strokeWidth="3"
              fill="none"
              d="M1 28Q39 -10 21 17T34 20Q32 26 42 20H55"
            />
          </svg>
          <PenTool />
        </>
      ) : (
        <>
          {id === 3 ? <Photo /> : <File />}
          <ArrowRight />
          {id === 3 ? <File /> : <Photo />}
        </>
      )}
    </span>
  );
}
export function Stack() {
  const art = useRef<SVGSVGElement>(null);
  useEffect(() => {
    // Sheets shift with the mouse at different depths. CSS turns this off for reduced motion.
    function follow(e: PointerEvent) {
      if (e.pointerType !== "mouse") return;
      const { style } = art.current!;
      style.setProperty("--x", String((e.clientX / innerWidth) * 2 - 1));
      style.setProperty("--y", String((e.clientY / innerHeight) * 2 - 1));
    }
    window.addEventListener("pointermove", follow);
    return () => window.removeEventListener("pointermove", follow);
  }, []);
  return (
    <svg ref={art} className="stack" viewBox="0 0 304 210" aria-hidden="true">
      <defs>
        {[14, 4, 3].map((s, i) => (
          <pattern
            key={i}
            id={"p" + i}
            width={s}
            height={s}
            patternUnits="userSpaceOnUse"
            patternTransform={i ? "rotate(32)" : ""}
          >
            <circle
              cx={s / 2}
              cy={s / 2}
              r={i === 2 ? 1.23 : 0.8}
              fill={i ? "#111" : "currentColor"}
              opacity={i ? 1 : 0.28}
            />
          </pattern>
        ))}
      </defs>
      <rect width="304" height="210" fill="url(#p0)" />
      <g stroke="currentColor" strokeWidth="1.3" fill="none">
        {[
          "M0 7h14M7 0v14",
          "M290 7h14M297 0v14",
          "M0 203h14M7 196v14",
          "M290 203h14M297 196v14",
        ].map((d) => (
          <path key={d} className="cross" d={d} />
        ))}
        <path className="ripple" d="M30 107L152 62l122 45-122 45z" />
        <g className="layer-bottom">
          <path fill="white" d="M30 154L152 109l122 45-122 45z" />
          <path fill="url(#p2)" d="M30 154L152 109l122 45-122 45z" />
        </g>
        <path
          className="layer-middle"
          fill="var(--bg)"
          d="M30 107L152 62l122 45-122 45z"
        />
        <g className="layer-top">
          <path fill="#ff3629" d="M30 59L152 14l78 28 44 17-122 45z" />
          <path fill="url(#p1)" d="M30 59L152 14l78 28 44 17-122 45z" />
          <path
            className="fold"
            fill="white"
            stroke="black"
            d="M230 42v19l44-2z"
          />
        </g>
        <path
          className="guides"
          strokeDasharray="4 4"
          strokeWidth=".9"
          d="M64 21v156M152 0v210M230 24v158"
        />
      </g>
    </svg>
  );
}
export function Stamp({ done = false }: { done?: boolean }) {
  return (
    <div className="stamp" aria-hidden>
      <i>+</i>
      <i>+</i>
      <i>+</i>
      <i>+</i>
      {done ? <File /> : <Sheets />}
      {done ? <Check /> : <Plus />}
    </div>
  );
}

function Sheets() {
  return (
    <svg
      viewBox="0 0 52 52"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
    >
      <path d="M17 3h20l10 10v27H17zM37 3v10h10" />
      <path d="M5 13h20l10 10v26H5zM25 13v10h10" fill="var(--bg)" />
    </svg>
  );
}
