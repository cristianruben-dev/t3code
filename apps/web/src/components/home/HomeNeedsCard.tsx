import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  buildPendingUserInputAnswers,
  isPendingUserInputOptionSelected,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "@t3tools/client-runtime/state/pending-user-input";
import {
  seedUserInputDraftAnswers,
  type ThreadPendingUserInput,
} from "@t3tools/client-runtime/state/thread-requests";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { resolveThreadListRowStatus } from "@t3tools/client-runtime/state/thread-status";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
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
import { Textarea } from "../ui/textarea";
import type { HomeThread } from "./homeSections.logic";

/**
 * Whether the card can answer this itself. Like the chat, a message-mode request is answered
 * through the same response as a live one; only a request that cannot be resumed is not.
 */
const isAnswerable = (input: ThreadPendingUserInput) =>
  input.responseCapability !== "not_resumable" &&
  input.questions.length > 0 &&
  input.questions.every(
    (question) => question.initialAnswer === undefined || question.allowCustomAnswer !== false,
  );

const OPEN_THREAD = (
  <p className="text-xs text-muted-foreground">
    <T>Open the thread to respond</T>
  </p>
);

/** One pick from options sends at once; anything else is filled in and then sent. */
function HomeQuestions(props: {
  readonly threadRef: ScopedThreadRef;
  readonly input: ThreadPendingUserInput;
}) {
  const { threadRef, input } = props;
  const gt = useGT();
  const canRespond = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToUserInput, { reportFailure: false });
  const [drafts, setDrafts] = useState<Record<string, PendingUserInputDraftAnswer>>(() =>
    seedUserInputDraftAnswers(input.questions, {}),
  );
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answerable = isAnswerable(input);
  const disabled = !canRespond || responding;
  const sendsOnPick = input.questions.length === 1 && !input.questions[0]!.multiSelect;
  const answers = buildPendingUserInputAnswers(input.questions, drafts);
  const typed = Object.values(drafts).some((draft) => draft.customAnswer?.trim());

  const send = async (next: Record<string, PendingUserInputDraftAnswer>) => {
    const nextAnswers = buildPendingUserInputAnswers(input.questions, next);
    if (nextAnswers === null || disabled) return;
    setResponding(true);
    setError(null);
    const result = await respond({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, requestId: input.requestId, answers: nextAnswers },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(failure instanceof Error ? failure.message : gt`Failed to submit user input.`);
    }
    setResponding(false);
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send(drafts);
      }}
    >
      {input.questions.map((question) => {
        const draft = drafts[question.id];
        return (
          <div key={question.id} className="flex flex-col gap-3">
            <p className="line-clamp-4 text-base whitespace-pre-line">{question.question}</p>
            {answerable && question.options.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {question.options.map((option) => {
                  const value = option.value ?? option.label;
                  const selected = isPendingUserInputOptionSelected(question, draft, value);
                  return (
                    <Button
                      key={value}
                      size="sm"
                      variant={selected ? "default" : "secondary"}
                      title={option.description}
                      aria-pressed={sendsOnPick ? undefined : selected}
                      disabled={disabled}
                      onClick={() => {
                        const next = {
                          ...drafts,
                          [question.id]: togglePendingUserInputOptionSelection(
                            question,
                            draft,
                            value,
                          ),
                        };
                        setDrafts(next);
                        if (sendsOnPick) void send(next);
                      }}
                    >
                      {option.label}
                    </Button>
                  );
                })}
              </div>
            ) : null}
            {answerable && question.allowCustomAnswer !== false ? (
              <Textarea
                size="sm"
                rows={1}
                className="[&_textarea]:resize-none"
                aria-label={question.question}
                placeholder={
                  question.options.length > 0 ? gt`Or type your own answer` : gt`Type your answer`
                }
                value={draft?.customAnswer ?? ""}
                disabled={disabled}
                onChange={(event) => {
                  const text = event.currentTarget.value;
                  setDrafts((current) => ({
                    ...current,
                    [question.id]: setPendingUserInputCustomAnswer(
                      question,
                      current[question.id],
                      text,
                    ),
                  }));
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
                    return;
                  }
                  event.preventDefault();
                  void send(drafts);
                }}
              />
            ) : null}
          </div>
        );
      })}
      {answerable && (!sendsOnPick || typed) ? (
        <Button
          type="submit"
          size="sm"
          className="self-start"
          disabled={disabled || answers === null}
        >
          {input.questions.length === 1 ? gt`Submit answer` : gt`Submit answers`}
        </Button>
      ) : null}
      {error === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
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
    (input !== undefined && isAnswerable(input));
  const waitsOnChildApproval =
    thread.pendingSubagentRequest === "approval" && childApprovals.length === 0 && !unreachable;
  const stuck =
    resolveThreadListRowStatus(thread) === "request" ||
    thread.pendingSubagentRequest === "user_input" ||
    (input !== undefined && !isAnswerable(input)) ||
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
      {input ? <HomeQuestions key={input.requestId} threadRef={threadRef} input={input} /> : null}
      {stuck ? OPEN_THREAD : null}
    </div>
  );
}
