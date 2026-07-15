import { selectors } from "@notebook/core";
import { useState, type CSSProperties } from "react";

import { useCommand, useNotebookSelector } from "./context";
import { combineClassNames } from "./styling";

export interface AgentCellClasses {
  label: string;
  promptInput: string;
  saveButton: string;
}

export interface AgentCellProps {
  notebookId: string;
  cellId: string;
  className?: string;
  style?: CSSProperties;
  classes?: Partial<AgentCellClasses>;
}

export function AgentCell(props: AgentCellProps) {
  const dispatch = useCommand();
  const cell = useNotebookSelector((state) => selectors.selectCell(state, props.notebookId, props.cellId));
  const [localPrompt, setLocalPrompt] = useState(cell?.prompt ?? "");

  if (!cell) {
    return null;
  }

  const savePrompt = async () => {
    await dispatch({
      id: crypto.randomUUID(),
      type: "cell.update",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        notebookId: props.notebookId,
        cellId: props.cellId,
        patch: {
          prompt: localPrompt,
          kind: "agent"
        }
      }
    });
  };

  return (
    <section
      aria-label="agent-cell-editor"
      className={combineClassNames("notebook-agent-cell", props.className)}
      style={props.style}
    >
      <label
        htmlFor={`agent-prompt-${props.cellId}`}
        className={combineClassNames("notebook-agent-cell__label", props.classes?.label)}
      >
        Agent Prompt
      </label>
      <textarea
        id={`agent-prompt-${props.cellId}`}
        className={combineClassNames("notebook-agent-cell__prompt", props.classes?.promptInput)}
        value={localPrompt}
        onChange={(event) => setLocalPrompt(event.target.value)}
      />
      <button
        type="button"
        className={combineClassNames("notebook-agent-cell__save", props.classes?.saveButton)}
        onClick={() => void savePrompt()}
      >
        Save Prompt
      </button>
    </section>
  );
}
