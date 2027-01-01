import { getLlama, LlamaChatSession } from "node-llama-cpp";
process.on("disconnect", () => process.exit());
const llama = await getLlama({ gpu: "metal", build: "never" });
const model = await llama.loadModel({ modelPath: process.argv[2] });
const context = await model.createContext({ contextSize: { max: 8192 } });
const suffix = model.fileInfo.metadata.general.architecture.startsWith("qwen3")
  ? " /no_think"
  : "";
let first = true;
process.on("message", async ({ system, prompt, schema, maxTokens }) => {
  let sequence;
  try {
    const grammar = await llama.createGrammarForJsonSchema(schema);
    sequence = context.getSequence();
    const session = new LlamaChatSession({
      contextSequence: sequence,
      systemPrompt: system,
    });
    const result = await session.prompt(prompt + suffix, {
      grammar,
      onToken() {
        if (first) {
          first = false;
          process.send({ first: true });
        }
      },
      maxTokens,
      temperature: 0,
    });
    process.send({
      value: grammar.parse(result),
      rss: process.resourceUsage().maxRSS * 1024,
    });
  } catch {
    process.send({ failed: true });
  } finally {
    sequence?.dispose();
  }
});
