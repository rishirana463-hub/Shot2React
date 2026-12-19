import JSZip from "jszip";
import type { User } from "@shot2react/shared";
import { api, apiResponse } from "./lib";

type Manifest = {
  user: User;
  projects: { id: string; screenshots: { index: number }[] }[];
};

export async function downloadAccount(owner: string, signal: AbortSignal) {
  const checkOwner = ({ user }: { user: User }) => {
    signal.throwIfAborted();
    if (user.id !== owner)
      throw new Error(
        "Your account changed. Reload this page before downloading.",
      );
  };
  const manifest = await api<Manifest>("/me/export", { signal });
  checkOwner(manifest);
  const zip = new JSZip();
  zip.file("account.json", JSON.stringify(manifest, null, 2));
  // Fetch private images one at a time, without creating any public links.
  for (const { id, screenshots } of manifest.projects) {
    for (const { index } of screenshots) {
      const response = await apiResponse(
        `/projects/${id}/image?index=${index}`,
        { signal },
      );
      if (!response.ok || response.headers.get("content-type") !== "image/webp")
        throw new Error(
          "A screenshot couldn’t be downloaded. Please try again in a minute.",
        );
      zip.file(`screenshots/${id}/${index}.webp`, await response.arrayBuffer());
    }
  }
  const blob = await zip.generateAsync({ type: "blob" });
  // A large download may span another tab signing out or switching accounts.
  checkOwner(await api<{ user: User }>("/me", { signal }));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "shot2react-data.zip";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
