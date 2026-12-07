// Testy taska 1 - sredni miks energii na dzien.
// API jest podmienione na atrape, wiec sprawdzamy tylko nasze sumowanie i dzielenie.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getEnergyMix } from "../src/energyMix.js";

const HALF_HOUR = 30 * 60 * 1000;

const fetchMock = vi.fn();

// Jeden interwal z konkretnym skladem miksu.
function intervalAt(fromMs: number, mix: Record<string, number>) {
  const generationmix = [];

  for (const fuel of Object.keys(mix)) {
    generationmix.push({ fuel: fuel, perc: mix[fuel] ?? 0 });
  }

  return {
    from: new Date(fromMs).toISOString().slice(0, 16) + "Z",
    generationmix: generationmix,
  };
}

// "2026-12-08" + 48 interwalow = cala doba.
function day(date: string, count: number, mix: Record<string, number> | ((i: number) => Record<string, number>)) {
  const start = Date.parse(`${date}T00:00:00Z`);
  const list = [];

  for (let i = 0; i < count; i = i + 1) {
    const values = typeof mix === "function" ? mix(i) : mix;
    list.push(intervalAt(start + i * HALF_HOUR, values));
  }

  return list;
}

function apiReply(data: unknown) {
  return { ok: true, json: async () => ({ data: data }) } as unknown as Response;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getEnergyMix", () => {
  it("dzieli sume przez 48 interwalow i zwraca sredni udzial w procentach", async () => {
    fetchMock.mockResolvedValueOnce(
      apiReply(day("2026-12-08", 48, { nuclear: 40, wind: 30, gas: 30 }))
    );

    const result = await getEnergyMix();

    expect(result).toHaveLength(1);
    expect(result[0]?.date).toBe("2026-12-08");
    expect(result[0]?.intervals).toBe(48);
    expect(result[0]?.fuels).toEqual({ nuclear: 40, wind: 30, gas: 30 });
  });

  it("dzieli przez tyle interwalow, ile naprawde przyszlo (47, nie 48)", async () => {
    // Gdy API nie doda ostatniego interwalu, srednia i tak ma sie zgadzac.
    fetchMock.mockResolvedValueOnce(
      apiReply(day("2026-12-08", 47, { wind: 10, gas: 90 }))
    );

    const result = await getEnergyMix();

    expect(result[0]?.intervals).toBe(47);
    expect(result[0]?.fuels.wind).toBe(10);
  });

  it("zaokragla srednia do jednego miejsca po przecinku", async () => {
    // (10 + 10 + 11) / 3 = 10.333... -> 10.3
    fetchMock.mockResolvedValueOnce(
      apiReply([
        intervalAt(Date.parse("2026-12-08T00:00:00Z"), { wind: 10 }),
        intervalAt(Date.parse("2026-12-08T00:30:00Z"), { wind: 10 }),
        intervalAt(Date.parse("2026-12-08T01:00:00Z"), { wind: 11 }),
      ])
    );

    const result = await getEnergyMix();

    expect(result[0]?.fuels.wind).toBe(10.3);
  });

  it("liczy clean tylko z pieciu czystych zrodel", async () => {
    fetchMock.mockResolvedValueOnce(
      apiReply(day("2026-12-08", 48, { wind: 20, nuclear: 15, coal: 40, gas: 25 }))
    );

    const result = await getEnergyMix();

    // clean = wind + nuclear = 35. coal i gas nie licza sie.
    expect(result[0]?.clean).toBe(35);
  });

  it("liczy kazdy dzien osobno i sortuje dni rosnaco", async () => {
    const tomorrow = day("2026-12-09", 48, { wind: 20, gas: 80 });
    const today = day("2026-12-08", 48, { wind: 80, gas: 20 });

    fetchMock.mockResolvedValueOnce(apiReply([...tomorrow, ...today]));

    const result = await getEnergyMix();

    expect(result.map((entry) => entry.date)).toEqual(["2026-12-08", "2026-12-09"]);
    expect(result[0]?.clean).toBe(80);
    expect(result[1]?.clean).toBe(20);
  });
});
