"use server";

import { revalidatePath } from "next/cache";

import type { AdminActionResult } from "@/features/auth";

import type { ModerateListingInput } from "../schemas/listing-moderation.schema";
import { moderateAdminListing } from "../services/listings.service";
import type { ModeratedListingResult } from "../types/listing.types";

export async function moderateListingAction(
  input: ModerateListingInput
): Promise<AdminActionResult<ModeratedListingResult>> {
  const result = await moderateAdminListing(input);

  if (result.ok) {
    revalidatePath("/listings");
    revalidatePath(`/listings/${result.data.listingId}`);
    revalidatePath("/");
  }

  return result;
}
