import { levels, type Level } from "./compress";
import "./Compression.css";

function size(bytes: number) {
  return bytes.toLocaleString("id-ID") + " byte";
}

export function CompressionOptions({
  bytes,
  level,
  choose,
}: {
  bytes: number;
  level: Level;
  choose: (value: Level) => void;
}) {
  return (
    <section className="compression">
      <p>
        Ukuran awal <strong>{size(bytes)}</strong>
      </p>
      <fieldset>
        <legend>Tingkat kompresi</legend>
        {levels.map((option) => (
          <label key={option.id}>
            <input
              type="radio"
              name="compression"
              value={option.id}
              checked={level === option.id}
              onChange={() => choose(option.id)}
            />
            <span>
              <strong>{option.label}</strong>
              {option.detail}
            </span>
          </label>
        ))}
      </fieldset>
      <p className="hint">
        Teks tetap bisa dicari dan disalin. Ukuran hasil bergantung pada isi
        PDF.
      </p>
    </section>
  );
}

export function SizeComparison({
  before,
  after,
}: {
  before: number;
  after: number;
}) {
  const saved = before - after;
  const percentage = new Intl.NumberFormat("id-ID", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(saved / before);
  return (
    <dl className="size-comparison">
      <div>
        <dt>Ukuran awal</dt>
        <dd>{size(before)}</dd>
      </div>
      <div>
        <dt>Ukuran hasil</dt>
        <dd>{size(after)}</dd>
      </div>
      {saved > 0 && (
        <div>
          <dt>Penghematan</dt>
          <dd>
            {size(saved)} ({saved / before < 0.001 ? "< 0,1%" : percentage})
          </dd>
        </div>
      )}
    </dl>
  );
}
