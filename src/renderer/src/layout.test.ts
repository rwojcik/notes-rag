import { expect, it } from "vitest";
import { widths, folderPath } from "./layout";
it("preserves room for the preview on resize", () => {
  expect(widths(930, 500, 500)).toEqual([370, 220]);
  expect(widths(1220, 300, 370)).toEqual([300, 370]);
  expect(widths(930, 10, 20)).toEqual([230, 220]);
});
it("keeps nested names without repeating the account", () => {
  expect(folderPath("iCloud / Dom / Remont")).toEqual({
    account: "iCloud",
    path: "Dom / Remont",
  });
  expect(folderPath("Praca").path).toBe("Praca");
});
import { languageFor, resultsLabel } from "./locale";
it("uses the system locale or an explicit language", () => {
  expect(languageFor("system", "pl-PL")).toBe("pl");
  expect(languageFor("system", "en-US")).toBe("en");
  expect(languageFor("en", "pl")).toBe("en");
  expect(resultsLabel(22, "pl")).toBe("22 wyniki");
  expect(resultsLabel(1, "en")).toBe("1 result");
});
