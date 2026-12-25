import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import type { Output } from "./pdf";
import { openResult } from "./results";
import "./Share.css";

// Chrome rejects more files than this in one share.
const limit = 10;
const manual = "Unduh hasilnya, lalu lampirkan di WhatsApp.";

export default function Share({ out }: { out: Output }) {
  const count = out.files?.length ?? 1;
  const supported = "canShare" in navigator && count <= limit;
  const [files, prepare] = useState<File[]>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    if (!supported) return;
    let active = true;
    // Browsers open the share menu only right after a tap, so unpack early.
    openResult(out)
      .catch(() => [])
      .then((list) => {
        if (active) prepare(list);
      });
    return () => {
      active = false;
    };
  }, [out, supported]);

  if (count > limit)
    return (
      <p className="share-note">
        Maksimal {limit} file sekali berbagi. {manual}
      </p>
    );
  if (!supported || (files && !(files.length && navigator.canShare({ files }))))
    return (
      <p className="share-note">
        Browser ini belum bisa membagikan file. {manual}
      </p>
    );
  async function share() {
    wait(true);
    fail("");
    try {
      await navigator.share({ files });
    } catch (reason) {
      // Closing the menu is not a failure.
      if (!(reason instanceof DOMException && reason.name === "AbortError"))
        fail("File gagal dibagikan. " + manual);
    }
    wait(false);
  }
  return (
    <div className="share">
      <button
        className="outline"
        disabled={!files || busy}
        onClick={() => void share()}
      >
        <Share2 />
        Bagikan ke WhatsApp dan lainnya
      </button>
      <p className="share-note">
        {count > 1 ? count + " file dibagikan tanpa ZIP. " : ""}
        Pilih WhatsApp di menu yang muncul.
      </p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
