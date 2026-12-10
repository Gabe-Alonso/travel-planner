import Link from "next/link";
import { getTripContext } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";
import { LinkBoard } from "@/components/LinkBoard";
import { placeLabel } from "@/lib/utils";
import type { LinkItem, Upvote } from "@/lib/types";

export const metadata = { title: "Places – Wayfarers" };

export default async function PlacesPage({ params }: PageProps<"/trips/[tripId]/places">) {
  const { tripId } = await params;
  const { supabase } = await requireUser();
  // Start everything at once; row-level security means non-members get nothing back
  const [{ user, trip, destination, members, isLeader }, { data: items }, { data: upvotes }] = await Promise.all([
    getTripContext(tripId),
    supabase.from("places").select("*").eq("trip_id", tripId).order("created_at", { ascending: false }),
    supabase.from("place_upvotes").select("item_id, user_id").eq("trip_id", tripId),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-stone-900">
          {destination ? `Places to go in ${destination.name}` : "Places to go"}
        </h2>
        <p className="text-stone-600">Restaurants, sights, bars, hikes — anything the crew wants to check out.</p>
      </div>
      {!destination && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          🗳️ The destination hasn&apos;t been decided yet.{" "}
          <Link href={`/trips/${tripId}/vote`} className="font-medium underline">
            Go vote
          </Link>{" "}
          — you can still start a wishlist here.
        </div>
      )}
      <LinkBoard
        kind="places"
        tripId={tripId}
        userId={user.id}
        isLeader={isLeader}
        membersCanEdit={trip.members_can_edit}
        members={members}
        items={(items ?? []) as LinkItem[]}
        upvotes={(upvotes ?? []) as Upvote[]}
        destinationLabel={destination ? placeLabel(destination) : null}
      />
    </div>
  );
}
