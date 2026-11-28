import { Circle, Loader2 } from "lucide-react";
import { cn } from "@/vendor/fabric-chat/lib";
import { TONES, type Tone } from "@/vendor/fabric-chat/agent/tones";
import { friendlyTaskState, type TaskState } from "@/types/a2a";

// Fabric's StatusPill knows sandbox words (ready / failed / warm). A2A task states get the same
// pill markup with Fabric's tones: working = sage, done = success, failed = danger, waiting on the
// caller or cancelled = warning.
const TONE: Record<TaskState, Tone> = {
  TASK_STATE_UNSPECIFIED: "neutral",
  TASK_STATE_SUBMITTED: "running",
  TASK_STATE_WORKING: "running",
  TASK_STATE_COMPLETED: "success",
  TASK_STATE_FAILED: "danger",
  TASK_STATE_REJECTED: "danger",
  TASK_STATE_CANCELED: "warning",
  TASK_STATE_INPUT_REQUIRED: "warning",
  TASK_STATE_AUTH_REQUIRED: "warning",
};

export function TaskStatePill({ state, className }: { state: TaskState; className?: string }) {
  const tone = TONES[TONE[state] ?? "neutral"];
  const active = state === "TASK_STATE_WORKING" || state === "TASK_STATE_SUBMITTED";
  return (
    <span
      data-testid="task-state"
      data-state={state}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        tone.border,
        tone.bg,
        tone.text,
        className
      )}
    >
      {active ? <Loader2 className="size-3 animate-spin" /> : <Circle className="size-1.5 fill-current" />}
      {friendlyTaskState(state)}
    </span>
  );
}
