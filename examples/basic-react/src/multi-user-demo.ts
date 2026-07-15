import { createCollaborationService } from "@notebook/core";

const service = createCollaborationService({
  notebookId: "nb-demo",
  initialCellOrder: ["c1", "c2", "c3", "c4"]
});

service.registerReplica("replica-a");
service.registerReplica("replica-b");

service.applyOperation({
  opId: "op-1",
  replicaId: "replica-a",
  type: "cell.move",
  notebookId: "nb-demo",
  cellId: "c3",
  toIndex: 1,
  timestamp: "2026-07-03T00:00:00.000Z"
});

service.applyOperation({
  opId: "op-2",
  replicaId: "replica-b",
  type: "cell.move",
  notebookId: "nb-demo",
  cellId: "c2",
  toIndex: 3,
  timestamp: "2026-07-03T00:00:00.000Z"
});

console.log(service.getReplicaState("replica-a").cellOrder);
console.log(service.getReplicaState("replica-b").cellOrder);
