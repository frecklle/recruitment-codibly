// Task 2: najczystsze okno ladowania na podstawie dwoch kolejnych dni prognozy.

const API = "https://api.carbonintensity.org.uk/generation";

// Piec zrodel, ktore licza sie jako czysta energia.
const CLEAN_ENERGY = ["biomass", "nuclear", "hydro", "wind", "solar"];

// Jeden interwal to pol godziny, wiec doba to 48 interwalow.
const INTERVALS_PER_DAY = 48;

type Interval = {
  from: string;
  to: string;
  generationmix: { fuel: string; perc: number }[];
};

export type ChargingWindow = {
  start: string;
  end: string;
  startLabel: string;
  endLabel: string;
  clean: number;
};

export type BestWindowResult = {
  hours: number;
  intervals: number;
  from: string;
  to: string;
  missing: number;
  windows: ChargingWindow[];
};

export type CleanShare = {
  from: string;
  hours: number;
  intervals: number;
  expected: number;
  clean: number | null;
};

// Data za `days` dni, np. "2026-12-08".
function dateString(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Czas w formacie, ktory rozumie API: "2026-12-08T10:00Z".
function apiTime(date: Date): string {
  return date.toISOString().slice(0, 16) + "Z";
}

// "2026-12-08T10:00Z" -> "2026-12-08 10:00 UTC" (do pokazania na ekranie).
function label(iso: string): string {
  return iso.slice(0, 10) + " " + iso.slice(11, 16) + " UTC";
}

// Ile procent czystej energii ma jeden interwal?
function cleanOf(interval: Interval): number {
  let total = 0;

  for (const item of interval.generationmix) {
    if (CLEAN_ENERGY.includes(item.fuel)) {
      total = total + item.perc;
    }
  }

  return total;
}

// Pobiera interwaly z API i odrzuca doklejony interwal sprzed "from".
async function fetchIntervals(from: string, to: string): Promise<Interval[]> {
  const response = await fetch(`${API}/${from}/${to}`);

  if (!response.ok) {
    throw new Error(`Carbon Intensity API odpowiedzialo ${response.status}`);
  }

  const body = (await response.json()) as { data: Interval[] };

  return body.data.filter((interval) => interval.from >= from);
}

export async function getBestWindow(hours: number): Promise<BestWindowResult> {
  // Prognoza tylko na jutro i pojutrze.
  const firstDay = `${dateString(1)}T00:00Z`;
  const thirdDay = `${dateString(3)}T00:00Z`;

  const intervals = await fetchIntervals(firstDay, thirdDay);

  // Godzina ladowania = 2 interwaly po 30 minut.
  const size = hours * 2;

  const windows: ChargingWindow[] = [];
  let best = -1;

  // Sliding loop: kazdy mozliwy start okna.
  for (let start = 0; start + size <= intervals.length; start = start + 1) {
    let sum = 0;

    for (let i = start; i < start + size; i = i + 1) {
      const interval = intervals[i];
      if (interval) {
        sum = sum + cleanOf(interval);
      }
    }

    const score = Math.round((sum / size) * 10) / 10;

    if (score > best) {
      best = score;
      windows.length = 0;
    }

    if (score === best) {
      const first = intervals[start];
      const last = intervals[start + size - 1];

      if (first && last) {
        windows.push({
          start: first.from,
          end: last.to,
          startLabel: label(first.from),
          endLabel: label(last.to),
          clean: score,
        });
      }
    }
  }

  const first = intervals[0];
  const last = intervals[intervals.length - 1];

  return {
    hours: hours,
    intervals: intervals.length,
    from: label(first ? first.from : firstDay),
    to: label(last ? last.to : thirdDay),
    missing: INTERVALS_PER_DAY * 2 - intervals.length,
    windows: windows,
  };
}

// Udzial czystej energii w wybranym terminie (np. pod rezerwacje).
// Gdy API nie ma jeszcze prognozy na ten czas - clean jest null.
export async function getCleanShare(fromIso: string, hours: number): Promise<CleanShare> {
  const expected = hours * 2;

  // API zna tylko pelne godziny i polowki - zaokraglamy start w dol.
  const halfHour = 30 * 60 * 1000;
  const startMs = Math.floor(new Date(fromIso).getTime() / halfHour) * halfHour;
  const endMs = startMs + hours * 60 * 60 * 1000;

  const apiFrom = apiTime(new Date(startMs));
  const apiTo = apiTime(new Date(endMs));

  const intervals = await fetchIntervals(apiFrom, apiTo).then((list) =>
    list.filter((interval) => interval.from < apiTo)
  );

  if (intervals.length === 0) {
    return { from: fromIso, hours: hours, intervals: 0, expected: expected, clean: null };
  }

  let sum = 0;

  for (const interval of intervals) {
    sum = sum + cleanOf(interval);
  }

  const clean = Math.round((sum / intervals.length) * 10) / 10;

  return {
    from: fromIso,
    hours: hours,
    intervals: intervals.length,
    expected: expected,
    clean: clean,
  };
}
