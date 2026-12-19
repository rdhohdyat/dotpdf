import JSZip from "jszip";
self.onmessage = async ({
  data,
}: MessageEvent<{ name: string; blob: Blob }[]>) => {
  try {
    const zip = new JSZip();
    for (const { name, blob } of data) zip.file(name, await blob.arrayBuffer());
    self.postMessage(await zip.generateAsync({ type: "blob" }));
  } catch {
    self.postMessage(null);
  }
};
