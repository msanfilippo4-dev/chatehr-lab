import { createCourseAdminClient } from "@/lib/server/course-db";
import { EHRGO_BUCKET } from "@/lib/server/ehrgo";
import { ApiError, apiError } from "@/lib/server/errors";
import { requireCourseUser, requireInstructor } from "@/lib/server/session";

const directory = "fall-2026/slides/week-12/dec7-walkthrough-v1";
const files = [
  { name: "student.pdf", filename: "FordMS-Dec7-slides.pdf", audience: "class", type: "application/pdf" },
  { name: "checklist.pdf", filename: "FordMS-Dec7-QA-checklist.pdf", audience: "faculty", type: "application/pdf" },
  { name: "notes.pdf", filename: "FordMS-Dec7-speaker-notes.pdf", audience: "faculty", type: "application/pdf" },
  { name: "instructor.pptx", filename: "FordMS-Dec7-presentation.pptx", audience: "faculty", type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
];

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  try {
    const { file } = await params;
    const asset = files.find(item => item.name === file);
    if (!asset) throw new ApiError(404, "Slide file not found.", "NOT_FOUND");
    if (asset.audience === "faculty") await requireInstructor();
    else await requireCourseUser();
    const { data, error } = await createCourseAdminClient().storage.from(EHRGO_BUCKET).download(directory + "/" + asset.name, { cacheNonce: "dec7-careers-24-v1" });
    if (error || !data) throw new ApiError(503, "The slide file is temporarily unavailable. Please try again.", "SLIDES_UNAVAILABLE");
    const disposition = asset.type === "application/pdf" ? "inline" : "attachment";
    return new Response(data, { headers: {
      "Content-Type": asset.type,
      "Content-Disposition": disposition + '; filename="' + asset.filename + '"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    const response = apiError(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
