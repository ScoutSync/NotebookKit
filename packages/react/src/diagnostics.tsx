import type { CSSProperties } from "react";

import { combineClassNames } from "./styling";

export interface TimelineEventItem {
  id: string;
  type: string;
  timestamp: string;
  notebookId?: string;
  executionId?: string;
}

export interface DiagnosticsTimelineViewProps {
  events: TimelineEventItem[];
  notebookId?: string;
  executionId?: string;
  className?: string;
  style?: CSSProperties;
  classes?: Partial<DiagnosticsTimelineViewClasses>;
}

export interface DiagnosticsTimelineViewClasses {
  list: string;
  listItem: string;
  type: string;
  timestamp: string;
  notebookId: string;
  executionId: string;
}

export function DiagnosticsTimelineView(props: DiagnosticsTimelineViewProps) {
  const filtered = props.events.filter((event) => {
    if (props.notebookId && event.notebookId !== props.notebookId) {
      return false;
    }

    if (props.executionId && event.executionId !== props.executionId) {
      return false;
    }

    return true;
  });

  return (
    <section
      aria-label="Diagnostics timeline"
      className={combineClassNames("notebook-diagnostics-timeline", props.className)}
      style={props.style}
    >
      <ul className={combineClassNames("notebook-diagnostics-timeline__list", props.classes?.list)}>
        {filtered.map((event) => (
          <li
            key={event.id}
            className={combineClassNames("notebook-diagnostics-timeline__item", props.classes?.listItem)}
          >
            <span className={combineClassNames("notebook-diagnostics-timeline__type", props.classes?.type)}>
              {event.type}
            </span>
            <span className={combineClassNames("notebook-diagnostics-timeline__timestamp", props.classes?.timestamp)}>
              {event.timestamp}
            </span>
            {event.notebookId ? (
              <span
                className={combineClassNames("notebook-diagnostics-timeline__notebook", props.classes?.notebookId)}
              >
                {event.notebookId}
              </span>
            ) : null}
            {event.executionId ? (
              <span
                className={combineClassNames("notebook-diagnostics-timeline__execution", props.classes?.executionId)}
              >
                {event.executionId}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
