import { CRESCENT_DOCUMENTS } from "@/lib/crescent";
import { createCourseAdminClient } from "@/lib/server/course-db";
import { EHRGO_BUCKET as COURSE_MATERIALS_BUCKET } from "@/lib/server/ehrgo";
import { ApiError, apiError } from "@/lib/server/errors";
import { requireCourseUser } from "@/lib/server/session";

const cacheControl = "private, no-store";

export async function GET(_request: Request, { params }: { params: Promise<{ document: string }> }) {
  try {
    await requireCourseUser();
    const { document } = await params;
    const material = CRESCENT_DOCUMENTS.find(({ id }) => id === document);
    if (!material) throw new ApiError(404, "Case document not found.", "CASE_DOCUMENT_NOT_FOUND");

    const { data, error } = await createCourseAdminClient().storage
      .from(COURSE_MATERIALS_BUCKET)
      .download(`fall-2026/crescent/${material.filename}`);
    if (error || !data) {
      throw new ApiError(503, "This case document is temporarily unavailable. Please try again.", "CASE_DOCUMENT_UNAVAILABLE");
    }

    return new Response(data, {
      headers: {
        "Cache-Control": cacheControl,
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${material.filename}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const response = apiError(error);
    response.headers.set("Cache-Control", cacheControl);
    return response;
  }
}
