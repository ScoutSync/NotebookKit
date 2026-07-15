import { selectors } from "@notebook/core";
import type { CSSProperties } from "react";

import { useCommand, useNotebookSelector } from "./context";
import { combineClassNames } from "./styling";

export interface ExecutionControlsClasses {
  statusLine: string;
  planLine: string;
  approvalLine: string;
  resultLine: string;
  actions: string;
  actionButton: string;
  generatePlanButton: string;
  requestApprovalButton: string;
  approveButton: string;
  rejectButton: string;
  executeButton: string;
}

export interface ExecutionControlsProps {
  workspaceId: string;
  notebookId: string;
  cellId: string;
  className?: string;
  style?: CSSProperties;
  classes?: Partial<ExecutionControlsClasses>;
}

export function ExecutionControls(props: ExecutionControlsProps) {
  const dispatch = useCommand();

  const cell = useNotebookSelector((state) => selectors.selectCell(state, props.notebookId, props.cellId));
  const plan = useNotebookSelector((state) =>
    selectors.selectLatestExecutionPlanForCell(state, props.notebookId, props.cellId)
  );
  const approval = useNotebookSelector((state) =>
    plan ? selectors.selectApprovalForPlan(state, plan.id) : undefined
  );
  const latestResult = useNotebookSelector((state) =>
    selectors.selectLatestResultForCell(state, props.notebookId, props.cellId)
  );

  const generatePlan = async () => {
    await dispatch({
      id: crypto.randomUUID(),
      type: "execution.plan.generate",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        workspaceId: props.workspaceId,
        notebookId: props.notebookId,
        cellId: props.cellId
      }
    });
  };

  const requestApproval = async () => {
    if (!plan) {
      return;
    }

    await dispatch({
      id: crypto.randomUUID(),
      type: "execution.approval.request",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        planId: plan.id,
        notebookId: props.notebookId,
        cellId: props.cellId
      }
    });
  };

  const resolveApproval = async (state: "approved" | "rejected") => {
    if (!approval) {
      return;
    }

    await dispatch({
      id: crypto.randomUUID(),
      type: "execution.approval.resolve",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        approvalId: approval.id,
        state,
        decidedBy: "reviewer-ui"
      }
    });
  };

  const runPlan = async () => {
    if (!plan) {
      return;
    }

    await dispatch({
      id: crypto.randomUUID(),
      type: "execution.run",
      timestamp: new Date().toISOString(),
      source: "user",
      notebookId: props.notebookId,
      payload: {
        workspaceId: props.workspaceId,
        notebookId: props.notebookId,
        cellId: props.cellId,
        planId: plan.id
      }
    });
  };

  const status = cell?.execution?.status ?? "idle";

  return (
    <section
      aria-label="Execution controls"
      className={combineClassNames("notebook-execution-controls", props.className)}
      style={props.style}
    >
      <p className={combineClassNames("notebook-execution-controls__status", props.classes?.statusLine)}>
        {`Cell status: ${status}`}
      </p>
      <p className={combineClassNames("notebook-execution-controls__plan", props.classes?.planLine)}>
        {`Plan: ${plan?.id ?? "none"}`}
      </p>
      <p className={combineClassNames("notebook-execution-controls__approval", props.classes?.approvalLine)}>
        {`Approval: ${approval?.state ?? "none"}`}
      </p>
      <p className={combineClassNames("notebook-execution-controls__result", props.classes?.resultLine)}>
        {`Latest result: ${latestResult?.id ?? "none"}`}
      </p>

      <div className={combineClassNames("notebook-execution-controls__actions", props.classes?.actions)}>
        <button
          type="button"
          className={combineClassNames(
            "notebook-execution-controls__button",
            props.classes?.actionButton,
            props.classes?.generatePlanButton
          )}
          onClick={() => void generatePlan()}
        >
          Generate Plan
        </button>

        <button
          type="button"
          className={combineClassNames(
            "notebook-execution-controls__button",
            props.classes?.actionButton,
            props.classes?.requestApprovalButton
          )}
          onClick={() => void requestApproval()}
          disabled={!plan}
        >
          Request Approval
        </button>

        <button
          type="button"
          className={combineClassNames(
            "notebook-execution-controls__button",
            props.classes?.actionButton,
            props.classes?.approveButton
          )}
          onClick={() => void resolveApproval("approved")}
          disabled={!approval || approval.state !== "pending"}
        >
          Approve Plan
        </button>

        <button
          type="button"
          className={combineClassNames(
            "notebook-execution-controls__button",
            props.classes?.actionButton,
            props.classes?.rejectButton
          )}
          onClick={() => void resolveApproval("rejected")}
          disabled={!approval || approval.state !== "pending"}
        >
          Reject Plan
        </button>

        <button
          type="button"
          className={combineClassNames(
            "notebook-execution-controls__button",
            props.classes?.actionButton,
            props.classes?.executeButton
          )}
          onClick={() => void runPlan()}
          disabled={!plan || (approval ? approval.state !== "approved" : false)}
        >
          Execute Approved Plan
        </button>
      </div>
    </section>
  );
}
