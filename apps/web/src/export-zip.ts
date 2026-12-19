import JSZip from "jszip";
import type { Version } from "@shot2react/shared";
import { buildProjectFiles, projectName, type Framework } from "./export-files";

export function buildProjectZip(
  version: Version,
  title: string,
  framework: Framework = "vite",
) {
  const zip = new JSZip();
  for (const [path, source] of Object.entries(
    buildProjectFiles(version, title, framework),
  ))
    zip.file(path, source);
  return zip;
}

export async function exportProject(
  version: Version,
  title: string,
  framework: Framework,
) {
  const blob = await buildProjectZip(version, title, framework).generateAsync({
    type: "blob",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = projectName(title) + ".zip";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
