"use server";

import { revalidatePath } from "next/cache";

import type { AdminActionResult } from "@/features/auth";

import type {
  AudiencePreviewInput,
  SendNotificationCampaignInput,
} from "../schemas/notification.schema";
import {
  previewAdminNotificationAudience,
  sendAdminNotificationCampaign,
} from "../services/notifications.service";
import type {
  AudiencePreviewResult,
  SendNotificationCampaignResult,
} from "../types/notification.types";

export async function previewNotificationAudienceAction(
  input: AudiencePreviewInput
): Promise<AdminActionResult<AudiencePreviewResult>> {
  return previewAdminNotificationAudience(input);
}

export async function sendNotificationCampaignAction(
  input: SendNotificationCampaignInput
): Promise<AdminActionResult<SendNotificationCampaignResult>> {
  const result = await sendAdminNotificationCampaign(input);

  if (result.ok) {
    revalidatePath("/notifications");
    revalidatePath(`/notifications/${result.data.campaignId}`);
    revalidatePath("/");
  }

  return result;
}
