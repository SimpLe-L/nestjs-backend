export const BACKGROUND_TASK_QUEUE = "background-tasks";
export const BACKGROUND_TASKS_QUEUE = Symbol("BACKGROUND_TASKS_QUEUE");

export interface BackgroundTaskJob {
  type: string;
  payload: Record<string, unknown>;
}
