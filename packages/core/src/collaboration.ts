export interface CollaborationServiceOptions {
  notebookId: string;
  initialCellOrder: string[];
  presenceTtlMs?: number;
}

export interface CellMoveOperation {
  opId: string;
  replicaId: string;
  type: "cell.move";
  notebookId: string;
  cellId: string;
  toIndex: number;
  timestamp: string;
}

export interface PresenceUpdate {
  replicaId: string;
  userId: string;
  displayName: string;
  colorToken: string;
  activeCellId?: string;
  cursorRange?: [number, number];
}

export interface PresenceEntry extends PresenceUpdate {
  lastHeartbeatAt: number;
}

export interface ReplicaState {
  replicaId: string;
  cellOrder: string[];
  appliedOperationIds: string[];
}

export interface CollaborationService {
  registerReplica(replicaId: string): void;
  getReplicaState(replicaId: string): ReplicaState;
  applyOperation(operation: CellMoveOperation): void;
  listOperations(): CellMoveOperation[];
  updatePresence(update: PresenceUpdate): void;
  listPresence(): PresenceEntry[];
}

function compareOperations(left: CellMoveOperation, right: CellMoveOperation): number {
  const byTimestamp = Date.parse(left.timestamp) - Date.parse(right.timestamp);
  if (byTimestamp !== 0) {
    return byTimestamp;
  }

  const byReplica = left.replicaId.localeCompare(right.replicaId);
  if (byReplica !== 0) {
    return byReplica;
  }

  return left.opId.localeCompare(right.opId);
}

function applyMove(cellOrder: string[], operation: CellMoveOperation): string[] {
  const currentIndex = cellOrder.indexOf(operation.cellId);
  if (currentIndex < 0) {
    return cellOrder;
  }

  const next = [...cellOrder];
  next.splice(currentIndex, 1);
  const index = Math.max(0, Math.min(operation.toIndex, next.length));
  next.splice(index, 0, operation.cellId);
  return next;
}

export function createCollaborationService(options: CollaborationServiceOptions): CollaborationService {
  const presenceTtlMs = options.presenceTtlMs ?? 30_000;
  const replicas = new Map<string, ReplicaState>();
  const operations = new Map<string, CellMoveOperation>();
  const presence = new Map<string, PresenceEntry>();
  let dirty = true;

  const recomputeReplicaStates = () => {
    if (!dirty) {
      return;
    }

    const orderedOperations = Array.from(operations.values()).sort(compareOperations);
    const operationIds = orderedOperations.map((operation) => operation.opId);

    replicas.forEach((state, replicaId) => {
      let current = [...options.initialCellOrder];
      orderedOperations.forEach((operation) => {
        if (operation.notebookId !== options.notebookId) {
          return;
        }

        current = applyMove(current, operation);
      });

      replicas.set(replicaId, {
        replicaId,
        cellOrder: current,
        appliedOperationIds: operationIds
      });
    });

    dirty = false;
  };

  return {
    registerReplica(replicaId) {
      if (!replicas.has(replicaId)) {
        replicas.set(replicaId, {
          replicaId,
          cellOrder: [...options.initialCellOrder],
          appliedOperationIds: []
        });
        dirty = true;
      }

      recomputeReplicaStates();
    },

    getReplicaState(replicaId) {
      recomputeReplicaStates();
      const state = replicas.get(replicaId);
      if (!state) {
        return {
          replicaId,
          cellOrder: [...options.initialCellOrder],
          appliedOperationIds: []
        };
      }

      return {
        replicaId: state.replicaId,
        cellOrder: [...state.cellOrder],
        appliedOperationIds: [...state.appliedOperationIds]
      };
    },

    applyOperation(operation) {
      operations.set(operation.opId, operation);
      dirty = true;
    },

    listOperations() {
      return Array.from(operations.values()).sort(compareOperations);
    },

    updatePresence(update) {
      presence.set(update.replicaId, {
        ...update,
        lastHeartbeatAt: Date.now()
      });
    },

    listPresence() {
      const now = Date.now();
      const active = Array.from(presence.values()).filter(
        (entry) => now - entry.lastHeartbeatAt <= presenceTtlMs
      );

      const activeReplicaIds = new Set(active.map((entry) => entry.replicaId));
      Array.from(presence.keys()).forEach((replicaId) => {
        if (!activeReplicaIds.has(replicaId)) {
          presence.delete(replicaId);
        }
      });

      return active;
    }
  };
}
