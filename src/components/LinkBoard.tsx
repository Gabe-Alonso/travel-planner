"use client";
import { useCallback, useId, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Avatar, AvatarStack, displayName } from "@/components/Avatar";
import { Thumb } from "@/components/Thumb";
import { Toast } from "@/components/Toast";
import { CURRENCIES, formatMoney, priceBreakdown, priceOf, type PriceBasis } from "@/lib/pricing";
import { errorMessage, hostnameOf } from "@/lib/utils";
import type { LinkItem, LinkPreview, Member, Profile, Upvote } from "@/lib/types";

type Kind = "places" | "housing";

const UPVOTE_TABLE = { places: "place_upvotes", housing: "housing_upvotes" } as const;

export const PLACE_CATEGORIES = [
  "🍽️ Food & drink",
  "🏛️ Sightseeing",
  "🎟️ Activity",
  "🌿 Nature",
  "🛍️ Shopping",
  "🍸 Nightlife",
  "✨ Other",
];

function mapsUrl(name: string, near: string | null) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, near].filter(Boolean).join(", "))}`;
}

export function LinkBoard({
  kind,
  tripId,
  userId,
  isLeader,
  membersCanEdit,
  members,
  items,
  upvotes,
  destinationLabel,
  tripNights = null,
  voterCount = 0,
}: {
  kind: Kind;
  tripId: string;
  userId: string;
  isLeader: boolean;
  /** Group Leader setting: everyone can edit, but removing is still up to the adder or a leader */
  membersCanEdit: boolean;
  members: Member[];
  items: LinkItem[];
  upvotes: Upvote[];
  destinationLabel: string | null;
  /** Housing only: nights between the trip's dates, used when a listing doesn't set its own */
  tripNights?: number | null;
  /** Housing only: how many people the total is split between */
  voterCount?: number;
}) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(items.length === 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dismissError = useCallback(() => setError(null), []);
  const profileById = useMemo(() => new Map(members.map((m) => [m.user_id, m.profile])), [members]);

  const [, startTransition] = useTransition();
  const savingUpvotes = useRef(new Set<string>());
  const [optimisticUpvotes, toggleOptimistic] = useOptimistic(upvotes, (state: Upvote[], itemId: string) => {
    const others = state.filter((u) => u.item_id !== itemId || u.user_id !== userId);
    return others.length < state.length ? others : [...state, { item_id: itemId, user_id: userId }];
  });
  const votersByItem = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const u of optimisticUpvotes) {
      // Upvotes from people who have left the trip don't count
      if (profileById.has(u.user_id)) map.set(u.item_id, [...(map.get(u.item_id) ?? []), u.user_id]);
    }
    return map;
  }, [optimisticUpvotes, profileById]);

  const noun = kind === "places" ? "place" : "stay";
  const categoriesInUse = useMemo(
    () => PLACE_CATEGORIES.filter((c) => items.some((i) => i.category === c)),
    [items],
  );
  // Most upvotes first. Items arrive newest first and the sort is stable, so ties stay newest first.
  const upvoteCount = (item: LinkItem) => votersByItem.get(item.id)?.length ?? 0;
  const shown = items
    .filter((i) => !filter || i.category === filter)
    .sort((a, b) => upvoteCount(b) - upvoteCount(a));

  function toggleUpvote(item: LinkItem) {
    // Ignore taps while the previous one is still saving, so they can't arrive out of order
    if (savingUpvotes.current.has(item.id)) return;
    savingUpvotes.current.add(item.id);
    const removing = votersByItem.get(item.id)?.includes(userId) ?? false;
    setError(null);
    startTransition(async () => {
      toggleOptimistic(item.id);
      const table = createClient().from(UPVOTE_TABLE[kind]);
      const { error } = removing
        ? await table.delete().eq("trip_id", tripId).eq("item_id", item.id).eq("user_id", userId)
        : await table.insert({ trip_id: tripId, item_id: item.id, user_id: userId });
      savingUpvotes.current.delete(item.id);
      // 23505: already upvoted from another tab or device, which is what they wanted anyway
      if (error && error.code !== "23505") {
        setError(
          error.code === "PGRST205"
            ? "Upvotes need a quick database update first: run supabase/migrations/004_upvotes.sql in Supabase."
            : errorMessage(error),
        );
      }
      router.refresh();
    });
  }

  async function remove(item: LinkItem) {
    if (!confirm(`Remove "${item.name}"?`)) return;
    const { error } = await createClient().from(kind).delete().eq("id", item.id);
    if (error) setError(errorMessage(error));
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {kind === "places" && categoriesInUse.length > 1 && (
            <>
              <button
                className={`rounded-full px-3 py-1 text-sm ${!filter ? "bg-brand-600 text-white" : "bg-surface text-stone-700 ring-1 ring-stone-200"}`}
                onClick={() => setFilter(null)}
              >
                All ({items.length})
              </button>
              {categoriesInUse.map((c) => (
                <button
                  key={c}
                  className={`rounded-full px-3 py-1 text-sm ${filter === c ? "bg-brand-600 text-white" : "bg-surface text-stone-700 ring-1 ring-stone-200"}`}
                  onClick={() => setFilter(c)}
                >
                  {c}
                </button>
              ))}
            </>
          )}
        </div>
        {!showForm && (
          <button className="btn btn-primary" onClick={() => setShowForm(true)}>
            ＋ Add a {noun}
          </button>
        )}
      </div>

      {showForm && (
        <LinkForm
          kind={kind}
          tripId={tripId}
          userId={userId}
          destinationLabel={destinationLabel}
          tripNights={tripNights}
          onDone={() => {
            setShowForm(false);
            router.refresh();
          }}
          onCancel={items.length ? () => setShowForm(false) : undefined}
        />
      )}

      {error && <Toast message={error} onDismiss={dismissError} />}

      {items.length === 0 && !showForm && (
        <div className="card px-6 py-12 text-center text-stone-500">Nothing here yet.</div>
      )}

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((item) => {
          if (item.id === editingId) {
            return (
              <div key={item.id} className="sm:col-span-2 lg:col-span-3">
                <LinkForm
                  kind={kind}
                  tripId={tripId}
                  userId={userId}
                  destinationLabel={destinationLabel}
                  tripNights={tripNights}
                  item={item}
                  onDone={() => {
                    setEditingId(null);
                    router.refresh();
                  }}
                  onCancel={() => setEditingId(null)}
                />
              </div>
            );
          }
          const voters = votersByItem.get(item.id) ?? [];
          const price = kind === "housing" ? priceOf(item) : null;
          const nights = item.nights ?? tripNights;
          const cost = price && priceBreakdown(price, nights, voterCount);
          const badge = !price || !cost
            ? item.price
            : cost.perNight != null
              ? `${formatMoney(cost.perNight, price.currency)} / night`
              : `${formatMoney(price.amount, price.currency)} total`;
          const href = item.url ?? (kind === "places" ? mapsUrl(item.name, destinationLabel) : null);
          const adder = profileById.get(item.added_by ?? "");
          const canRemove = item.added_by === userId || isLeader;
          const canEdit = canRemove || membersCanEdit;
          const site = item.site_name || hostnameOf(item.url) || (kind === "places" && !item.url ? "Google Maps" : null);
          return (
            <article key={item.id} className="card group flex flex-col overflow-hidden">
              <a
                href={href ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="relative block overflow-hidden"
                title={href ? `Open ${site ?? "link"}` : undefined}
              >
                <Thumb
                  src={item.image_url}
                  label={item.name}
                  className="aspect-[16/10] w-full transition duration-300 group-hover:scale-[1.03]"
                />
                {href && (
                  <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white opacity-0 transition group-hover:opacity-100">
                    Open ↗
                  </span>
                )}
                {badge && (
                  <span className="absolute left-2 top-2 rounded-full bg-surface/95 px-2.5 py-0.5 text-sm font-semibold text-stone-900 shadow">
                    {badge}
                  </span>
                )}
              </a>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <a
                      href={href ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="line-clamp-2 font-semibold text-stone-900 hover:text-brand-700"
                    >
                      {item.name}
                    </a>
                    {site && <p className="truncate text-xs text-stone-500">{site}</p>}
                  </div>
                  {canEdit && (
                    <div className="-mr-2 -mt-1 flex shrink-0">
                      <button
                        onClick={() => setEditingId(item.id)}
                        className="btn btn-ghost px-2 py-1 text-stone-500"
                        aria-label={`Edit ${item.name}`}
                      >
                        Edit
                      </button>
                      {canRemove && (
                        <button
                          onClick={() => remove(item)}
                          className="btn btn-ghost px-2 py-1 text-stone-400 hover:text-red-600"
                          title="Remove"
                          aria-label={`Remove ${item.name}`}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {item.category && (
                  <span className="w-fit rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-800">{item.category}</span>
                )}
                {price && cost && (
                  <dl className="grid grid-cols-2 gap-3 rounded-xl bg-stone-100 px-3 py-2">
                    <div>
                      <dt className="text-xs text-stone-500">Total</dt>
                      <dd className="font-semibold tabular-nums text-stone-900">
                        {cost.total != null ? formatMoney(cost.total, price.currency) : "—"}
                      </dd>
                      <dd className="text-xs text-stone-500">
                        {nights
                          ? `${nights} ${nights === 1 ? "night" : "nights"}`
                          : cost.total != null
                            ? "whole stay"
                            : "Needs trip dates or nights"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500">Per person</dt>
                      <dd className="font-semibold tabular-nums text-stone-900">
                        {cost.perPerson != null ? formatMoney(cost.perPerson, price.currency) : "—"}
                      </dd>
                      <dd className="text-xs text-stone-500">
                        {voterCount === 0
                          ? "No one has voted yet"
                          : `${voterCount} ${voterCount === 1 ? "person" : "people"} voted`}
                      </dd>
                    </div>
                  </dl>
                )}
                {item.notes && <p className="whitespace-pre-line text-sm text-stone-600">{item.notes}</p>}
                <div className="mt-auto flex items-center gap-2 pt-2 text-xs text-stone-500">
                  <Avatar profile={adder} size={20} />
                  <span className="min-w-0 truncate">
                    Added by {item.added_by === userId ? "you" : displayName(adder)}
                  </span>
                  <UpvoteButton
                    itemName={item.name}
                    voters={voters.map((id) => ({ id, profile: profileById.get(id) ?? null }))}
                    userId={userId}
                    onToggle={() => toggleUpvote(item)}
                  />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Upvote toggle that also shows who upvoted: a popup on hover or keyboard focus, or
 * their pictures beside the button on touchscreens, which can't hover.
 */
function UpvoteButton({
  itemName,
  voters,
  userId,
  onToggle,
}: {
  itemName: string;
  voters: { id: string; profile: Profile | null }[];
  userId: string;
  onToggle: () => void;
}) {
  const popupId = useId();
  const upvoted = voters.some((v) => v.id === userId);

  return (
    <div className="group/upvote relative ml-auto flex shrink-0 items-center gap-2">
      {voters.length > 0 && (
        <div className="hidden [@media(hover:none)]:block" aria-hidden>
          <AvatarStack profiles={voters.map((v) => v.profile)} size={24} max={3} />
        </div>
      )}
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={upvoted}
        aria-label={`Upvote ${itemName}, ${voters.length} so far`}
        aria-describedby={popupId}
        className={`btn px-3 py-1.5 tabular-nums ${upvoted ? "btn-primary" : "btn-secondary"}`}
      >
        <span aria-hidden>▲</span> {voters.length}
      </button>
      {/* Bottom padding, not margin, so the pointer can cross into the popup without it closing */}
      <div
        id={popupId}
        role="tooltip"
        className="invisible absolute bottom-full right-0 z-10 w-max pb-2 opacity-0 transition-opacity group-hover/upvote:visible group-hover/upvote:opacity-100 group-has-focus-visible/upvote:visible group-has-focus-visible/upvote:opacity-100"
      >
        <div className="max-h-44 max-w-56 overflow-y-auto rounded-xl border border-stone-200 bg-surface px-3 py-2 text-sm text-stone-900 shadow-lg">
          {voters.length === 0 ? (
            <p>No upvotes yet</p>
          ) : (
            <>
              <p className="mb-1.5 text-xs text-stone-500">Upvoted by</p>
              <ul className="space-y-1.5">
                {voters.map((v) => (
                  <li key={v.id} className="flex items-center gap-2">
                    <Avatar profile={v.profile} size={24} />
                    <span className="truncate">{v.id === userId ? "You" : displayName(v.profile)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Adds a new entry, or edits `item` when one is given. */
function LinkForm({
  kind,
  tripId,
  userId,
  destinationLabel,
  tripNights,
  item,
  onDone,
  onCancel,
}: {
  kind: Kind;
  tripId: string;
  userId: string;
  destinationLabel: string | null;
  tripNights: number | null;
  item?: LinkItem;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const fieldId = useId();
  const [url, setUrl] = useState(item?.url ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [imageUrl, setImageUrl] = useState(item?.image_url ?? "");
  const [siteName, setSiteName] = useState(item?.site_name ?? "");
  const [category, setCategory] = useState(item ? (item.category ?? "") : PLACE_CATEGORIES[0]);
  const [notes, setNotes] = useState(item?.notes ?? "");
  const savedPrice = item ? priceOf(item) : null;
  const [amount, setAmount] = useState(savedPrice ? String(savedPrice.amount) : "");
  const [basis, setBasis] = useState<PriceBasis>(savedPrice?.basis ?? "night");
  const [currency, setCurrency] = useState(savedPrice?.currency ?? "USD");
  const [nights, setNights] = useState(item?.nights ? String(item.nights) : "");
  // A price written in a way we couldn't interpret; kept unless a new amount is entered
  const unreadablePrice = item && !savedPrice ? item.price : null;
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewedUrl, setPreviewedUrl] = useState<string | null>(item?.url ?? null);
  const [previewMsg, setPreviewMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function normalizeUrl(raw: string) {
    const v = raw.trim();
    if (!v) return "";
    return /^https?:\/\//i.test(v) ? v : `https://${v}`;
  }

  async function fetchPreview(raw: string, force = false) {
    const target = normalizeUrl(raw);
    if (!target || (target === previewedUrl && !force)) return;
    try {
      new URL(target);
    } catch {
      return;
    }
    setPreviewedUrl(target);
    setLoadingPreview(true);
    setPreviewMsg(null);
    try {
      const res = await fetch(`/api/link-preview?url=${encodeURIComponent(target)}`);
      const data: LinkPreview & { error?: string } = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Preview failed");
      if (data.title) setName((n) => n || cleanTitle(data.title!));
      if (data.image) setImageUrl(data.image);
      setSiteName(data.siteName ?? "");
      if (!data.image) setPreviewMsg("That site wouldn't share a picture. Right-click a photo on the listing, choose “Copy image address”, and paste it below.");
    } catch {
      setPreviewMsg("Couldn't load a preview for that link — you can still fill things in manually.");
    } finally {
      setLoadingPreview(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    let image = imageUrl.trim() || null;
    const finalUrl = normalizeUrl(url) || null;

    // No link and no picture? Try to find a photo of the place on Wikipedia.
    if (!image && !finalUrl && kind === "places") {
      const qs = new URLSearchParams({ name: name.trim(), country: destinationLabel ?? "", strict: "1" });
      const img = await fetch(`/api/city-image?${qs}`).then((r) => r.json()).catch(() => null);
      image = img?.image ?? null;
    }

    const row: Record<string, unknown> = {
      name: name.trim(),
      url: finalUrl,
      image_url: image,
      site_name: siteName.trim() || null,
      notes: notes.trim() || null,
    };
    if (kind === "places") row.category = category || null;
    if (kind === "housing") {
      row.price_amount = amount ? Number(amount) : null;
      row.price_basis = basis;
      row.currency = currency;
      row.nights = nights ? Number(nights) : null;
      row.price = amount ? null : (unreadablePrice ?? null);
    }

    const table = createClient().from(kind);
    const { error } = item
      ? await table.update(row).eq("id", item.id).select("id").single()
      : await table.insert({ ...row, trip_id: tripId, added_by: userId });
    setBusy(false);
    if (error) {
      setError(
        error.code === "PGRST204"
          ? "The database needs a quick update first: run supabase/migrations/003_housing_pricing.sql in Supabase, then save again."
          : error.code === "PGRST116"
            ? "That didn't save. The listing was removed, or you can no longer edit it."
            : errorMessage(error),
      );
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={submit} className="card grid gap-5 p-5 md:grid-cols-[1fr_240px]">
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor={`${fieldId}-url`}>
            {kind === "housing" ? "Listing link (Airbnb, Booking, hotel site…)" : "Link (optional — website, Google Maps, TripAdvisor…)"}
          </label>
          <input
            id={`${fieldId}-url`}
            className="input"
            value={url}
            required={kind === "housing"}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={(e) => fetchPreview(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text");
              setTimeout(() => fetchPreview(pasted), 0);
            }}
            placeholder="https://www.airbnb.com/rooms/…"
          />
          {loadingPreview ? (
            <p className="mt-1 text-xs text-stone-500">Fetching preview…</p>
          ) : (
            url.trim() && (
              <button
                type="button"
                className="mt-1 text-xs font-medium text-brand-700 hover:underline"
                onClick={() => fetchPreview(url, true)}
              >
                Get photo from link
              </button>
            )
          )}
          {previewMsg && <p className="mt-1 text-xs text-amber-700">{previewMsg}</p>}
        </div>
        <div>
          <label className="label" htmlFor={`${fieldId}-name`}>Name</label>
          <input
            id={`${fieldId}-name`}
            className="input"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={kind === "housing" ? "Cozy loft near the old town" : "Time Out Market"}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {kind === "places" ? (
            <div>
              <label className="label" htmlFor={`${fieldId}-cat`}>Category</label>
              <select id={`${fieldId}-cat`} className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                {!category && <option value="">No category</option>}
                {PLACE_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="sm:col-span-2">
              <div className="flex flex-wrap gap-3">
                <div className="min-w-28 flex-1">
                  <label className="label" htmlFor={`${fieldId}-price`}>Price</label>
                  <input
                    id={`${fieldId}-price`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    className="input"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="180"
                  />
                </div>
                <div>
                  <label className="label" htmlFor={`${fieldId}-currency`}>Currency</label>
                  <select id={`${fieldId}-currency`} className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    {CURRENCIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor={`${fieldId}-basis`}>Price is for</label>
                  <select
                    id={`${fieldId}-basis`}
                    className="input"
                    value={basis}
                    onChange={(e) => setBasis(e.target.value as PriceBasis)}
                  >
                    <option value="night">One night</option>
                    <option value="total">The whole stay</option>
                  </select>
                </div>
                <div className="w-28">
                  <label className="label" htmlFor={`${fieldId}-nights`}>Nights</label>
                  <input
                    id={`${fieldId}-nights`}
                    type="number"
                    min="1"
                    max="365"
                    step="1"
                    className="input"
                    value={nights}
                    onChange={(e) => setNights(e.target.value)}
                    placeholder={tripNights ? String(tripNights) : "5"}
                  />
                </div>
              </div>
              <p className="mt-1 text-xs text-stone-500">
                {unreadablePrice && !amount ? `Currently written as “${unreadablePrice}”. ` : ""}
                {tripNights
                  ? `Leave nights empty to use the trip dates (${tripNights} ${tripNights === 1 ? "night" : "nights"}).`
                  : "The trip has no dates yet, so fill in nights to see the total."}
              </p>
            </div>
          )}
          <div className={kind === "housing" ? "sm:col-span-2" : undefined}>
            <label className="label" htmlFor={`${fieldId}-img`}>Image URL</label>
            <input id={`${fieldId}-img`} className="input" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="Filled in from the link" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor={`${fieldId}-notes`}>Notes</label>
          <textarea
            id={`${fieldId}-notes`}
            className="input min-h-16"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={kind === "housing" ? "Sleeps 6, free cancellation until March" : "Go hungry. Open till midnight."}
          />
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary" disabled={busy || loadingPreview || !name.trim()}>
            {busy ? "Saving…" : item ? "Save changes" : `Add ${kind === "places" ? "place" : "stay"}`}
          </button>
          {onCancel && (
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </div>
      <div className="hidden md:block">
        <div className="label">Preview</div>
        <div className="overflow-hidden rounded-xl border border-stone-200">
          <Thumb src={imageUrl || null} label={name || "?"} className="aspect-[16/10] w-full" />
          <div className="p-3">
            <div className="line-clamp-2 text-sm font-semibold">{name || "Name"}</div>
            <div className="truncate text-xs text-stone-500">{siteName || hostnameOf(normalizeUrl(url)) || "—"}</div>
          </div>
        </div>
      </div>
    </form>
  );
}

function cleanTitle(t: string) {
  // Trim common " | Site" / " - Site" suffixes, keep it reasonably short
  const cut = t.split(/\s[|–—]\s/)[0].trim();
  return (cut.length > 3 ? cut : t).slice(0, 140);
}
