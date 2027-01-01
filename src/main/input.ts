import type { AskInput } from "../../packages/core/conversations";

export const isText = (value: unknown): value is string =>
  typeof value === "string";
export const texts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isText);
export function askInput(value: unknown): AskInput {
  const { chat, q, scope, model, mode } = (value ?? {}) as Record<
    string,
    unknown
  >;
  if (
    !isText(chat) ||
    !isText(q) ||
    !isText(scope) ||
    !isText(model) ||
    !q.trim() ||
    q.length > 500 ||
    !/^([fd][\s\S]+)?$/.test(scope) ||
    (mode !== "exact" && mode !== "generative")
  )
    throw Error("invalid");
  return { chat, q: q.trim(), scope, model, mode };
}
