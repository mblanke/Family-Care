// Calm weather line for the Today header. Hidden entirely unless the server
// has coordinates configured (see /api/config).
import { useQuery } from "@tanstack/react-query";
import { CloudSun } from "lucide-react";
import { api } from "../api/client";
import { useAppConfig } from "@/api/hooks";
import type { Weather } from "../api/types";

export function WeatherChip() {
  const { data: config } = useAppConfig();
  const enabled = config?.weather_enabled === true;
  const { data } = useQuery({
    queryKey: ["weather"],
    queryFn: () => api.get<Weather>("/api/weather"),
    enabled,
    staleTime: 30 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
  });

  if (!enabled || !data) return null;
  return (
    <p className="flex items-center gap-2 text-base font-semibold text-muted-foreground">
      <CloudSun className="h-5 w-5 shrink-0 text-tint-appt-ink" aria-hidden />
      {data.temp}° · {data.condition} · High {data.high}°, low {data.low}°
    </p>
  );
}
