"use server";

import { revalidatePath } from "next/cache";

import type { AdminActionResult } from "@/features/auth";

import type { TransitionReportInput } from "../schemas/report-moderation.schema";
import { transitionAdminReport } from "../services/reports.service";
import type { TransitionedReportResult } from "../types/report.types";

export async function transitionReportAction(
  input: TransitionReportInput
): Promise<AdminActionResult<TransitionedReportResult>> {
  const result = await transitionAdminReport(input);

  if (result.ok) {
    revalidatePath("/reports");
    revalidatePath(`/reports/${result.data.reportId}`);
    revalidatePath("/");
  }

  return result;
}
