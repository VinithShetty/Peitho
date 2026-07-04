import { isMockMode } from "@/lib/config/server";
import { liveDbNeedsSetup } from "@/lib/datastore/health";
import { AppHeader } from "@/components/AppHeader";
import { NewClient } from "@/components/new/NewClient";
import { SetupNotice } from "@/components/SetupNotice";

export const dynamic = "force-dynamic";

export default async function NewPage() {
  const demo = isMockMode();
  const needsSetup = await liveDbNeedsSetup();
  return (
    <>
      <AppHeader active="new" demo={demo} />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {needsSetup ? <SetupNotice /> : <NewClient />}
      </main>
    </>
  );
}
