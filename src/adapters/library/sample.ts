import type { NoteSource } from "../../../packages/core/library";
const topics = [
  [
    "Podróże",
    "Gdańsk",
    "Spacer nad Motławą i wizyta w muzeum. Pociąg odjeżdża o 8:15.",
  ],
  [
    "Podróże",
    "Tatry",
    "Na szlak zabieramy mapę, wodę i kurtkę. Nocleg w schronisku.",
  ],
  [
    "Praca",
    "Wyszukiwanie hybrydowe",
    "PostgreSQL przechowuje dokumenty i wektory. Testujemy wyszukiwanie po polsku i angielsku.",
  ],
  [
    "Praca",
    "Design review",
    "The library should keep the selected folder after a restart. Check keyboard navigation.",
  ],
  [
    "Dom",
    "Chleb na zakwasie",
    "Na jeden bochenek potrzeba 500 g mąki, 350 g wody i 100 g zakwasu.",
  ],
  [
    "Dom",
    "Plan balkonu",
    "Bazylia i mięta trafią do osobnych doniczek. Zdjęcie balkonu ￼",
  ],
];
const folders = [...new Set(topics.map((t) => t[0]))].map((id) => ({
  id,
  label: "Demo / " + id,
}));
export const sampleIds = folders.map((f) => f.id);
export const sampleNotes: NoteSource = {
  async read(ids) {
    const notes = Array.from({ length: 18 }, (_, i) => {
      const [folder, name, text] = topics[i % topics.length];
      const created = Date.UTC(2026, 0, i + 1, 9);
      return {
        id: "sample-" + i,
        folder,
        createdAt: new Date(created).toISOString(),
        modifiedAt: new Date(created + (i + 1) * 3600000).toISOString(),
        body:
          name +
          " · " +
          (1 + Math.floor(i / topics.length)) +
          "\n\n" +
          (i === 2
            ? Array.from(
                { length: 22 },
                (_, j) => "Próba " + (j + 1) + "\n" + text,
              ).join("\n\n")
            : text),
      };
    });
    return {
      folders: [...folders],
      notes: notes.filter((n) => ids.includes(n.folder)),
    };
  },
};
