"use server";

import { revalidatePath } from "next/cache";

import type { AdminActionResult } from "@/features/auth";

import type { UpdateAdminSettingInput } from "../schemas/settings.schema";
import { updateAdminSetting } from "../services/settings.service";
import type { AdminSettingItem } from "../types/settings.types";

export async function updateAdminSettingAction(
  input: UpdateAdminSettingInput
): Promise<AdminActionResult<AdminSettingItem>> {
  const result = await updateAdminSetting(input);

  if (result.ok) {
    revalidatePath("/settings");
    revalidatePath("/");
  }

  return result;
}
