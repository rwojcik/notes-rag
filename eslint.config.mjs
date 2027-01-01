import ts from "typescript-eslint";

const contexts = ["library", "search", "conversations", "models"];
const infrastructure = {
  group: ["node:*", "electron", "pg", "node-llama-cpp"],
  message: "This layer must not use infrastructure.",
};
const inside = {
  regex: "packages/core/[^/]+/.",
  message: "Use the public index of the context.",
};
const restrict = (files, ...patterns) => ({
  files,
  rules: { "no-restricted-imports": ["error", { patterns }] },
});
export default ts.config(
  { ignores: ["out", "dist", "runtime", ".build", "spikes"] },
  ...ts.configs.recommended,
  restrict(["packages/core/*.ts"], infrastructure, {
    regex: "^(\\.\\./|\\./[^/]+/.|react)",
    message: "The client contract knows only the indexes of contexts.",
  }),
  restrict(["packages/core/*/**/*.ts"], infrastructure, {
    regex: "^(\\.\\./(?!shared$)|react)",
    message: "A context knows only itself and the shared kernel.",
  }),
  restrict(["packages/core/shared/**/*.ts"], infrastructure, {
    regex: "^\\.\\./",
    message: "The shared kernel does not depend on contexts.",
  }),
  restrict(["src/adapters/*.ts"], inside, {
    group: ["electron", "react", "**/main/**", "**/renderer/**"],
    message: "An adapter depends only on the ports of the core.",
  }),
  ...contexts.map((name) =>
    restrict([`src/adapters/${name}/**/*.ts`], inside, {
      regex: `^(electron|react|\\.\\./(?!connection$|\\.\\./\\.\\./packages/core/${name}$))`,
      message: "An adapter depends only on the ports of its own context.",
    }),
  ),
  restrict(["src/renderer/**/*.{ts,tsx}"], infrastructure, inside, {
    group: ["**/main/**", "**/adapters/**", "**/preload/**"],
    message: "The window uses only the client contract of the core.",
  }),
  restrict(["src/{main,preload}/**/*.ts", "evaluation/**/*.ts"], inside),
);
