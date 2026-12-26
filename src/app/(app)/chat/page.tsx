import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChatLoader } from "@/components/chat/chat-loader";
import { momentIn, suggestFor } from "@/lib/moment";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const moment = await momentIn(user.city);
  const suggestion = moment && (await suggestFor(user, moment));
  return <ChatLoader userId={user.id} name={user.name.split(" ")[0]} suggestion={suggestion} />;
}
