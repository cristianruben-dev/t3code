import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { useState } from "react";

import { newMessageId } from "~/lib/utils";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import { deriveCanInterruptRunningThread } from "../../session-logic";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import type { HomeThread } from "../home/homeSections.logic";

/** Sends a follow-up to a thread, and stops its turn, without opening its chat. */
export function PlanetReply({ thread }: { readonly thread: HomeThread }) {
  const gt = useGT();
  const canOperate = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const interruptTurn = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<"sent" | "queued" | null>(null);
  const [failed, setFailed] = useState<{ readonly text: string; readonly id: MessageId } | null>(
    null,
  );

  // Subagent and delegated threads take no messages of their own, and neither does an archived one.
  const readOnly =
    thread.archivedAt !== null ||
    thread.lineage.relationshipToParent === "subagent" ||
    thread.delegatedFrom !== null;
  if (readOnly) return null;

  const running = deriveCanInterruptRunningThread(true, thread.runtime);
  const trimmed = text.trim();
  const disabled = !canOperate || sending;

  const send = async () => {
    if (trimmed === "" || disabled) return;
    const messageId = failed?.text === trimmed ? failed.id : newMessageId();
    setSending(true);
    setError(null);
    setConfirmation(null);
    const result = await startTurn({
      environmentId: thread.environmentId,
      input: {
        threadId: thread.id,
        message: { messageId, role: "user", text: trimmed, attachments: [] },
        runtimeMode: thread.runtimeMode,
        interactionMode: thread.interactionMode,
        dispatchMode: "queue",
      },
    });
    if (result._tag === "Failure") {
      if (!isAtomCommandInterrupted(result)) {
        const failure = squashAtomCommandFailure(result);
        setError(failure instanceof Error ? failure.message : gt`Could not send the message.`);
        setFailed({ text: trimmed, id: messageId });
      }
    } else {
      setText("");
      setFailed(null);
      setConfirmation(running ? "queued" : "sent");
    }
    setSending(false);
  };

  const stop = async () => {
    if (!canOperate || stopping) return;
    setStopping(true);
    setError(null);
    const result = await interruptTurn({
      environmentId: thread.environmentId,
      input: { threadId: thread.id },
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(
        failure instanceof Error ? failure.message : gt`Failed to interrupt the current turn.`,
      );
    }
    setStopping(false);
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Textarea
        size="sm"
        rows={1}
        className="[&_textarea]:resize-none"
        aria-label={gt`Message to this agent`}
        placeholder={running ? gt`Queue a follow-up` : gt`Send a follow-up`}
        value={text}
        disabled={disabled}
        onChange={(event) => {
          setText(event.currentTarget.value);
          setConfirmation(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.value !== "") {
            event.stopPropagation();
            event.currentTarget.blur();
            return;
          }
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void send();
        }}
      />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={disabled || trimmed === ""}>
          {gt`Send`}
        </Button>
        {running ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!canOperate || stopping}
            onClick={() => void stop()}
          >
            {gt`Stop`}
          </Button>
        ) : null}
        {confirmation === null ? null : (
          <p role="status" className="text-xs text-muted-foreground">
            {confirmation === "queued" ? gt`Queued` : gt`Sent`}
          </p>
        )}
      </div>
      {error === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
