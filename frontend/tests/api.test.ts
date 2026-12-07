// Testy api.ts - jedynego miejsca, ktore zna adres backendu.
// Tu najlatwiej zepsuc aplikacje: zly URL, zly parametr albo zle zrozumiany
// kod bledu sprawiaja, ze caly ekran pokazuje bzdury. Fetch jest udawany,
// wiec nie potrzebujemy dzialajacego backendu.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  API_URL,
  cancelReservation,
  createReservation,
  getBestWindows,
  getChargers,
  getCleanShare,
  getEnergyMix,
  getReservations,
} from "../src/api";

const fetchMock = vi.fn();

function reply(body: unknown, status = 200) {
  return { ok: status < 400, status: status, json: async () => body } as unknown as Response;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("adresy endpointow", () => {
  it("miks energii: GET /api/energy-mix", async () => {
    fetchMock.mockResolvedValueOnce(reply([]));

    await getEnergyMix();

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_URL}/api/energy-mix`);
  });

  it("najlepsze okno: godziny ida w parametrze ?hours=", async () => {
    fetchMock.mockResolvedValueOnce(reply({}));

    await getBestWindows(3);

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_URL}/api/best-window?hours=3`);
  });

  it("clean share: data jest zakodowana, godziny doklejone przez &", async () => {
    fetchMock.mockResolvedValueOnce(reply({}));

    await getCleanShare("2026-12-08T10:00:00.000Z", 2);

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${API_URL}/api/clean-share?from=2026-12-08T10%3A00%3A00.000Z&hours=2`,
    );
  });

  it("ladowarki i rezerwacje maja swoje adresy", async () => {
    fetchMock.mockResolvedValue(reply([]));

    await getChargers();
    await getReservations();

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_URL}/api/chargers`);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${API_URL}/api/reservations`);
  });
});

describe("bledy backendu", () => {
  it("rzuca wyjatek z kodem HTTP, gdy odpowiedz nie jest OK", async () => {
    fetchMock.mockResolvedValueOnce(reply({ error: "padlo" }, 502));

    await expect(getEnergyMix()).rejects.toThrow("HTTP error: 502");
  });
});

describe("createReservation", () => {
  it("wysyla POST z JSON-em i zwraca zapisana rezerwacje", async () => {
    const saved = {
      id: "abc",
      chargerId: "ch1",
      startTime: "2026-12-08T10:00:00.000Z",
      endTime: "2026-12-08T12:00:00.000Z",
    };
    fetchMock.mockResolvedValueOnce(reply(saved, 201));

    const result = await createReservation("ch1", "2026-12-08T10:00:00.000Z", 2);

    expect(result).toEqual({ ok: true, reservation: saved });

    const call = fetchMock.mock.calls[0];
    expect(call?.[0]).toBe(`${API_URL}/api/reservations`);
    expect(call?.[1]).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chargerId: "ch1",
        startTime: "2026-12-08T10:00:00.000Z",
        durationHours: 2,
      }),
    });
  });

  it("zamienia 409 na { ok: false, status: 409 } - ekran wie, ze termin jest zajety", async () => {
    fetchMock.mockResolvedValueOnce(reply({ error: "zajete" }, 409));

    const result = await createReservation("ch1", "2026-12-08T10:00:00.000Z", 2);

    expect(result).toEqual({ ok: false, status: 409 });
  });

  it("przekazuje 400 i 404 bez zmian", async () => {
    fetchMock.mockResolvedValueOnce(reply({}, 400));
    fetchMock.mockResolvedValueOnce(reply({}, 404));

    expect(await createReservation("ch1", "2020-01-01T10:00:00.000Z", 2)).toEqual({
      ok: false,
      status: 400,
    });
    expect(await createReservation("zle-id", "2026-12-08T10:00:00.000Z", 2)).toEqual({
      ok: false,
      status: 404,
    });
  });
});

describe("cancelReservation", () => {
  it("zwraca true, gdy backend usunal rezerwacje", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 204 } as unknown as Response);

    expect(await cancelReservation("abc")).toBe(true);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_URL}/api/reservations/abc`);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "DELETE" });
  });

  it("zwraca false, gdy rezerwacji juz nie ma (404)", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 } as unknown as Response);

    expect(await cancelReservation("abc")).toBe(false);
  });
});
