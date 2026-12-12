import type { CourseAssignment } from "./config/types";
import type { AssignmentRelease } from "./types";

/** Use the same release and late-work rules in the guide, worklist and submission handler. */
export function assignmentWindow(assignment: CourseAssignment, release?: AssignmentRelease, now = Date.now()) {
  const late = Boolean(assignment.dueAt && Date.parse(assignment.dueAt) < now);
  const upcoming = Boolean(release?.release_at && Date.parse(release.release_at) > now);
  const closed = assignment.releaseState === "closed" || Boolean(release?.close_at && Date.parse(release.close_at) < now)
    || (late && release?.accept_late === false);
  return { late, upcoming, closed, open: assignment.releaseState === "released" && !upcoming && !closed };
}
