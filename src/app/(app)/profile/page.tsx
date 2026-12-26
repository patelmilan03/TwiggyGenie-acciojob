import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConnectAssistant } from "@/components/connect-assistant";
import { LogoutButton } from "@/components/logout-button";
import { ProfileForm } from "@/components/profile-form";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { name, email, city, address, diet, allergens, budget } = user;
  return (
    <div className="page">
      <div className="max-w-2xl space-y-12">
        <section>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="page-title">{name}</h1>
              <p className="text-muted">{email ?? "Demo account"}</p>
            </div>
            <LogoutButton />
          </div>
          <ProfileForm profile={{ city, address, diet, allergens, budget }} />
        </section>
        <ConnectAssistant />
      </div>
    </div>
  );
}
