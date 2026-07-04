import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { isMockMode } from "@/lib/config/server";
import { AppHeader } from "@/components/AppHeader";
import { LoginForm } from "@/components/auth/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const demo = isMockMode();
  if (!demo) {
    const user = await getSessionUser();
    if (user) redirect("/new");
  }
  return (
    <>
      <AppHeader demo={demo} />
      <main className="mx-auto flex max-w-sm flex-col px-4 py-20">
        <LoginForm demo={demo} />
      </main>
    </>
  );
}
