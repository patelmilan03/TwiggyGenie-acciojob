import { route } from "@/lib/api";
import { viewGroup } from "@/lib/commerce/group";

/** Open to anyone with the link: the code is random and shows only first names and dishes. */
export const GET = route<{ code: string }>(async (_request, { code }) => viewGroup(code));
