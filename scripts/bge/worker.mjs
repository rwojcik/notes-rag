import { getLlama } from "node-llama-cpp";
import { readFileSync, createReadStream } from "node:fs";
import { createHash } from "node:crypto";
const path = process.argv[2];
const hash = createHash("sha256");
for await (const chunk of createReadStream(path)) hash.update(chunk);
if (
  hash.digest("hex") !==
  "a8d0847ea726e827a3318974f04b2895f5b59481bf6441357a21f38425d0ceff"
)
  throw Error("BGE-M3 checksum");
const llama = await getLlama({ gpu: "metal", build: "never" });
const model = await llama.loadModel({ modelPath: path });
const ctx = await model.createEmbeddingContext({
  contextSize: 2048,
  batchSize: 2048,
});
const tokens = (text) => [
  0,
  ...model.tokenize(text.replace(/\s+/gu, " ").trim()),
  ...(/\s$/u.test(text) ? [6] : []),
  2,
];
async function embed(text) {
  const ids = tokens(text);
  const { vector } = await ctx.getEmbeddingFor(ids);
  const norm = Math.hypot(...vector);
  if (vector.length !== 1024 || !Number.isFinite(norm) || !norm)
    throw Error("Invalid vector");
  return vector.map((x) => x / norm);
}
if (
  model.fileInfo.metadata[model.fileInfo.metadata.general.architecture]
    ?.pooling_type !== 2
)
  throw Error("Expected CLS");
for (const ref of JSON.parse(
  readFileSync(new URL("./reference.json", import.meta.url)),
)) {
  const v = await embed(ref.text);
  const score = v.reduce((s, x, i) => s + x * ref.vector[i], 0);

  if (
    score < 0.999 ||
    JSON.stringify(tokens(ref.text)) !== JSON.stringify(ref.tokens)
  )
    throw Error("BGE-M3 reference mismatch");
}
process.on("message", async (request) => {
  try {
    process.send(
      typeof request === "string"
        ? await embed(request)
        : request.count.map((text) => tokens(text).length - 2),
    );
  } catch {
    process.send(null);
  }
});
process.on("disconnect", () => process.exit(0));
