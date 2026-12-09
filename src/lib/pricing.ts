import type { LinkItem } from "@/lib/types";

export type PriceBasis = "night" | "total";

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY", "MXN", "CHF", "NZD", "SEK", "NOK", "DKK", "THB", "BRL"];

export type Price = { amount: number; basis: PriceBasis; currency: string };

/** Nights between two YYYY-MM-DD dates, or null if either is missing or they don't span a night. */
export function nightsBetween(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const nights = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
  return nights > 0 ? nights : null;
}

/**
 * Listings added before prices were structured only have free text like "$180 / night".
 * Returns null when the text is ambiguous, in which case it is shown as written.
 */
export function parsePriceText(text: string | null | undefined): Price | null {
  if (!text) return null;
  if (/person|people|guest|\bpp\b|week|month/i.test(text)) return null;
  const numbers = text.replace(/(\d)[.,](?=\d{3}(?!\d))/g, "$1").match(/\d+(?:\.\d+)?/g);
  if (numbers?.length !== 1) return null;
  const amount = Number(numbers[0]);
  if (!(amount > 0)) return null;

  const code = CURRENCIES.find((c) => new RegExp(c, "i").test(text));
  const currency =
    code ?? (text.includes("€") ? "EUR" : text.includes("£") ? "GBP" : text.includes("¥") ? "JPY"
      : /C\$|CA\$/.test(text) ? "CAD" : /A\$|AU\$/.test(text) ? "AUD" : "USD");
  return { amount, basis: /total|whole|entire/i.test(text) ? "total" : "night", currency };
}

export function priceOf(item: LinkItem): Price | null {
  if (item.price_amount != null) {
    return { amount: Number(item.price_amount), basis: item.price_basis ?? "night", currency: item.currency ?? "USD" };
  }
  return parsePriceText(item.price);
}

/** Works out whichever of nightly / total / per-person can be known from what we have. */
export function priceBreakdown(price: Price, nights: number | null, people: number) {
  const total = price.basis === "total" ? price.amount : nights ? price.amount * nights : null;
  const perNight = price.basis === "night" ? price.amount : nights ? price.amount / nights : null;
  return { total, perNight, perPerson: total != null && people > 0 ? total / people : null };
}

export function formatMoney(amount: number, currency: string) {
  // Drop the cents when there aren't any. Fixed locale so server and browser render the same text.
  const whole = Math.abs(amount - Math.round(amount)) < 0.005;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  }).format(amount);
}
