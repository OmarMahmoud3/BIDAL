"use server";

import { revalidatePath } from "next/cache";

import type { AdminActionResult } from "@/features/auth";

import type { SetUserAccountStatusInput } from "../schemas/user-moderation.schema";
import { moderateUserAccountStatus } from "../services/users.service";
import type { UpdatedUserStatusResult } from "../types/user.types";

/**
 * Audited Server Action for suspending, banning, or restoring a user account.
 * Authorization (`users.suspend`) is enforced on the server inside `moderateUserAccountStatus`
 * and independently inside PostgreSQL `public.admin_set_user_account_status`.
 */
export async function setUserAccountStatusAction(
  input: SetUserAccountStatusInput
): Promise<AdminActionResult<UpdatedUserStatusResult>> {
  const result = await moderateUserAccountStatus(input);

  if (result.ok) {
    revalidatePath("/users");
    revalidatePath(`/users/${result.data.userId}`);
    revalidatePath("/");
  }

  return result;
}
