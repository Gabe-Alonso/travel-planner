import { getTripContext } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";
import { LinkBoard } from "@/components/LinkBoard";
import { nightsBetween } from "@/lib/pricing";
import { placeLabel } from "@/lib/utils";
import type { LinkItem, Upvote } from "@/lib/types";

export const metadata = { title: "Housing – Wayfarers" };

export default async function HousingPage({ params }: PageProps<"/trips/[tripId]/housing">) {
  const { tripId } = await params;
  const { supabase } = await requireUser();
  // Start everything at once; row-level security means non-members get nothing back
  const [{ user, trip, destination, members, isLeader }, { data: items }, { data: upvotes }, { data: votes }] = await Promise.all([
    getTripContext(tripId),
    supabase.from("housing").select("*").eq("trip_id", tripId).order("created_at", { ascending: false }),
    supabase.from("housing_upvotes").select("item_id, user_id").eq("trip_id", tripId),
    supabase.from("votes").select("user_id").eq("trip_id", tripId),
  ]);
  // People who voted and are still on the trip (someone can have several votes)
  const voters = new Set((votes ?? []).map((v) => v.user_id));
  const voterCount = members.filter((m) => voters.has(m.user_id)).length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-stone-900">
          {destination ? `Places to stay in ${destination.name}` : "Places to stay"}
        </h2>
        <p className="text-stone-600">
          Paste a listing link and we&apos;ll grab the photo and title when the site allows it. Costs per person are
          split between everyone who has voted.
        </p>
      </div>
      <LinkBoard
        kind="housing"
        tripId={tripId}
        userId={user.id}
        isLeader={isLeader}
        membersCanEdit={trip.members_can_edit}
        members={members}
        items={(items ?? []) as LinkItem[]}
        upvotes={(upvotes ?? []) as Upvote[]}
        destinationLabel={destination ? placeLabel(destination) : null}
        tripNights={nightsBetween(trip.start_date, trip.end_date)}
        voterCount={voterCount}
      />
    </div>
  );
}
