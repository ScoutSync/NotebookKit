import {
  selectors,
  type Artifact,
  type NotebookRuntimeState,
  type RendererOutput
} from "@notebook/core";
import type { CSSProperties, ReactElement, ReactNode } from "react";

import { useNotebook, useNotebookSelector } from "./context";
import { combineClassNames } from "./styling";

export interface NotebookSlots {
  notebookContainer: (props: { children: ReactNode; className?: string; style?: CSSProperties }) => ReactElement;
  cellRenderer: (props: { notebookId: string; cellId: string }) => ReactElement;
  artifactRenderer: (props: { artifact: Artifact; output: RendererOutput }) => ReactElement;
}

export interface NotebookViewClasses {
  status: string;
  title: string;
  cellList: string;
}

export interface NotebookViewProps {
  notebookId: string;
  className?: string;
  style?: CSSProperties;
  classes?: Partial<NotebookViewClasses>;
  slots?: Partial<NotebookSlots>;
}

export function NotebookView(props: NotebookViewProps) {
  const notebook = useNotebookSelector((state) => selectors.selectNotebook(state, props.notebookId));

  if (!notebook) {
    return (
      <div
        role="status"
        className={combineClassNames("notebook-view__status", props.classes?.status, props.className)}
        style={props.style}
      >
        Notebook not found
      </div>
    );
  }

  const Container =
    props.slots?.notebookContainer ??
    ((slotProps: { children: ReactNode; className?: string; style?: CSSProperties }) => (
      <section className={slotProps.className} style={slotProps.style}>
        {slotProps.children}
      </section>
    ));

  return (
    <Container className={combineClassNames("notebook-view", props.className)} style={props.style}>
      <h2 className={combineClassNames("notebook-view__title", props.classes?.title)}>{notebook.title}</h2>
      <div className={combineClassNames("notebook-view__cells", props.classes?.cellList)}>
        {notebook.cellOrder.map((cellId) => {
          if (props.slots?.cellRenderer) {
            return <props.slots.cellRenderer key={cellId} notebookId={props.notebookId} cellId={cellId} />;
          }

          return <CellView key={cellId} notebookId={props.notebookId} cellId={cellId} slots={props.slots} />;
        })}
      </div>
    </Container>
  );
}

export interface CellViewProps {
  notebookId: string;
  cellId: string;
  className?: string;
  style?: CSSProperties;
  classes?: Partial<CellViewClasses>;
  slots?: Partial<NotebookSlots>;
}

export interface CellViewClasses {
  header: string;
  kind: string;
  status: string;
  prompt: string;
  artifacts: string;
}

export function CellView(props: CellViewProps) {
  const { runtime } = useNotebook();
  const cell = useNotebookSelector((state) => selectors.selectCell(state, props.notebookId, props.cellId));
  const artifacts = useNotebookSelector((state) => selectors.selectArtifactsForCell(state, props.cellId));

  if (!cell) {
    return null;
  }

  const status = cell.execution?.status ?? "idle";

  return (
    <article
      data-cell-id={props.cellId}
      className={combineClassNames("notebook-cell", props.className)}
      style={props.style}
    >
      <header className={combineClassNames("notebook-cell__header", props.classes?.header)}>
        <strong className={combineClassNames("notebook-cell__kind", props.classes?.kind)}>
          {cell.kind.toUpperCase()} Cell
        </strong>
        <p className={combineClassNames("notebook-cell__status", props.classes?.status)}>{`Status: ${status}`}</p>
      </header>

      <pre className={combineClassNames("notebook-cell__prompt", props.classes?.prompt)}>{cell.prompt}</pre>

      {artifacts.length > 0 ? (
        <div className={combineClassNames("notebook-cell__artifacts", props.classes?.artifacts)}>
          {artifacts.map((artifact) => {
            const output = runtime.rendererRegistry.render(artifact, runtime.store.getState().datasets);
            if (props.slots?.artifactRenderer) {
              return <props.slots.artifactRenderer key={artifact.id} artifact={artifact} output={output} />;
            }

            return <ArtifactView key={artifact.id} artifact={artifact} output={output} />;
          })}
        </div>
      ) : null}
    </article>
  );
}

export interface ArtifactViewClasses {
  text: string;
  table: string;
  image: string;
  json: string;
  tableHeaderCell: string;
  tableBodyCell: string;
}

export interface ArtifactViewProps {
  artifact: Artifact;
  output: RendererOutput;
  className?: string;
  style?: CSSProperties;
  classes?: Partial<ArtifactViewClasses>;
}

export function ArtifactView(props: ArtifactViewProps) {
  const { artifact, output } = props;

  if (output.kind === "text") {
    return (
      <pre
        data-artifact-id={artifact.id}
        className={combineClassNames(
          "notebook-artifact",
          "notebook-artifact--text",
          props.className,
          props.classes?.text
        )}
        style={props.style}
      >
        {output.text}
      </pre>
    );
  }

  if (output.kind === "table") {
    return (
      <table
        data-artifact-id={artifact.id}
        className={combineClassNames(
          "notebook-artifact",
          "notebook-artifact--table",
          props.className,
          props.classes?.table
        )}
        style={props.style}
      >
        <thead>
          <tr>
            {output.columns.map((column) => (
              <th
                key={column}
                className={combineClassNames("notebook-artifact__table-header-cell", props.classes?.tableHeaderCell)}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {output.rows.map((row, index) => (
            <tr key={`${artifact.id}-${index}`}>
              {output.columns.map((column) => (
                <td
                  key={`${artifact.id}-${index}-${column}`}
                  className={combineClassNames("notebook-artifact__table-body-cell", props.classes?.tableBodyCell)}
                >
                  {String(row[column] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (output.kind === "image") {
    return (
      <img
        data-artifact-id={artifact.id}
        src={output.uri}
        alt={output.alt ?? artifact.title}
        className={combineClassNames(
          "notebook-artifact",
          "notebook-artifact--image",
          props.className,
          props.classes?.image
        )}
        style={props.style}
      />
    );
  }

  return (
    <pre
      data-artifact-id={artifact.id}
      className={combineClassNames(
        "notebook-artifact",
        "notebook-artifact--json",
        props.className,
        props.classes?.json
      )}
      style={props.style}
    >
      {JSON.stringify(output.value, null, 2)}
    </pre>
  );
}

export interface NotebookTheme {
  colors: {
    surface: string;
    border: string;
    text: string;
    accent: string;
  };
  fontFamily: string;
}

export interface NotebookThemeOverrides {
  colors?: Partial<NotebookTheme["colors"]>;
  fontFamily?: string;
}

export function createNotebookTheme(overrides: NotebookThemeOverrides = {}): NotebookTheme {
  return {
    colors: {
      surface: "#fbf8ef",
      border: "#d8cdb0",
      text: "#1f2937",
      accent: "#c2410c",
      ...overrides.colors
    },
    fontFamily: overrides.fontFamily ?? "'IBM Plex Sans', 'Helvetica Neue', sans-serif"
  };
}

export function selectNotebookState<T>(
  state: NotebookRuntimeState,
  notebookId: string,
  selector: (state: NotebookRuntimeState, notebookId: string) => T
): T {
  return selector(state, notebookId);
}
