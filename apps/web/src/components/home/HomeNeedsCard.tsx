import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { buildPendingUserInputAnswers } from "@t3tools/client-runtime/state/pending-user-input";
import type { ThreadPendingUserInput } from "@t3tools/client-runtime/state/thread-requests";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { resolveThreadListRowStatus } from "@t3tools/client-runtime/state/thread-status";
import { AuthOrchestrationOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { useEnvironmentScope } from "~/state/session";
import {
  childThreadApprovalsAtom,
  environmentThreadDetails,
  threadEnvironment,
} from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";

import { ThreadApproval } from "../chat/ChildThreadApprovals";
import { Button } from "../ui/button";
import type { HomeThread } from "./homeSections.logic";

/** Whether the card can answer this question itself: one pick from options, live, no special mode. */
const isQuickQuestion = (input: ThreadPendingUserInput) =>
  input.questions.length === 1 &&
  input.questions[0]!.options.length > 0 &&
  !input.questions[0]!.multiSelect &&
  input.responseCapability === "live" &&
  input.responseMode === undefined;

const OPEN_THREAD = (
  <p className="text-xs text-muted-foreground">
    <T>Open the thread to respond</T>
  </p>
);

/** One question with options is answered here; anything longer is answered in the chat. */
function HomeQuestion(props: {
  readonly threadRef: ScopedThreadRef;
  readonly input: ThreadPendingUserInput;
}) {
  const { threadRef, input } = props;
  const gt = useGT();
  const canRespond = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToUserInput, { reportFailure: false });
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const question = input.questions[0];
  if (!question) return null;
  const quick = isQuickQuestion(input);

  const answer = async (value: string) => {
    const answers = buildPendingUserInputAnswers(input.questions, {
      [question.id]: { selectedOptionValues: [value] },
    });
    if (answers === null) return;
    setResponding(true);
    setError(null);
    const result = await respond({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, requestId: input.requestId, answers },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(failure instanceof Error ? failure.message : gt`Failed to submit user input.`);
    }
    setResponding(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="line-clamp-4 text-base whitespace-pre-line">{question.question}</p>
      {quick ? (
        <div className="flex flex-wrap gap-2">
          {question.options.map((option) => (
            <Button
              key={option.value ?? option.label}
              size="sm"
              variant="secondary"
              title={option.description}
              disabled={!canRespond || responding}
              onClick={() => void answer(option.value ?? option.label)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      ) : null}
      {error === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** What a waiting thread asks, with the controls to answer it; never a card with nothing to do. */
export function HomeRequest({ thread }: { thread: HomeThread }) {
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  // Only threads that wait on the user read their detail.
  const pending = useAtomValue(environmentThreadDetails.pendingRequestsAtom(threadRef));
  const childApprovals = useAtomValue(childThreadApprovalsAtom(threadRef));
  const approvals = [
    ...(pending?.approvals ?? []).map((approval) => ({
      thread: threadRef,
      title: thread.title,
      approval,
    })),
    ...childApprovals,
  ];
  const input = pending?.userInputs[0];
  const phase = thread.connectionPhase;
  const unreachable =
    phase !== undefined &&
    phase !== "connected" &&
    phase !== "connecting" &&
    phase !== "reconnecting";
  const answerable =
    approvals.some((entry) => entry.approval.responseCapability === "live") ||
    (input !== undefined && isQuickQuestion(input));
  const waitsOnChildApproval =
    thread.pendingSubagentRequest === "approval" && childApprovals.length === 0 && !unreachable;
  const stuck =
    resolveThreadListRowStatus(thread) === "request" ||
    thread.pendingSubagentRequest === "user_input" ||
    (input !== undefined && !isQuickQuestion(input)) ||
    (!answerable && !waitsOnChildApproval && (pending !== null || unreachable));
  if (approvals.length === 0 && !input && !stuck) return null;
  return (
    <div className="mt-3 flex flex-col gap-3">
      {approvals.map((entry) => (
        <ThreadApproval
          key={`${entry.thread.threadId}:${entry.approval.requestId}`}
          entry={entry}
          plain={entry.thread === threadRef}
        />
      ))}
      {input ? <HomeQuestion key={input.requestId} threadRef={threadRef} input={input} /> : null}
      {stuck ? OPEN_THREAD : null}
    </div>
  );
}
