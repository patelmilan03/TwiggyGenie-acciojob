import { readBody, userRoute } from "@/lib/api";
import { profileUpdateSchema, publicProfile, updateProfile } from "@/lib/users";

export const GET = userRoute(async (user) => publicProfile(user));

export const PATCH = userRoute(async (user, request) =>
  publicProfile(await updateProfile(user.id, await readBody(request, profileUpdateSchema))),
);
