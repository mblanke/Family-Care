// parent/ParentToday.tsx — parent mode's Today: three things, in the order of the morning.
// Pills, "we're doing fine", and a way to reach family. Everything else (bills, feed,
// birthdays, photos) belongs to the family's dashboard, not the parent's.
import { useQuery } from "@tanstack/react-query";
import { Phone, Volume2, TriangleAlert, CalendarClock } from "lucide-react";
import { api } from "../api/client";
import { keys } from "@/api/hooks";
import type { Contact, TodayData } from "../api/types";
import type { Nudge } from "../api/types";
import { formatTime } from "../lib/format";
import { useNow } from "@/lib/useNow";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/QueryState";
import { CheckinCard } from "@/components/CheckinCard";
import { PillboxToday } from "@/components/PillboxToday";
import { EnablePushButton } from "@/components/EnablePushButton";
import { composeDaySummary } from "@/lib/readDay";
import { speak, speechSynthesisSupported } from "@/lib/voice";

function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function ParentToday({ data, personId, nudges }: { data: TodayData; personId: number | null; nudges: Nudge[] }) {
  const now = useNow();
  const dateLine = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const next = data.appointments.find((a) => new Date(a.start).getTime() > now.getTime());

  return (
    <div className="flex flex-col gap-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-base font-semibold text-muted-foreground">{greetingFor(now.getHours())}</p>
          <h2 className="font-display text-huge font-bold leading-tight">{dateLine}</h2>
          {/* Context, not a fourth task: the one thing on the calendar a parent needs to know. */}
          {next && (
            <p className="flex items-center gap-2 text-big font-semibold">
              <CalendarClock className="h-6 w-6 shrink-0 text-primary" aria-hidden />
              {formatTime(next.start)} · {next.title}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-2">
          <EnablePushButton />
          {speechSynthesisSupported() && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => speak(composeDaySummary(data, nudges, now))}
              aria-label="Read me the day"
            >
              <Volume2 className="h-5 w-5" />
              <span className="hidden sm:inline">Read the day</span>
            </Button>
          )}
        </div>
      </header>

      {personId != null && <PillboxToday personId={personId} />}
      <CheckinCard checkedIn={!!data.checked_in_today} />
      <CallCard />
    </div>
  );
}

function CallCard() {
  const { data: list, isLoading, isError, refetch } = useQuery({
    queryKey: keys.contacts,
    queryFn: () => api.get<Contact[]>("/api/contacts"),
  });
  const family = list?.filter((c) => c.role === "family") ?? [];
  const emergency = list?.filter((c) => c.is_emergency && c.role !== "family") ?? [];

  return (
    <Card className="flex flex-col gap-4 p-5">
      <h3 className="font-display text-big font-bold">Call</h3>
      {isLoading && <Skeleton className="h-16 w-full rounded-2xl" />}
      {isError && <ErrorState onRetry={refetch} />}
      {list && (
        <>
          {family.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {family.map((c) => (
                <Button key={c.id} asChild variant="confirm" className="w-full whitespace-normal text-center">
                  <a href={`tel:${c.phone}`} aria-label={`Call ${c.name}`}>
                    <Phone /> {c.name}
                  </a>
                </Button>
              ))}
            </div>
          ) : (
            <p className="text-base text-muted-foreground">
              No family numbers yet. The family can add theirs under Contacts, as "Family".
            </p>
          )}
          {emergency.length > 0 && (
            <div className="flex flex-col gap-3 border-t-2 border-border pt-4">
              <p className="flex items-center gap-2 text-base font-semibold text-destructive">
                <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden /> Emergency
              </p>
              {emergency.map((c) => (
                <Button key={c.id} asChild variant="destructive" className="w-full whitespace-normal text-center">
                  <a href={`tel:${c.phone}`} aria-label={`Call ${c.name}, emergency`}>
                    <Phone /> {c.name}
                  </a>
                </Button>
              ))}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export function ParentTodaySkeleton() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <Skeleton className="h-12 w-72" />
      <Skeleton className="h-40 w-full rounded-2xl" />
      <Skeleton className="h-20 w-full rounded-2xl" />
      <Skeleton className="h-32 w-full rounded-2xl" />
    </div>
  );
}
