import { ConfigRestoreBodySchema } from "@/lib/schemas/api";
import { createCourseAdminClient } from "@/lib/server/course-db";
import { getConfigVersion, listConfigVersions, loadPublishedConfig, saveConfigVersion } from "@/lib/server/config";
import { ApiError, apiError, ok } from "@/lib/server/errors";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { requireInstructor } from "@/lib/server/session";
import { parseJsonBody, queryParam } from "@/lib/server/validation";

export async function GET(request: Request) {
  try {
    await requireInstructor();
    const admin = createCourseAdminClient();
    const version = Number(queryParam(request, "version", "0"));
    if (version > 0) return ok(await getConfigVersion(admin, version));
    return ok({ versions: await listConfigVersions(admin) });
  } catch (error) {
    return apiError(error);
  }
}

/** Restore: republish a previous version's document as a new version. */
export async function POST(request: Request) {
  try {
    const actor = await requireInstructor();
    const body = await parseJsonBody(request, ConfigRestoreBodySchema);
    const admin = createCourseAdminClient();
    await enforceRateLimit(admin, `config:${actor.email}`, 30, 600);
    const published = await loadPublishedConfig(admin);
    if (actor.role !== "admin" && !published.config.permissions.instructorCanPublishConfig) {
      throw new ApiError(403, "Only an admin can publish configuration changes under the current course permissions.", "FORBIDDEN");
    }
    const previous = await getConfigVersion(admin, body.version);
    const result = await saveConfigVersion(admin, previous.config, actor.email, "published", body.changeSummary ?? `Restored version ${body.version}`);
    return ok({ ...result, restoredFrom: body.version });
  } catch (error) {
    return apiError(error);
  }
}
