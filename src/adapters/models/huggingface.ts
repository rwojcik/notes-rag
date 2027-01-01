import type { ModelCatalog } from "../../../packages/core/models";

const host = "https://huggingface.co/api/models";
const supported =
  /^(llama4?|qwen[23]?|qwen2moe|qwen3(moe|next)|qwen35(moe)?|phi[23]|phimoe|gemma[234]?|gemma3n|mistral[34]|command-r|cohere2(moe)?|falcon|falcon-h1|granite(moe|hybrid)?|smollm3|gpt-oss|glm4(moe)?|chatglm|internlm2|minicpm3?|olmo2?|olmoe|exaone4?|hunyuan-(moe|dense)|lfm2(moe)?|deepseek2?|deepseek32|stablelm|starcoder2|ernie4_5|nemotron(_h)?|apertus|seed_oss)$/;
const repoName = /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i;
type Entry = {
  id: string;
  downloads?: number;
  gated?: boolean | string;
  tags?: string[];
  gguf?: { architecture?: string; chat_template?: string };
};
type File = { path: string; lfs?: { oid: string; size: number } };
async function get<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error("network");
  return response.json() as Promise<T>;
}
export const huggingFace: ModelCatalog = {
  async search(query) {
    const params = new URLSearchParams({
      search: query,
      filter: "gguf",
      sort: "downloads",
      limit: "30",
    });
    for (const field of ["gguf", "downloads", "gated", "tags"])
      params.append("expand[]", field);
    return (await get<Entry[]>(host + "?" + params))
      .filter(
        (m) =>
          repoName.test(m.id) &&
          supported.test(m.gguf?.architecture ?? "") &&
          m.gguf?.chat_template,
      )
      .map((m) => ({
        repo: m.id,
        downloads: m.downloads ?? 0,
        gated: !!m.gated,
        architecture: m.gguf?.architecture ?? "",
        license: m.tags?.find((t) => t.startsWith("license:"))?.slice(8) ?? "",
      }));
  },
  async files(repo) {
    if (!repoName.test(repo)) throw Error("invalid");
    const { sha } = await get<{ sha: string }>(
      host + "/" + repo + "?expand[]=sha",
    );
    if (!/^[0-9a-f]{40}$/.test(sha)) throw Error("invalid");
    const files = await get<File[]>(
      host + "/" + repo + "/tree/" + sha + "?recursive=true",
    );
    return files
      .filter(
        ({ path, lfs }) =>
          lfs &&
          /^[0-9a-f]{64}$/.test(lfs.oid) &&
          /\.gguf$/i.test(path) &&
          !/(-\d{5}-of-\d{5}|mmproj|imatrix)/i.test(path),
      )
      .map(({ path, lfs }) => ({
        repo,
        file: path,
        size: lfs!.size,
        sha: lfs!.oid,
        revision: sha,
      }))
      .sort((a, b) => a.size - b.size);
  },
};
