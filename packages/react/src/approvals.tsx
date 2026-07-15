import { selectors } from "@notebook/core";
import type { CSSProperties } from "react";

import { useCommand, useNotebookSelector } from "./context";
import { combineClassNames } from "./styling";

export interface ApprovalWorkflowPanelClasses {
  title: string;
  summaryLine: string;
  actions: string;
  actionButton: string;
  approveButton: string;
  rejectButton: string;
  timeline: string;
  timelineItem: string;
  emptyMessage: string;
}

export interface ApprovalWorkflowPanelProps {
  workspaceId: string;
  notebookId: string;
  cellId: string;
  className?: string;
  style?: CSSProperties;
  classes?: Partial<ApprovalWorkflowPanelClasses>;
}

export function ApprovalWorkflowPanel(props: ApprovalWorkflowPanelProps) {
  const dispatch = useCommand();

  const plan = useNotebookSelector((state) =>
    selectors.selectLatestExecutionPlanForCell(state, props.notebookId, props.cellId)
  );
  const approval = useNotebookSelector((state) =>
    plan ? selectors.selectApprovalForPlan(state, plan.id) : undefined
  );

  const timeline = useNotebookSelector((state) =>
    state.diagnostics.events
      .filter((event) => {
        const payload = event.payload as Record<string, unknown>;
        if (typeof payload.planId === "string") {
          return payload.planId === plan?.id;
        }

        const planPayload = payload.plan as { id?: string } | undefined;
        if (planPayload?.id) {
          return planPayload.id === plan?.id;
        }

        return false;
      })
      .slice(-20)
  );

  const decide = async (state: "approved" | "rejected") => {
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
        decidedBy: "approval-panel"
      }
    });
  };

  if (!plan) {
    return (
      <section
        aria-label="approval-workflow"
        className={combineClassNames("notebook-approval-workflow", props.className)}
        style={props.style}
      >
        <h3 className={combineClassNames("notebook-approval-workflow__title", props.classes?.title)}>
          Approval Workflow
        </h3>
        <p className={combineClassNames("notebook-approval-workflow__empty-message", props.classes?.emptyMessage)}>
          No execution plan generated yet.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="approval-workflow"
      className={combineClassNames("notebook-approval-workflow", props.className)}
      style={props.style}
    >
      <h3 className={combineClassNames("notebook-approval-workflow__title", props.classes?.title)}>
        Approval Workflow
      </h3>
      <p className={combineClassNames("notebook-approval-workflow__summary", props.classes?.summaryLine)}>
        {`Plan ${plan.id}`}
      </p>
      <p className={combineClassNames("notebook-approval-workflow__summary", props.classes?.summaryLine)}>
        {`Plan state: ${plan.status}`}
      </p>
      <p className={combineClassNames("notebook-approval-workflow__summary", props.classes?.summaryLine)}>
        {`Approval state: ${approval?.state ?? "none"}`}
      </p>

      <div className={combineClassNames("notebook-approval-workflow__actions", props.classes?.actions)}>
        <button
          type="button"
          className={combineClassNames(
            "notebook-approval-workflow__button",
            props.classes?.actionButton,
            props.classes?.approveButton
          )}
          onClick={() => void decide("approved")}
          disabled={!approval || approval.state !== "pending"}
        >
          Approve
        </button>
        <button
          type="button"
          className={combineClassNames(
            "notebook-approval-workflow__button",
            props.classes?.actionButton,
            props.classes?.rejectButton
          )}
          onClick={() => void decide("rejected")}
          disabled={!approval || approval.state !== "pending"}
        >
          Reject
        </button>
      </div>

      <ol className={combineClassNames("notebook-approval-workflow__timeline", props.classes?.timeline)}>
        {timeline.map((event) => (
          <li
            key={event.id}
            className={combineClassNames("notebook-approval-workflow__timeline-item", props.classes?.timelineItem)}
          >
            {`${event.type} @ ${event.timestamp}`}
          </li>
        ))}
      </ol>
    </section>
  );
}
