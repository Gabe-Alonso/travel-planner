import { redirect } from "next/navigation";
import { getTripContext } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";
import type { Destination } from "@/lib/types";
import { SettingsForm } from "./SettingsForm";

export const metadata = { title: "Trip settings – Wayfarers" };

export default async function SettingsPage({ params }: PageProps<"/trips/[tripId]/settings">) {
  const { tripId } = await params;
  const { supabase } = await requireUser();
  // Start everything at once; row-level security means non-members get nothing back
  const [{ user, trip, members, isLeader }, { data: destinations }, { data: votes }] = await Promise.all([
    getTripContext(tripId),
    supabase.from("destinations").select("*").eq("trip_id", tripId).order("name"),
    supabase.from("votes").select("destination_id").eq("trip_id", tripId),
  ]);
  if (!isLeader) redirect(`/trips/${tripId}/vote`);

  const voteCounts: Record<string, number> = {};
  for (const v of votes ?? []) voteCounts[v.destination_id] = (voteCounts[v.destination_id] ?? 0) + 1;

  return (
    <SettingsForm
      trip={trip}
      userId={user.id}
      members={members}
      destinations={(destinations ?? []) as Destination[]}
      voteCounts={voteCounts}
    />
  );
}
