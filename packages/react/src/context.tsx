import {
  type Command,
  type CommandResult,
  type NotebookKitRuntime,
  type NotebookRuntimeState
} from "@notebook/core";
import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode
} from "react";

interface NotebookRuntimeContextValue {
  runtime: NotebookKitRuntime;
  notebookId: string;
}

const NotebookRuntimeContext = createContext<NotebookRuntimeContextValue | null>(null);

export interface NotebookProviderProps {
  runtime: NotebookKitRuntime;
  notebookId: string;
  children: ReactNode;
}

export function NotebookProvider(props: NotebookProviderProps) {
  const value = useMemo<NotebookRuntimeContextValue>(
    () => ({ runtime: props.runtime, notebookId: props.notebookId }),
    [props.runtime, props.notebookId]
  );

  return <NotebookRuntimeContext.Provider value={value}>{props.children}</NotebookRuntimeContext.Provider>;
}

export function useNotebook() {
  const context = useContext(NotebookRuntimeContext);
  if (!context) {
    throw new Error("useNotebook must be used within NotebookProvider");
  }

  return context;
}

export function useNotebookSelector<T>(selector: (state: NotebookRuntimeState) => T): T {
  const { runtime } = useNotebook();

  const state = useSyncExternalStore(
    runtime.store.subscribe,
    runtime.store.getState,
    runtime.store.getState
  );

  return selector(state);
}

export function useCommand(): (command: Command) => Promise<CommandResult> {
  const { runtime } = useNotebook();
  return runtime.commandBus.dispatch;
}
