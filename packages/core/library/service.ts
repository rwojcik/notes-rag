import type { DocumentRepository, Snapshot } from "./ports";

export function libraryService({
  repository,
  changed = () => {},
}: {
  repository: DocumentRepository;
  changed?: () => void;
}) {
  return {
    state: repository.state,
    fingerprints: repository.fingerprints,
    documents: repository.documents,
    bodies: repository.bodies,
    browse: repository.browse,
    async save(data: Snapshot, ids: string[]) {
      await repository.save(data, ids);
      changed();
    },
  };
}
export type Library = ReturnType<typeof libraryService>;
