import { z } from "zod";
import { SPOKEN_LANGUAGES, transcribe } from "@/lib/agent/transcribe";
import { userRoute } from "@/lib/api";
import { CommerceError } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;

const formSchema = z.object({ audio: z.instanceof(Blob), language: z.enum(SPOKEN_LANGUAGES) });

export const POST = userRoute(async (user, request) => {
  await rateLimit(`voice:${user.id}`, 6, 60);
  // New accounts are easy to make, so this keeps one visitor from using up the day's free recordings.
  await rateLimit(`voice-ip:${clientIp(request)}`, 30, 3600);
  const form = await request.formData().catch(() => null);
  const parsed = formSchema.safeParse(form && Object.fromEntries(form));
  if (!parsed.success) throw new CommerceError("INVALID_INPUT", "The recording couldn't be read. Please try again.");
  return { text: await transcribe(parsed.data.audio, parsed.data.language) };
});
