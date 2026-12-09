import { PageSkeleton } from "@/components/PageSkeleton";

export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
      <PageSkeleton />
    </main>
  );
}
