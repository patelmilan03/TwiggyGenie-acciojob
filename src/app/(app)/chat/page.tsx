import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChatLoader } from "@/components/chat/chat-loader";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return <ChatLoader userId={user.id} name={user.name.split(" ")[0]} />;
}
