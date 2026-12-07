// Testy czesci rezerwacji, ktora dotyka bazy.
// Prawdziwej bazy tu nie ma - "pg" jest podmieniony na atrape, ktora zwraca
// dokladnie takie odpowiedzi, jakie dalaby baza (np. ze termin jest zajety).

import { beforeEach, describe, expect, it, vi } from "vitest";

// Atrapa zapytan do bazy. Kazdy test ustawia, co ma zwrocic.
const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock("pg", () => ({
  default: {
    Pool: class {
      query = query;
    },
  },
}));

import { cancelReservation, createReservation } from "../src/chargerReservations.js";

const CHARGER = "11111111-1111-1111-1111-111111111111";
const START = "2030-12-09T10:00:00Z";

// Baza zwrocila zapisana rezerwacje.
const SAVED = {
  id: "22222222-2222-2222-2222-222222222222",
  chargerId: CHARGER,
  startTime: new Date(START),
  endTime: new Date("2030-12-09T12:00:00Z"),
};

beforeEach(() => {
  query.mockReset();
});

describe("createReservation - walidacja bez bazy", () => {
  it("odrzuca zla liczbe godzin i nie pyta bazy", async () => {
    const result = await createReservation(CHARGER, START, 2.5);

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "hours musi byc cala liczba od 1 do 6.",
    });
    expect(query).not.toHaveBeenCalled();
  });

  it("odrzuca start w przeszlosci i nie pyta bazy", async () => {
    const result = await createReservation(CHARGER, "2020-01-01T10:00:00Z", 2);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });
});

describe("createReservation - zajety termin w bazie", () => {
  it("zwraca 409, gdy ta sama ladowarka ma juz rezerwacje w tym czasie", async () => {
    // Baza znajduje istniejaca rezerwacje, ktora nachodzi na nasz termin.
    query.mockResolvedValueOnce({ rows: [{ id: SAVED.id }] });

    const result = await createReservation(CHARGER, START, 2);

    expect(result).toEqual({
      ok: false,
      status: 409,
      error: "Ta ladowarka jest juz zarezerwowana w tym terminie.",
    });
  });

  it("409 konczy sprawe - nic nie jest zapisywane", async () => {
    query.mockResolvedValueOnce({ rows: [{ id: SAVED.id }] });

    await createReservation(CHARGER, START, 2);

    // Tylko jedno zapytanie: SELECT szukajacy kolizji. INSERT sie nie odbyl.
    expect(query).toHaveBeenCalledTimes(1);
    expect(String(query.mock.calls[0]?.[0])).toContain("select id from reservations");
  });

  it("pyta baze o dokladne granice terminu (start i koniec)", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({ rows: [SAVED] });

    await createReservation(CHARGER, START, 2);

    // params: [chargerId, start, koniec]. Koniec = start + 2h.
    expect(query.mock.calls[0]?.[1]).toEqual([
      CHARGER,
      "2030-12-09T10:00:00.000Z",
      "2030-12-09T12:00:00.000Z",
    ]);
  });
});

describe("createReservation - wolny termin", () => {
  it("zapisuje rezerwacje, gdy nic nie koliduje", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({ rows: [SAVED] });

    const result = await createReservation(CHARGER, START, 2);

    expect(result).toEqual({ ok: true, reservation: SAVED });
    expect(String(query.mock.calls[1]?.[0])).toContain("insert into reservations");
  });

  it("zwraca 500, gdy baza nie odda zapisanego wiersza", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({ rows: [] });

    const result = await createReservation(CHARGER, START, 2);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(500);
  });
});

describe("createReservation - bledy bazy", () => {
  it("zwraca 404, gdy nie ma ladowarki o takim id (klucz obcy 23503)", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    query.mockRejectedValueOnce({ code: "23503" });

    const result = await createReservation(CHARGER, START, 2);

    expect(result).toEqual({ ok: false, status: 404, error: "Nie ma ladowarki o takim id." });
  });

  it("zwraca 404, gdy id nie jest uuid (22P02)", async () => {
    query.mockRejectedValueOnce({ code: "22P02" });

    const result = await createReservation("to-nie-uuid", START, 2);

    expect(result).toEqual({ ok: false, status: 404, error: "Nie ma ladowarki o takim id." });
  });

  it("zwraca 500 przy nieznanym bledzie bazy", async () => {
    query.mockRejectedValueOnce(new Error("connection lost"));

    const result = await createReservation(CHARGER, START, 2);

    expect(result).toEqual({ ok: false, status: 500, error: "Nie udalo sie zapisac rezerwacji." });
  });
});

describe("cancelReservation", () => {
  it("zwraca true, gdy rezerwacja zostala usunieta", async () => {
    query.mockResolvedValueOnce({ rowCount: 1 });

    expect(await cancelReservation(SAVED.id)).toBe(true);
  });

  it("zwraca false, gdy takiej rezerwacji juz nie ma", async () => {
    query.mockResolvedValueOnce({ rowCount: 0 });

    expect(await cancelReservation(SAVED.id)).toBe(false);
  });
});
