import { useAtomValue } from "@effect/atom-react";
import {
  scopedProjectKey,
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Atom from "effect/reactivity/Atom";

import { useProjects } from "~/state/entities";
import { environmentThreadDetails } from "~/state/threads";

import type { HomeThread } from "../home/homeSections.logic";
import { sharedEdits, type SharedEdit } from "./sharedEdits";

const threadStructuresAtom = Atom.family((refsKey: string) =>
  Atom.make((get) =>
    (JSON.parse(refsKey) as ScopedThreadRef[]).map((ref) =>
      get(environmentThreadDetails.quietThreadAtom(ref)),
    ),
  ).pipe(Atom.withLabel("web-galaxy:edited-files")),
);

const projectKeyOf = (thread: HomeThread) =>
  scopedProjectKey(scopeProjectRef(thread.environmentId, thread.projectId));

/** Running threads of one project that edit the same files. Only those threads' details are read. */
export function useSharedEdits(working: ReadonlyArray<HomeThread>): readonly SharedEdit[] {
  const candidates = working.filter((thread) =>
    working.some((other) => other !== thread && projectKeyOf(other) === projectKeyOf(thread)),
  );
  const refs = candidates.map((thread) => scopeThreadRef(thread.environmentId, thread.id));
  const structures = useAtomValue(threadStructuresAtom(JSON.stringify(refs)));
  const roots = new Map(
    useProjects().map((project) => [
      scopedProjectKey(scopeProjectRef(project.environmentId, project.id)),
      project.workspaceRoot,
    ]),
  );
  return sharedEdits(
    candidates.map((thread, index) => {
      const files = new Set<string>();
      const { turnItems = [] } = structures[index]?.projection ?? {};
      for (const item of turnItems) {
        if (item.type !== "file_change" || item.status === "failed") continue;
        if (item.runId !== thread.latestRun?.runId) continue;
        const root = thread.worktreePath ?? roots.get(projectKeyOf(thread));
        files.add(
          root !== undefined && item.fileName.startsWith(`${root}/`)
            ? item.fileName.slice(root.length + 1)
            : item.fileName,
        );
      }
      return {
        key: scopedThreadKey(refs[index]!),
        projectKey: projectKeyOf(thread),
        files,
      };
    }),
  );
}
