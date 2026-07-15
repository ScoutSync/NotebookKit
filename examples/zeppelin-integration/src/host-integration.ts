import {
  createDeterministicExecutor,
  createDeterministicPlanner,
  createInMemoryPersistenceAdapter,
  createNotebookKit
} from "@notebook/core";
import { createZeppelinToolPlugin } from "@notebook/zeppelin";

export function createHostRuntime() {
  return createNotebookKit({
    persistenceAdapter: createInMemoryPersistenceAdapter(),
    planner: createDeterministicPlanner(),
    executor: createDeterministicExecutor(),
    tools: [createZeppelinToolPlugin()],
    policy: {
      requireApproval: true
    }
  });
}
