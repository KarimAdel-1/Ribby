/**
 * Long-running work (the AI steps) runs as Forge async events so it can take up to 15 minutes. This
 * file is the seam: production pushes to a queue; tests run the job inline.
 */
export type Job =
  | {
      kind: "prep";
      jobId: string;
      issueId: string;
      readableTeamChunkIds: string[];
      followUpRatingId?: string;
      proposeForItemId?: string;
    }
  | { kind: "assessment"; jobId: string; issueId: string; interviewId: string }
  | { kind: "rubric"; jobId: string; pageId: string };

export type Scheduler = (job: Job) => Promise<void>;

let scheduler: Scheduler = async () => {
  throw new Error("No job scheduler is configured.");
};
export const setScheduler = (next: Scheduler) => {
  scheduler = next;
};
export const schedule = (job: Job) => scheduler(job);
