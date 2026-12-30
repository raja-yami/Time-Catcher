export const PRIORITY_RANK = Object.freeze({
  high: 3,
  medium: 2,
  low: 1,
});

export function cloneState(obj) {
  return structuredClone(obj);
}

export function createTask({
  id,
  name,
  due,
  remainingMinutes,
  type = 'flexible',
  minimumSession = 15,
  priority = 'medium',
  order = 1,
}) {
  return {
    id,
    name,
    due,
    remainingMinutes,
    type,
    minimumSession: type === 'flexible' ? minimumSession : null,
    priority,
    order,
  };
}

export function createSlot({
  id,
  label,
  start,
  end,
  status = 'active',
  reservationId = null,
  reservedTaskId = null,
  reservationNeedsReview = false,
}) {
  return {
    id,
    label,
    start,
    end,
    status,
    reservationId,
    reservedTaskId,
    reservationNeedsReview,
  };
}

export function createSession({
  id,
  taskId,
  slotId,
  start,
  end,
  allocationType = 'automatic',
  reservationId = null,
  allocationStatus = 'scheduled',
  fragments = null,
}) {
  const initialFragments = Array.isArray(fragments)
    ? cloneState(fragments)
    : [{ start, end, origin: 'initial' }];
  return {
    id,
    taskId,
    slotId,
    start,
    end,
    allocationType,
    reservationId,
    allocationStatus,
    fragments: initialFragments,
  };
}

export function createModeState(mode = 'personal', initial = {}) {
  return {
    mode,
    version: initial.version ?? 1,
    nextOrder: initial.nextOrder ?? 1,
    nextId: initial.nextId ?? 1,
    tasks: Array.isArray(initial.tasks) ? cloneState(initial.tasks) : [],
    slots: Array.isArray(initial.slots) ? cloneState(initial.slots) : [],
    sessions: Array.isArray(initial.sessions) ? cloneState(initial.sessions) : [],
    lastDiff: initial.lastDiff ? cloneState(initial.lastDiff) : null,
  };
}

export function createAppStore({
  demoState = createModeState('demo'),
  personalState = createModeState('personal'),
  activeMode = 'demo',
} = {}) {
  return {
    activeMode,
    modes: {
      demo: {
        state: cloneState(demoState),
        preview: null,
        undoBackup: null,
      },
      personal: {
        state: cloneState(personalState),
        preview: null,
        undoBackup: null,
      },
    },
  };
}

export function nextEntityId(state, prefix) {
  const id = `${prefix}-${state.nextId}`;
  state.nextId += 1;
  return id;
}

export function nextTaskOrder(state) {
  const order = state.nextOrder;
  state.nextOrder += 1;
  return order;
}
