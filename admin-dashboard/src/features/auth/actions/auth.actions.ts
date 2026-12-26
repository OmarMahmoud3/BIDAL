"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { LoginFormValues } from "../schemas/login.schema";
import { authenticateWithPassword, terminateCurrentSession } from "../services/auth.service";
import type { LoginActionResult } from "../types/auth.types";
import { buildLoginRedirectUrl } from "../utils/redirect";

export async function loginAction(input: LoginFormValues): Promise<LoginActionResult> {
  const result = await authenticateWithPassword(input);

  if (result.ok) {
    revalidatePath("/", "layout");
  }

  return result;
}

export async function logoutAction(): Promise<void> {
  await terminateCurrentSession();
  revalidatePath("/", "layout");
  redirect(buildLoginRedirectUrl("signed_out"));
}
