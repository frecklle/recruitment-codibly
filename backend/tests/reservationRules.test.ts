// Testy czystych zasad rezerwacji - bez bazy i bez HTTP.
// Tu siedza przypadki graniczne: ile godzin wolno, co z przeszloscia
// i najwazniejsze: kiedy dwie rezerwacje sie nakladaja, a kiedy tylko stykaja.

import { describe, expect, it } from "vitest";

import { checkHours, checkStart, overlaps, rangeOf } from "../src/chargerReservations.js";

// 2026-12-09 10:00 UTC - stala data, zeby testy nie zalezaly od zegara.
const TEN = new Date("2026-12-09T10:00:00Z").getTime();
const HOUR = 60 * 60 * 1000;

describe("checkHours", () => {
  it("przyjmuje kazda pelna godzine od 1 do 6", () => {
    for (const hours of [1, 2, 3, 4, 5, 6]) {
      expect(checkHours(hours)).toBeNull();
    }
  });

  it("odrzuca 0, 7, liczby ujemne i ulamki", () => {
    expect(checkHours(0)).not.toBeNull();
    expect(checkHours(7)).not.toBeNull();
    expect(checkHours(-1)).not.toBeNull();
    expect(checkHours(2.5)).not.toBeNull();
  });

  it("odrzuca NaN (np. gdy frontend nie wysle liczb)", () => {
    expect(checkHours(Number.NaN)).not.toBeNull();
  });
});

describe("checkStart", () => {
  it("przyjmuje date w przyszlosci", () => {
    expect(checkStart("2026-12-09T10:00:00Z", TEN - HOUR)).toBeNull();
  });

  it("przyjmuje start dokladnie teraz (granica: przeszlosc to dopiero < now)", () => {
    expect(checkStart("2026-12-09T10:00:00Z", TEN)).toBeNull();
  });

  it("odrzuca minute w przeszlosci", () => {
    expect(checkStart("2026-12-09T09:59:00Z", TEN)).not.toBeNull();
  });

  it("odrzuca tekst, ktory nie jest data", () => {
    expect(checkStart("jutro rano", Date.now())).not.toBeNull();
  });
});

describe("rangeOf", () => {
  it("koniec to start + godziny", () => {
    const range = rangeOf("2026-12-09T10:00:00Z", 2);

    expect(range.start.toISOString()).toBe("2026-12-09T10:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-12-09T12:00:00.000Z");
  });

  it("6 godzin konczy sie o 16:00", () => {
    const range = rangeOf("2026-12-09T10:00:00Z", 6);

    expect(range.end.toISOString()).toBe("2026-12-09T16:00:00.000Z");
  });
});

describe("overlaps", () => {
  const tenToElevenStart = new Date(TEN);
  const tenToElevenEnd = new Date(TEN + HOUR);

  it("ten sam termin to nakladka", () => {
    expect(overlaps(tenToElevenStart, tenToElevenEnd, new Date(TEN), new Date(TEN + HOUR))).toBe(
      true
    );
  });

  it("styk konca z poczatkiem to NIE nakladka (11:00 konczy, 11:00 zaczyna)", () => {
    const laterStart = new Date(TEN + HOUR);
    const laterEnd = new Date(TEN + 2 * HOUR);

    expect(overlaps(tenToElevenStart, tenToElevenEnd, laterStart, laterEnd)).toBe(false);
  });

  it("styk w druga strone tez nie jest nakladka (10:00 konczy, nasza zaczyna 10:00)", () => {
    const earlierStart = new Date(TEN - HOUR);
    const earlierEnd = new Date(TEN);

    expect(overlaps(tenToElevenStart, tenToElevenEnd, earlierStart, earlierEnd)).toBe(false);
  });

  it("pol godziny wspolnego czasu to nakladka", () => {
    // 10:30-11:30 nachodzi na 10:00-11:00 o 30 minut.
    expect(
      overlaps(tenToElevenStart, tenToElevenEnd, new Date(TEN + HOUR / 2), new Date(TEN + HOUR * 1.5))
    ).toBe(true);
  });

  it("dluzsza rezerwacja obejmujaca nasza w calosci to nakladka", () => {
    expect(
      overlaps(tenToElevenStart, tenToElevenEnd, new Date(TEN - HOUR), new Date(TEN + 2 * HOUR))
    ).toBe(true);
  });

  it("nasza rezerwacja obejmujaca istniejaca w calosci to nakladka", () => {
    expect(
      overlaps(tenToElevenStart, tenToElevenEnd, new Date(TEN + 15 * 60 * 1000), new Date(TEN + 30 * 60 * 1000))
    ).toBe(true);
  });

  it("terminy rozne o jeden dzien sie nie nakladaja", () => {
    expect(
      overlaps(tenToElevenStart, tenToElevenEnd, new Date(TEN + 24 * HOUR), new Date(TEN + 25 * HOUR))
    ).toBe(false);
  });
});
