import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { pipeline } from "node:stream/promises";

const host = "https://huggingface.co/";
export const files = [
  {
    path: "runtime/bge.gguf",
    url: host + "myllmbox/bge-m3-GGUF/resolve/main/bge-m3-f16.gguf",
    sha: "a8d0847ea726e827a3318974f04b2895f5b59481bf6441357a21f38425d0ceff",
  },
  {
    path: "runtime/qwen.gguf",
    url: host + "Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf",
    sha: "9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031",
  },
];
type File = { path: string; url: string; sha: string };
const size = (path: string) =>
  stat(path).then(
    (s) => s.size,
    () => 0,
  );
async function checksum(path: string) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}
export async function download({ path, url, sha }: File) {
  if (await size(path)) {
    if ((await checksum(path)) === sha) return "ready";
    throw Error(
      path + " has a different checksum. Move it away and try again.",
    );
  }
  const part = path + ".part";
  await mkdir(dirname(path), { recursive: true });
  const done = await size(part);
  if (!done || (await checksum(part)) !== sha) {
    const response = await fetch(url, {
      headers: done ? { Range: `bytes=${done}-` } : {},
    });
    if (!response.ok || !response.body)
      throw Error(url + " returned " + response.status);
    await pipeline(
      response.body,
      createWriteStream(part, { flags: response.status === 206 ? "a" : "w" }),
    );
  }
  if ((await checksum(part)) !== sha) {
    await rm(part);
    throw Error(path + " was damaged during the download. Try again.");
  }
  await rename(part, path);
  return "downloaded";
}
if (import.meta.main)
  for (const file of files) {
    console.log(file.path, "…");
    console.log(file.path, await download(file));
  }
