import type { Output } from "./pdf";

const types: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
};
export const extension = (name: string) =>
  name.split(".").pop()?.toLowerCase() ?? "";

// Return the result as files, taking the given names out of a ZIP.
export async function openResult(out: Output, names = out.files ?? []) {
  if (!out.files)
    return [
      new File([out.blob], out.name, {
        type: types[extension(out.name)] ?? out.blob.type,
      }),
    ];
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
