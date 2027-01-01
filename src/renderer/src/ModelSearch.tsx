import { useState } from "react";
import type {
  FoundModel,
  Model,
  ModelFile,
} from "../../../packages/core/models";

const size = (bytes: number) => (bytes / 1e9).toFixed(1) + " GB";
export function ModelSearch({
  t,
  models,
  onAdd,
}: {
  t: (pl: string, en: string) => string;
  models: Model[];
  onAdd: (models: Model[]) => void;
}) {
  const [query, edit] = useState(""),
    [found, show] = useState<FoundModel[]>(),
    [files, list] = useState<{ repo: string; rows: ModelFile[] }>(),
    [busy, wait] = useState(false),
    [failed, fail] = useState(false);
  async function run(work: () => Promise<void>) {
    wait(true);
    fail(false);
    try {
      await work();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="model-search">
      <h2>{t("Znajdź model", "Find a model")}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim() && !busy)
            void run(async () => {
              list(undefined);
              show(await window.notes.findModels(query));
            });
        }}
      >
        <input
          aria-label={t("Szukaj w Hugging Face", "Search Hugging Face")}
          placeholder={t("Szukaj w Hugging Face", "Search Hugging Face")}
          maxLength={100}
          value={query}
          onChange={(e) => edit(e.target.value)}
        />
        <button className="primary" disabled={busy || !query.trim()}>
          {t("Szukaj", "Search")}
        </button>
      </form>
      {failed && (
        <p role="alert">
          {t(
            "Nie udało się połączyć z Hugging Face.",
            "Could not reach Hugging Face.",
          )}
        </p>
      )}
      {found?.length === 0 && (
        <p>{t("Brak zgodnych modeli.", "No compatible models.")}</p>
      )}
      {found?.map((m) => (
        <div className="found" key={m.repo}>
          <div className="modelrow">
            <div>
              <strong>{m.repo}</strong>
              <p>
                {m.architecture} · {t("licencja", "license")}{" "}
                {m.license || t("nieznana", "unknown")} ·{" "}
                {m.downloads.toLocaleString()} {t("pobrań", "downloads")}
              </p>
            </div>
            {m.gated ? (
              <span>{t("Wymaga konta", "Account required")}</span>
            ) : (
              <button
                disabled={busy}
                aria-expanded={files?.repo === m.repo}
                onClick={() =>
                  files?.repo === m.repo
                    ? list(undefined)
                    : void run(async () =>
                        list({
                          repo: m.repo,
                          rows: await window.notes.modelFiles(m.repo),
                        }),
                      )
                }
              >
                {t("Warianty", "Variants")}
              </button>
            )}
          </div>
          {files?.repo === m.repo && (
            <ul>
              {files.rows.length === 0 && (
                <li>{t("Brak pojedynczych plików.", "No single files.")}</li>
              )}
              {files.rows.map((f) => (
                <li key={f.file}>
                  <span>{f.file}</span>
                  <small>{size(f.size)}</small>
                  <button
                    disabled={busy || models.some((x) => x.id === f.sha)}
                    onClick={() =>
                      run(async () =>
                        onAdd(await window.notes.addModel(f.repo, f.file)),
                      )
                    }
                  >
                    {models.some((x) => x.id === f.sha)
                      ? t("Dodany", "Added")
                      : t("Pobierz", "Download")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </section>
  );
}
