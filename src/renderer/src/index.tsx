import { Workspace } from "./Workspace";
import type {
  FoundNote,
  NotesClient,
  Status,
} from "../../../packages/core/client";
import { messages, languageFor, resultsLabel } from "./locale";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  RefreshCw,
  Folder,
  Search,
  ArrowUpRight,
  Layers,
  Settings2,
} from "lucide-react";
import "./style.css";
import { Panels } from "./Panels";
import { folderPath } from "./layout";
import type { Mode } from "../../../packages/core/search";
declare global {
  interface Window {
    notes: NotesClient;
  }
}
const api = window.notes;
function App() {
  const [s, status] = useState<Status>({
    connectNeeded: false,
    manual: false,
    folders: [],
    selected: [],
    updated: null,
    error: "",
    stage: "Start",
  });
  const [choice, choose] = useState(
    () => localStorage.getItem("language") || "system",
  );
  const lang = languageFor(choice, s.locale ?? navigator.language);
  const t = messages[lang];
  const pl = lang === "pl";
  const [page, setPage] = useState("library");

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const date = new Intl.DateTimeFormat(lang === "pl" ? "pl-PL" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
  });
  function format(value: Date | string | null) {
    return value ? date.format(new Date(value)) : "—";
  }
  function translate(key: string) {
    return Object.hasOwn(t, key) ? t[key as keyof typeof t] : key;
  }
  const stage = s.stage.split(" · ").map(translate).join(" · ");

  const [draft, set] = useState<string[]>(),
    [folder, filter] = useState(""),
    [q, query] = useState(""),
    [docs, list] = useState<FoundNote[]>([]),
    [id, pick] = useState(""),
    [parts, toggle] = useState(false),
    [failed, fail] = useState(false);
  const [mode, setMode] = useState<Mode>("hybrid");
  const activeMode = s.indexing === "ready" ? mode : "text";
  const settings = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLElement>(null);
  const stats = s.stats;
  const progress = stats && s.indexing === "indexing" && stats.total > 0 && (
    <div className="index-progress">
      <span>
        BGE-M3 · {stats.done} / {stats.total}
      </span>
      <b>{Math.floor((stats.done * 100) / stats.total)}%</b>
      <progress aria-label={t.vectors} value={stats.done} max={stats.total} />
      {stats.eta !== undefined && (
        <span>
          {t.remaining} {stats.eta} s
        </span>
      )}
    </div>
  );
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => api.watch(status), []);
  useEffect(() => {
    if (s.manual && s.error) dialog.current?.showModal();
    if (!s.error) dialog.current?.close();
  }, [s.manual, s.error]);
  useEffect(() => {
    let active = true;
    const t = setTimeout(
      () =>
        api
          .search(q.trim(), folder, activeMode)
          .then((rows) => {
            if (active) {
              list(rows);
              fail(false);
            }
          })
          .catch(() => {
            if (active) fail(true);
          }),
      150,
    );
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [q, folder, activeMode, s.updated]);
  const stale = docs.some((d) => !("createdAt" in d) || !("modifiedAt" in d));
  const groups = new Map<string, Status["folders"]>();
  for (const f of s.folders) {
    const { account } = folderPath(f.label);
    if (!groups.has(account)) groups.set(account, []);
    groups.get(account)?.push(f);
  }
  const chosen = draft ?? s.selected;
  const rows = docs.filter((d) => !folder || d.folder === folder);
  const doc = rows.find((d) => d.id === id) ?? rows[0];
  const labels = new Map(s.folders.map((f) => [f.id, f.label]));
  function reveal() {
    const target = preview.current?.querySelector(".matched");
    (target?.querySelector("mark") ?? target)?.scrollIntoView({
      block: "center",
    });
  }
  useEffect(reveal, [doc?.id, doc?.match, parts, docs, q]);
  function snippet(d: FoundNote) {
    const { matched: text } = view(d);
    const start = Math.max(
      0,
      text.toLowerCase().indexOf(q.trim().toLowerCase()) - 36,
    );
    return (
      <>
        {start > 0 && "…"}
        {highlight(text.slice(start, start + 150))}
        {text.length > start + 150 && "…"}
      </>
    );
  }
  function highlight(text: string) {
    const term = q.trim();
    if (!term) return text;
    const i = text.toLowerCase().indexOf(term.toLowerCase());
    if (i < 0) return text;
    return (
      <>
        {text.slice(0, i)}
        <mark>{text.slice(i, i + term.length)}</mark>
        {text.slice(i + term.length)}
      </>
    );
  }
  return (
    <>
      {" "}
      <div className="top">
        <BookOpen /> Notes RAG
        <nav>
          {["library", "chat", "models"].map((id, i) => (
            <button
              key={id}
              className={page === id ? "on" : ""}
              onClick={() => setPage(id)}
            >
              {[t.library, pl ? "Czat" : "Chat", pl ? "Modele" : "Models"][i]}
            </button>
          ))}
        </nav>{" "}
        <select
          aria-label={t.language}
          value={choice}
          onChange={(e) => {
            choose(e.target.value);
            localStorage.setItem("language", e.target.value);
          }}
        >
          <option value="system">{t.system}</option>
          <option value="pl">Polski</option>
          <option value="en">English</option>
        </select>
      </div>
      <Workspace
        page={page}
        pl={pl}
        sample={!!s.sample}
        labels={labels}
        updated={s.updated}
      />
      <div hidden={page !== "library"}>
        <Panels labels={t}>
          <aside>
            {" "}
            <button className={!folder ? "on" : ""} onClick={() => filter("")}>
              <Layers />
              {t.library} <small>{docs.length}</small>
            </button>
            {s.sample && <strong className="account">{t.sample}</strong>}
            <h4>{t.syncFolders}</h4>
            <section>
              {Array.from(groups, ([account, folders]) => (
                <div key={account}>
                  <div className="account">{account}</div>
                  {folders.map((f) => (
                    <div className="flex items-center" key={f.id}>
                      <input
                        aria-label={f.label}
                        type="checkbox"
                        checked={chosen.includes(f.id)}
                        onChange={(e) =>
                          set(
                            e.target.checked
                              ? [...chosen, f.id]
                              : chosen.filter((x) => x !== f.id),
                          )
                        }
                      />
                      <button
                        className={folder === f.id ? "on" : ""}
                        title={f.label}
                        onClick={() => filter(f.id)}
                      >
                        <Folder />
                        <span className="folder-path">
                          {folderPath(f.label).path}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </section>
            <footer>
              <button onClick={() => settings.current?.showModal()}>
                <Settings2 />
                {t.diagnostics}
              </button>
              <dialog ref={settings} aria-labelledby="index-title">
                <h2 id="index-title">{t.diagnostics}</h2>
                <p>
                  {s.indexing === "ready"
                    ? t.complete
                    : s.indexing
                      ? t[s.indexing]
                      : "—"}
                </p>
                <dl className="stats">
                  <dt>{t.model}</dt>
                  <dd>BGE-M3 · F16</dd>
                  <dt>{t.documents}</dt>
                  <dd>{stats?.documents ?? "—"}</dd>
                  <dt>{t.chunks}</dt>
                  <dd>{stats?.total ?? "—"}</dd>
                  <dt>{t.vectors}</dt>
                  <dd>{stats?.done ?? "—"}</dd>
                  <dt>{t.duration}</dt>
                  <dd>
                    {stats?.seconds
                      ? stats.seconds.toLocaleString(lang, {
                          maximumFractionDigits: 2,
                        }) + " s"
                      : "—"}
                  </dd>
                </dl>
                {progress}
                <button
                  className="primary"
                  disabled={
                    !stats?.total || !!s.stage || s.indexing === "indexing"
                  }
                  onClick={api.rebuild}
                >
                  <RefreshCw />
                  {t.rebuild}
                </button>
                <button onClick={() => settings.current?.close()}>
                  {t.close}
                </button>
              </dialog>
              {s.error && (
                <div role="alert">
                  {t.problem}
                  <button onClick={() => dialog.current?.showModal()}>
                    {t.resolve}
                  </button>
                </div>
              )}
              <dialog ref={dialog} aria-labelledby="issue">
                <h2 id="issue">{t.problem}</h2>
                <p>{translate(s.error)}</p>
                {!s.sample && s.error === "access" && (
                  <button className="primary" onClick={api.settings}>
                    {t.settings}
                  </button>
                )}
                <button
                  onClick={() => {
                    dialog.current?.close();
                    api.sync();
                  }}
                >
                  {t.retry}
                </button>
                {!s.sample && <button onClick={api.sample}>{t.demo}</button>}
                <button onClick={() => dialog.current?.close()}>
                  {t.cancel}
                </button>
              </dialog>
              {draft && <p>{t.warning}</p>}
              <button
                className="primary"
                disabled={!!s.stage}
                onClick={() => {
                  api.sync(draft?.filter((id) => labels.has(id)));
                  set(undefined);
                  filter("");
                }}
              >
                <RefreshCw className={s.stage ? "animate-spin" : ""} />
                {s.connectNeeded ? t.connect : t.sync}
              </button>
              <p>
                {stage || (s.updated ? t.last + format(s.updated) : t.interval)}
              </p>
            </footer>
          </aside>
          <div className="column">
            <header>
              <Search />
              <input
                maxLength={500}
                placeholder={t.search}
                aria-label={t.search}
                value={q}
                onChange={(e) => {
                  pick("");
                  query(e.target.value);
                }}
              />
            </header>
            <div className="modes" role="group" aria-label={t.search}>
              {(["text", "vector", "hybrid"] as const).map((m) => (
                <button
                  key={m}
                  disabled={m !== "text" && s.indexing !== "ready"}
                  aria-pressed={activeMode === m}
                  onClick={() => {
                    pick("");
                    setMode(m);
                  }}
                >
                  {t[m]}
                </button>
              ))}
            </div>
            {progress}
            <h4>
              {resultsLabel(rows.length, lang)}
              {s.indexing && s.indexing !== "ready" && " · " + t[s.indexing]}
            </h4>
            {stale && <p role="alert">{t.restart}</p>}
            <section>
              {rows.map((d) => (
                <button
                  key={d.id}
                  className={d === doc ? "on" : ""}
                  onClick={() => (d === doc ? reveal() : pick(d.id))}
                >
                  <strong className="note-title">
                    {d.title || t.untitled}
                  </strong>
                  <small className="truncate">{labels.get(d.folder)}</small>
                  {d.match !== undefined && (
                    <>
                      <small className="excerpt">{snippet(d)}</small>
                      <small className="reasons">
                        {d.lexical && <span>{t.text}</span>}
                        {d.similarity !== undefined && (
                          <span>
                            {t.vector} · {t.sim}{" "}
                            {d.similarity.toLocaleString(lang, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        )}
                      </small>
                    </>
                  )}
                  {!stale && (
                    <small className="dates">
                      <span>
                        {t.modified} {format(d.modifiedAt)}
                      </span>
                      <span>
                        {t.created} {format(d.createdAt)}
                      </span>
                    </small>
                  )}
                </button>
              ))}
            </section>
          </div>
          <article>
            {failed && !s.error && <p role="alert">{t.failed}</p>}
            {doc ? (
              <>
                <header>
                  <button onClick={() => toggle(!parts)}>
                    {parts ? t.content : t.chunks}
                  </button>
                  {!s.sample && (
                    <button onClick={() => api.open(doc.id)}>
                      Apple Notes <ArrowUpRight />
                    </button>
                  )}
                </header>
                <section ref={preview} key={doc.id + q}>
                  <h4>{labels.get(doc.folder)}</h4>
                  {doc.partial && <p>{t.partial}</p>}
                  {parts ? (
                    doc.parts.map((p, i) => (
                      <div
                        key={p.start}
                        className={
                          p.start === doc.match ? "matched" : undefined
                        }
                      >
                        <h4>
                          {t.fragment} {i + 1}
                        </h4>
                        {highlight(doc.body.slice(p.start, p.end))}
                      </div>
                    ))
                  ) : (
                    <>
                      <h1
                        className={
                          doc.match === 0 &&
                          doc.title
                            .toLowerCase()
                            .includes(q.trim().toLowerCase())
                            ? "matched"
                            : undefined
                        }
                      >
                        {highlight(doc.title)}
                      </h1>
                      <Content doc={doc} highlight={highlight} />
                    </>
                  )}
                </section>
              </>
            ) : (
              <center>
                <BookOpen size={42} />
                <h1>
                  {stage ||
                    (s.error
                      ? t.problem
                      : s.connectNeeded
                        ? "Apple Notes"
                        : !s.selected.length
                          ? t.choose
                          : t.empty)}
                </h1>
                {!s.stage &&
                  (s.error
                    ? translate(s.error)
                    : s.connectNeeded
                      ? t.connectHint
                      : !s.selected.length
                        ? t.hint
                        : t.other)}
              </center>
            )}
          </article>
        </Panels>
      </div>
    </>
  );
}
function view({ body, parts, match }: FoundNote) {
  const hit = parts.find((p) => p.start === match);
  const { start, end } = hit ?? { start: body.length, end: body.length };
  return {
    before: body.slice(0, start),
    matched: body.slice(start, end),
    after: body.slice(end),
  };
}
function Content({
  doc,
  highlight,
}: {
  doc: FoundNote;
  highlight: (text: string) => ReactNode;
}) {
  const { before: intro, matched: hit, after } = view(doc);
  const skip = doc.title.length;
  const before = intro.slice(skip).replace(/^\n{1,2}/, "");
  const matched = hit.slice(Math.max(0, skip - intro.length));
  return (
    <>
      <span>{hit ? before : highlight(before)}</span>
      {hit && (
        <span className="matched">
          {highlight(before ? matched : matched.replace(/^\n{1,2}/, ""))}
        </span>
      )}
      <span>{after}</span>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
