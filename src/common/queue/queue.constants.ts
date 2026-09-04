export const BACKGROUND_TASK_QUEUE = "background-tasks";

export interface BackgroundTaskJob {
  type: string;
  payload: Record<string, unknown>;
}
