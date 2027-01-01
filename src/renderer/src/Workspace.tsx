import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  MessageSquare,
  SquarePen,
  Trash2,
  MessagesSquare,
} from "lucide-react";
import {
  matches,
  type Chat,
  type GenerationMode,
} from "../../../packages/core/conversations";
import type { DocumentInfo } from "../../../packages/core/library";
import type { Model } from "../../../packages/core/models";
import { ModelSearch } from "./ModelSearch";
const api = window.notes;
export function Workspace({
  page,
  pl,
  sample,
  labels,
  updated,
}: {
  page: string;
  pl: boolean;
  sample: boolean;
  labels: Map<string, string>;
  updated: string | null;
}) {
  const t = (a: string, b: string) => (pl ? a : b);
  const [models, setModels] = useState<Model[]>([]),
    [threads, history] = useState<Chat[]>([]),
    [id, select] = useState(""),
    [query, filter] = useState(""),
    [text, edit] = useState(""),
    [scope, limit] = useState(""),
    [chosen, choose] = useState(""),
    [preferred, prefer] = useState(localStorage.getItem("model") || ""),
    [busy, wait] = useState(false),
    [failure, fail] = useState(""),
    [loaded, load] = useState(false),
    [mode, setMode] = useState<GenerationMode>(() =>
      localStorage.getItem("answers") === "generative" ? "generative" : "exact",
    );
  const [docs, index] = useState<DocumentInfo[]>([]);
  const end = useRef<HTMLDivElement>(null),
    run = useRef(0);
  const active = threads.find((c) => c.id === id);
  const ready = models.filter((m) => m.state === "ready");
  const fallback =
    ready.find((m) => m.id === preferred) ??
    ready.find((m) => m.id === "env") ??
    ready[0];
  const model = ready.find((m) => m.id === chosen) ?? fallback;
  const pending = models.some(
    (m) => m.state === "loading" || m.state === "checking",
  );
  const missing = scope.startsWith("d")
    ? !docs.some((d) => d.id === scope.slice(1))
    : !!scope && !docs.some((d) => d.folder === scope.slice(1));
  useEffect(() => {
    if (page === "library") return;
    let live = true;
    const refresh = () =>
      api
        .models()
        .then((m) => {
          if (live) setModels(m);
        })
        .catch(() => fail("models"));
    void refresh();
    const timer =
      page === "models" || pending ? setInterval(refresh, 1200) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [page, pending]);
  useEffect(() => {
    if (page !== "chat") return;
    let live = true;
    api
      .documents()
      .then((rows) => {
        if (live) index(rows);
      })
      .catch(() => fail("docs"));
    if (!loaded)
      api
        .chats()
        .then((rows) => {
          if (live) {
            history(rows);
            load(true);
          }
        })
        .catch(() => fail("history"));
    return () => {
      live = false;
    };
  }, [page, updated, loaded]);
  useEffect(() => {
    end.current?.scrollIntoView();
  }, [active, busy, page]);
  function open(c?: Chat) {
    const last = c?.turns.at(-1);
    select(c?.id ?? "");
    choose(last?.model ?? "");
    limit(last?.scope ?? "");
    edit("");
    filter("");
  }
  async function send() {
    const q = text.trim();
    if (!q || busy || !loaded || !model || missing) return;
    const token = ++run.current;
    wait(true);
    fail("");
    try {
      const next = await api.ask({
        chat: active?.id ?? "",
        q,
        scope,
        model: model.id,
        mode,
      });
      if (token !== run.current || !next) return;
      history((rows) => [next, ...rows.filter((c) => c.id !== next.id)]);
      select(next.id);
      edit("");
      filter("");
      choose(model.id);
    } catch {
      fail("history");
    } finally {
      if (token === run.current) wait(false);
    }
  }
  async function manage(action: Promise<Model[]>) {
    fail("");
    try {
      setModels(await action);
    } catch {
      fail("models");
    }
  }
  const error = failure && (
    <p role="alert">
      {failure === "models"
        ? t(
            "Sprawdź plik GGUF i dostęp do katalogu.",
            "Check the GGUF file and folder permissions.",
          )
        : failure === "docs"
          ? t("Nie udało się odczytać źródeł.", "Cannot read sources.")
          : t(
              "Nie udało się odczytać lub zapisać rozmowy.",
              "Could not read or save conversation.",
            )}
    </p>
  );
  if (page === "library") return null;
  if (page === "models")
    return (
      <main>
        <div className="column manager">
          <section>
            <header>
              <h2>{t("Modele lokalne", "Local models")}</h2>
              <button
                className="primary"
                onClick={() => manage(api.importModel())}
              >
                {t("Dodaj plik GGUF", "Add GGUF file")}
              </button>
            </header>
            <p>
              {t(
                "Czat i testy korzystają z tych samych plików. Pobieranie z Hugging Face uruchamiasz ręcznie.",
                "Chat and tests share files. Downloads from Hugging Face start only on request.",
              )}
            </p>
            {error}
            {models.map((m) => {
              const loading = ["loading", "checking"].includes(m.state);
              return (
                <div className="modelrow" key={m.id}>
                  <div>
                    <strong>{m.name}</strong>
                    {m.repo && <small>{m.repo}</small>}
                    <p>
                      {
                        {
                          ready: t("Gotowy", "Ready"),
                          paused: t("Wstrzymano", "Paused"),
                          invalid: t("Nieprawidłowy plik", "Invalid file"),
                          missing: t("Brak pliku", "Missing file"),
                          loading: t("Pobieranie", "Downloading"),
                          checking: t("Sprawdzanie", "Verifying"),
                        }[m.state]
                      }{" "}
                      · {Math.round(m.bytes / 1e6)} / {Math.round(m.size / 1e6)}{" "}
                      MB
                    </p>
                    {(loading || m.state === "paused") && (
                      <progress value={m.bytes} max={m.size} />
                    )}
                    {m.issue && (
                      <p role="alert">
                        {m.issue === "space"
                          ? t(
                              "Brak miejsca na dysku.",
                              "Not enough disk space.",
                            )
                          : m.issue === "restart"
                            ? t(
                                "Serwer nie obsługuje wznowienia.",
                                "Server cannot resume.",
                              )
                            : m.issue === "incompatible"
                              ? t(
                                  "Silnik nie obsługuje tego modelu. Usuń go i wybierz inny.",
                                  "The engine cannot run this model. Delete it and choose another.",
                                )
                              : m.issue === "invalid"
                                ? t(
                                    "Plik jest uszkodzony. Usuń go i spróbuj ponownie.",
                                    "File corrupted. Remove it and try again.",
                                  )
                                : t(
                                    "Pobieranie przerwane.",
                                    "Download interrupted.",
                                  )}
                      </p>
                    )}
                  </div>
                  {m.state === "ready" ? (
                    <button
                      disabled={fallback === m}
                      onClick={() => {
                        localStorage.setItem("model", m.id);
                        prefer(m.id);
                      }}
                    >
                      {fallback === m
                        ? t("Domyślny", "Default")
                        : t("Ustaw jako domyślny", "Make default")}
                    </button>
                  ) : loading ? (
                    <button onClick={() => manage(api.pauseModel(m.id))}>
                      {t("Wstrzymaj", "Pause")}
                    </button>
                  ) : (
                    !m.external &&
                    m.id !== "builtin" &&
                    m.state !== "invalid" &&
                    m.issue !== "invalid" &&
                    m.issue !== "incompatible" && (
                      <button
                        className="primary"
                        onClick={() => {
                          if (m.issue !== "restart")
                            void manage(api.downloadModel(m.id));
                          else if (
                            confirm(
                              t(
                                "Pobrać od początku?",
                                "Download from scratch?",
                              ),
                            )
                          )
                            void manage(api.downloadModel(m.id, true));
                        }}
                      >
                        {m.issue === "restart"
                          ? t("Od początku", "Restart")
                          : m.bytes
                            ? t("Wznów", "Resume")
                            : t("Pobierz", "Download")}
                      </button>
                    )
                  )}
                  {!loading &&
                  (m.bytes || m.external || /^[0-9a-f]{64}$/.test(m.id)) &&
                  !["builtin", "env"].includes(m.id) ? (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            m.external
                              ? t("Odłączyć plik?", "Unlink file?")
                              : t(
                                  "Usunąć plik z dysku?",
                                  "Delete file from disk?",
                                ),
                          )
                        )
                          void manage(api.removeModel(m.id));
                      }}
                    >
                      {m.external ? t("Odłącz", "Unlink") : t("Usuń", "Delete")}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </section>
          <ModelSearch t={t} models={models} onAdd={setModels} />
        </div>
      </main>
    );
  return (
    <main className="chat">
      <aside>
        <button className="primary" disabled={busy} onClick={() => open()}>
          <SquarePen />
          {t("Nowa rozmowa", "New chat")}
        </button>
        <input
          placeholder={t("Szukaj w rozmowach", "Search chats")}
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <section>
          {threads
            .filter((c) => matches(c, query))
            .map((c) => (
              <div key={c.id} className="thread">
                <button
                  disabled={busy}
                  className={id === c.id ? "on" : ""}
                  onClick={() => open(c)}
                >
                  <MessageSquare />
                  <span className="truncate">{c.title}</span>
                </button>
                <button
                  disabled={busy}
                  aria-label={t("Usuń rozmowę", "Delete chat")}
                  onClick={async () => {
                    if (confirm(t("Usunąć rozmowę?", "Delete chat?"))) {
                      wait(true);
                      try {
                        history(await api.removeChat(c.id));
                        if (id === c.id) open();
                      } catch {
                        fail("history");
                      } finally {
                        wait(false);
                      }
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
        </section>
      </aside>
      <div className="column">
        <div className="tools">
          <select
            disabled={busy}
            aria-label={t("Źródła", "Sources")}
            value={scope}
            onChange={(e) => limit(e.target.value)}
          >
            <option value="">{t("Cała biblioteka", "Entire library")}</option>
            {missing && (
              <option value={scope}>
                {t("Źródło niedostępne", "Source unavailable")}
              </option>
            )}
            <optgroup label={t("Foldery", "Folders")}>
              {Array.from(
                labels,
                ([k, v]) =>
                  docs.some((d) => d.folder === k) && (
                    <option key={k} value={"f" + k}>
                      {v}
                    </option>
                  ),
              )}
            </optgroup>
            <optgroup label={t("Notatki", "Notes")}>
              {docs.map((d) => (
                <option key={d.id} value={"d" + d.id}>
                  {d.title}
                </option>
              ))}
            </optgroup>
          </select>
          <select
            disabled={busy}
            aria-label="Model"
            value={model?.id ?? ""}
            onChange={(e) => choose(e.target.value)}
          >
            {ready.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <select
            disabled={busy}
            aria-label={t("Tryb odpowiedzi", "Answer mode")}
            value={mode}
            onChange={(e) => {
              const value =
                e.target.value === "generative" ? "generative" : "exact";
              localStorage.setItem("answers", value);
              setMode(value);
            }}
          >
            <option value="exact">
              {t("Dokładne cytaty", "Exact quotes")}
            </option>
            <option value="generative">
              {t("Odpowiedź z kilku źródeł", "Answer from several sources")}
            </option>
          </select>
        </div>
        <section className="answer">
          {!active && !busy && (
            <div className="welcome">
              <MessagesSquare size={40} />
              <h2>
                {t("O co chcesz zapytać?", "What would you like to know?")}
              </h2>
              <p>
                {t(
                  "Odpowiedzi zawierają cytaty z wybranych notatek.",
                  "Answers include quotes from your selected notes.",
                )}
              </p>
            </div>
          )}
          {active?.turns.map(({ q, query, mode, name, answer }, i) => (
            <div className="turn" key={i}>
              <p className="bubble">{q}</p>
              <small>
                {name}
                {mode === "generative" &&
                  " · " + t("Kilka źródeł", "Several sources")}
              </small>
              {query && (
                <small>
                  {t("Zrozumiano jako", "Understood as")} „{query}”
                </small>
              )}
              {answer.status === "ok" ? (
                answer.claims.map((c, j) => {
                  const start = c.content.indexOf(c.quote),
                    doc = docs.find((d) => d.id === c.doc);
                  return (
                    <div key={j}>
                      <p>{c.statement}</p>
                      <details>
                        <summary>
                          {c.title} · v{c.version}{" "}
                          {!doc
                            ? t("· Niedostępna", "· Unavailable")
                            : doc.version !== c.version
                              ? t("· Zmieniona", "· Changed")
                              : ""}
                        </summary>
                        <small>{labels.get(c.folder)}</small>
                        <div>
                          {c.content.slice(0, start)}
                          <mark>{c.quote}</mark>
                          {c.content.slice(start + c.quote.length)}
                        </div>
                        {!sample && doc && (
                          <button onClick={() => api.open(c.doc)}>
                            Apple Notes ↗
                          </button>
                        )}
                      </details>
                    </div>
                  );
                })
              ) : (
                <p>
                  {
                    {
                      empty: t(
                        "Brak informacji w znalezionych fragmentach.",
                        "No information in retrieved passages.",
                      ),
                      invalid: t(
                        "Nie udało się potwierdzić cytatów.",
                        "Could not verify quotes.",
                      ),
                      error: t("Sprawdź plik modelu.", "Check the model file."),
                      search: t(
                        "Nie udało się przeszukać notatek.",
                        "Cannot search notes.",
                      ),
                    }[answer.status]
                  }
                </p>
              )}
            </div>
          ))}
          {busy && (
            <div className="turn">
              <p>{text}</p>
              <progress />
            </div>
          )}
          <div ref={end} />
        </section>
        {error}
        {!model && (
          <p>
            {t(
              "Wybierz dostępny model w zakładce Modele.",
              "Choose an available model in Models.",
            )}
          </p>
        )}
        <div className="composer">
          <textarea
            placeholder={t("Zapytaj o notatki", "Ask about your notes")}
            disabled={busy}
            maxLength={500}
            value={text}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void send();
              }
            }}
          />
          {busy ? (
            <button
              onClick={() => {
                run.current++;
                api.cancelAnswer();
                wait(false);
              }}
            >
              {t("Anuluj", "Cancel")}
            </button>
          ) : (
            <button
              aria-label={t("Wyślij", "Send")}
              className="primary"
              disabled={!loaded || missing || !model || !text.trim()}
              onClick={send}
            >
              <ArrowUp />
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
