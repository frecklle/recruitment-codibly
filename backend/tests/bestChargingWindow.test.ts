// Testy taska 2 - najczystsze okno ladowania i podglad "clean share".
// Prawdziwe API nie jest wolane: fetch jest podmieniony na atrape, ktora zwraca
// przygotowane interwaly. Dzieki temu test sprawdza nasza logike, nie pogode w UK.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getBestWindow, getCleanShare } from "../src/bestChargingWindow.js";

const HALF_HOUR = 30 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

const fetchMock = vi.fn();

// Interwal taki, jak go zwraca API: "2026-12-08T10:00Z" + sklad miksu.
function intervalAt(fromMs: number, clean: number) {
  return {
    from: new Date(fromMs).toISOString().slice(0, 16) + "Z",
    to: new Date(fromMs + HALF_HOUR).toISOString().slice(0, 16) + "Z",
    generationmix: [
      { fuel: "nuclear", perc: clean },
      { fuel: "gas", perc: 100 - clean },
    ],
  };
}

// Odpowiedz API: { data: [...] }.
function apiReply(data: unknown) {
  return { ok: true, json: async () => ({ data: data }) } as unknown as Response;
}

// Jutro o 00:00 UTC - od tego momentu API ma prognoze na dwa dni.
function forecastStart(): number {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 1);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getCleanShare - granice interwalow z API", () => {
  it("pomija interwal, ktory konczy sie dokladnie na poczatku terminu", async () => {
    // API dokleja na poczatku interwal, ktory konczy sie w "from".
    // 09:30-10:00 nie nalezy do terminu 10:00-11:00, wiec nie moze psuc sredniej.
    fetchMock.mockResolvedValueOnce(
      apiReply([
        intervalAt(Date.parse("2026-12-08T09:30:00Z"), 100),
        intervalAt(Date.parse("2026-12-08T10:00:00Z"), 20),
        intervalAt(Date.parse("2026-12-08T10:30:00Z"), 40),
      ])
    );

    const result = await getCleanShare("2026-12-08T10:00:00Z", 1);

    expect(result.intervals).toBe(2);
    expect(result.expected).toBe(2);
    expect(result.clean).toBe(30); // (20 + 40) / 2, a nie (100 + 20 + 40) / 3
  });

  it("pomija interwal, ktory zaczyna sie dokladnie na koncu terminu", async () => {
    // 11:00-11:30 wypada po terminie 10:00-11:00 - tez do odrzucenia.
    fetchMock.mockResolvedValueOnce(
      apiReply([
        intervalAt(Date.parse("2026-12-08T10:00:00Z"), 20),
        intervalAt(Date.parse("2026-12-08T10:30:00Z"), 40),
        intervalAt(Date.parse("2026-12-08T11:00:00Z"), 100),
      ])
    );

    const result = await getCleanShare("2026-12-08T10:00:00Z", 1);

    expect(result.intervals).toBe(2);
    expect(result.clean).toBe(30);
  });

  it("zaokragla start w dol do pelnych pol godzin (API nie zna 10:17)", async () => {
    fetchMock.mockResolvedValueOnce(apiReply([intervalAt(Date.parse("2026-12-08T10:00:00Z"), 50)]));

    await getCleanShare("2026-12-08T10:17:00Z", 1);

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://api.carbonintensity.org.uk/generation/2026-12-08T10:00Z/2026-12-08T11:00Z"
    );
  });

  it("dla 6 godzin oczekuje 12 interwalow", async () => {
    fetchMock.mockResolvedValueOnce(apiReply([intervalAt(Date.parse("2026-12-08T10:00:00Z"), 50)]));

    const result = await getCleanShare("2026-12-08T10:00:00Z", 6);

    expect(result.expected).toBe(12);
  });

  it("zwraca clean = null, gdy API nie ma jeszcze prognozy", async () => {
    fetchMock.mockResolvedValueOnce(apiReply([]));

    const result = await getCleanShare("2030-12-08T10:00:00Z", 2);

    expect(result).toEqual({
      from: "2030-12-08T10:00:00Z",
      hours: 2,
      intervals: 0,
      expected: 4,
      clean: null,
    });
  });

  it("rzuca blad, gdy API odpowie kodem innym niz 200", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 502 } as unknown as Response);

    await expect(getCleanShare("2026-12-08T10:00:00Z", 1)).rejects.toThrow("502");
  });
});

describe("getBestWindow", () => {
  // 96 interwalow (dwa dni), z czystoscia 10% - poza wskazanymi indeksami.
  function twoDays(cleanAt: (index: number) => number) {
    const start = forecastStart();
    const list = [];

    for (let i = 0; i < 96; i = i + 1) {
      list.push(intervalAt(start + i * HALF_HOUR, cleanAt(i)));
    }

    return list;
  }

  it("wybiera okno z najwyzsza srednia czystej energii", async () => {
    // Najczystsze 2 godziny (4 interwaly) to indeksy 10-13.
    fetchMock.mockResolvedValueOnce(apiReply(twoDays((i) => (i >= 10 && i <= 13 ? 90 : 10))));

    const result = await getBestWindow(2);

    expect(result.intervals).toBe(96);
    expect(result.missing).toBe(0);
    expect(result.windows).toHaveLength(1);
    expect(result.windows[0]?.clean).toBe(90);
    expect(result.windows[0]?.start).toBe(new Date(forecastStart() + 10 * HALF_HOUR).toISOString().slice(0, 16) + "Z");
  });

  it("konczy okno na koncu ostatniego interwalu, nie na jego poczatku", async () => {
    fetchMock.mockResolvedValueOnce(apiReply(twoDays((i) => (i >= 10 && i <= 13 ? 90 : 10))));

    const result = await getBestWindow(2);

    // Okno 10-13: start = poczatek 10. interwalu, koniec = koniec 13. interwalu.
    const expectedEnd =
      new Date(forecastStart() + 14 * HALF_HOUR).toISOString().slice(0, 16) + "Z";

    expect(result.windows[0]?.end).toBe(expectedEnd);
  });

  it("przy remisie zwraca wszystkie najlepsze okna", async () => {
    // Dwa takie same, najczystsze fragmenty: 0-1 i 20-21.
    fetchMock.mockResolvedValueOnce(
      apiReply(twoDays((i) => (i <= 1 || (i >= 20 && i <= 21) ? 90 : 10)))
    );

    const result = await getBestWindow(1);

    expect(result.windows).toHaveLength(2);
    expect(result.windows[0]?.clean).toBe(90);
    expect(result.windows[1]?.clean).toBe(90);
  });

  it("nie liczy okna, ktore nie ma kompletu interwalow", async () => {
    // 3 interwaly i prosba o 2 godziny (4 interwaly) - nie ma zadnego okna.
    fetchMock.mockResolvedValueOnce(apiReply(twoDays((i) => (i < 3 ? 90 : 10)).slice(0, 3)));

    const result = await getBestWindow(2);

    expect(result.windows).toHaveLength(0);
  });

  it("liczy, ile interwalow brakowalo w odpowiedzi API", async () => {
    fetchMock.mockResolvedValueOnce(apiReply(twoDays(() => 50).slice(0, 95)));

    const result = await getBestWindow(1);

    expect(result.intervals).toBe(95);
    expect(result.missing).toBe(1);
  });

  it("umie znalezc okno na samym koncu drugiego dnia", async () => {
    // Najczystsze 6 godzin (12 interwalow) to ostatnie 12 interwalow zakresu.
    fetchMock.mockResolvedValueOnce(apiReply(twoDays((i) => (i >= 84 ? 95 : 5))));

    const result = await getBestWindow(6);

    expect(result.windows).toHaveLength(1);
    expect(result.windows[0]?.start).toBe(
      new Date(forecastStart() + 84 * HALF_HOUR).toISOString().slice(0, 16) + "Z"
    );
    expect(result.windows[0]?.end).toBe(new Date(forecastStart() + 96 * HALF_HOUR).toISOString().slice(0, 16) + "Z");
  });

  it("rzuca blad, gdy API odpowie kodem innym niz 200", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 } as unknown as Response);

    await expect(getBestWindow(1)).rejects.toThrow("500");
  });
});

describe("getBestWindow - czas trwania", () => {
  it("kazda godzina to dwa interwaly po 30 minut", async () => {
    const start = forecastStart();
    const list = [];

    for (let i = 0; i < 96; i = i + 1) {
      list.push(intervalAt(start + i * HALF_HOUR, 50));
    }

    fetchMock.mockResolvedValueOnce(apiReply(list));

    const result = await getBestWindow(6);

    // 6h = 12 interwalow: start pierwszego okna + 12 * 30 minut = koniec ostatniego.
    const window = result.windows[0];
    expect(Date.parse(window?.end ?? "") - Date.parse(window?.start ?? "")).toBe(6 * HOUR);
  });
});
