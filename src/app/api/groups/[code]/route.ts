import { route, userRoute } from "@/lib/api";
import { stopGroup, viewGroup } from "@/lib/commerce/group";

/** Open to anyone with the link: the code is random and shows only first names and dishes. */
export const GET = route<{ code: string }>(async (_request, { code }) => viewGroup(code));

/** Only the host's own link closes. Anyone else's stays as it is. */
export const DELETE = userRoute<{ code: string }>(async (user, _request, { code }) => stopGroup(user, code));
