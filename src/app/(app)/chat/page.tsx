import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChatLoader } from "@/components/chat/chat-loader";
import { groupStart } from "@/lib/commerce/group";
import { momentIn } from "@/lib/moment";
import { currentUser } from "@/lib/session";
import { suggestFor } from "@/lib/suggestions";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const moment = await momentIn(user.city);
  const [suggestion, group] = await Promise.all([moment && suggestFor(user, moment), groupStart(user)]);
  return <ChatLoader userId={user.id} name={user.name.split(" ")[0]} suggestion={suggestion} groupStart={group} />;
}
