// Task 1: sredni miks energii dla trzech dni (dzis, jutro, pojutrze).

export type DayMix = {
  date: string;
  intervals: number;
  fuels: Record<string, number>;
  clean: number;
};

// Piec zrodel, ktore licza sie jako czysta energia.
const CLEAN_ENERGY = ["biomass", "nuclear", "hydro", "wind", "solar"];

// Dzisiejsza data, np. "2026-12-07".
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// Data za dwa dni, np. "2026-12-09". Funkcja nazywa sie TwoDays ale dodaje +3 zeby handlowac caly 2 dzien do polnocy 3 dnia.
function inTwoDays(): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 3);
  return date.toISOString().slice(0, 10);
}

export async function getEnergyMix(): Promise<DayMix[]> {
  const response = await fetch(
    `https://api.carbonintensity.org.uk/generation/${today()}T00:30Z/${inTwoDays()}T00:00Z`
  );

  const body = (await response.json()) as {
    data: { from: string; generationmix: { fuel: string; perc: number }[] }[];
  };

  // Dzien -> laczne perc per fuel.
  const days: Record<string, Record<string, number>> = {};
  const counts: Record<string, number> = {};

  for (const interval of body.data) {
    const day = interval.from.slice(0, 10);
    const totals = (days[day] ??= {});
    counts[day] = (counts[day] ?? 0) + 1;

    for (const item of interval.generationmix) {
      totals[item.fuel] = (totals[item.fuel] ?? 0) + item.perc;
    }
  }

  // Podziel sumy przez liczbe interwalow w danym dniu, zeby dostac sredni udzial w %.
  for (const day of Object.keys(days)) {
    const totals = days[day];
    const count = counts[day];
    if (!totals || !count) continue;

    for (const fuel of Object.keys(totals)) {
      const average = (totals[fuel] ?? 0) / count;
      totals[fuel] = Math.round(average * 10) / 10;
    }
  }

  // Kazdy dzien jako osobny obiekt + suma czystych zrodel.
  const result: DayMix[] = [];

  for (const day of Object.keys(days)) {
    const totals = days[day];
    if (!totals) continue;

    let totalCleanEnergy = 0;

    for (const fuel of Object.keys(totals)) {
      if (CLEAN_ENERGY.includes(fuel)) {
        totalCleanEnergy = totalCleanEnergy + (totals[fuel] ?? 0);
      }
    }

    result.push({
      date: day,
      intervals: counts[day] ?? 0,
      fuels: totals,
      clean: Math.round(totalCleanEnergy * 10) / 10,
    });
  }

  // Dni rosnaco: dzis, jutro, pojutrze.
  return result.sort((a, b) => a.date.localeCompare(b.date));
}
