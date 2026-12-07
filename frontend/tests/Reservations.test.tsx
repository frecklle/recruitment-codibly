// Testy zakladki "Rezerwacje" - najbardziej zlozonego ekranu w aplikacji.
// Sprawdzamy to, co widzi uzytkownik: podglad czystej energii, tlumaczenie
// bledow backendu na zdania po polsku i odswiezanie listy po anulowaniu.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Cale api.ts jest podmienione - komponent nie wola prawdziwego backendu.
vi.mock("../src/api", () => ({
  getChargers: vi.fn(),
  getReservations: vi.fn(),
  getCleanShare: vi.fn(),
  createReservation: vi.fn(),
  cancelReservation: vi.fn(),
}));

import Reservations from "../src/Reservations";
import * as api from "../src/api";

const CHARGERS = [
  { id: "ch1", name: "London Supercharger", location: "Canada Square" },
  { id: "ch2", name: "TotalEnergies", location: "Southwood Lawn Road" },
];

const RESERVATION = {
  id: "res1",
  chargerId: "ch1",
  startTime: "2030-12-08T10:00:00.000Z",
  endTime: "2030-12-08T12:00:00.000Z",
};

const NO_FORECAST = { from: "2030-12-08T10:00:00.000Z", hours: 2, intervals: 0, expected: 4, clean: null };
const FORECAST = { from: "2030-12-08T10:00:00.000Z", hours: 2, intervals: 4, expected: 4, clean: 40.6 };

beforeEach(() => {
  vi.resetAllMocks();

  vi.mocked(api.getChargers).mockResolvedValue(CHARGERS);
  vi.mocked(api.getReservations).mockResolvedValue([]);
  vi.mocked(api.getCleanShare).mockResolvedValue(FORECAST);
});

// Komponent pobiera dane w useEffect, wiec czekamy na pierwszy render z danymi.
async function renderLoaded() {
  render(<Reservations />);

  await screen.findByText("Wszystkie rezerwacje (0)");
}

describe("Reservations - ladowanie danych", () => {
  it("pokazuje ladowarki z bazy i informacje o braku rezerwacji", async () => {
    await renderLoaded();

    expect(screen.getAllByText("London Supercharger").length).toBeGreaterThan(0);
    expect(screen.getByText("TotalEnergies")).toBeInTheDocument();
    expect(screen.getByText("Brak rezerwacji. Zarezerwuj pierwszą powyżej.")).toBeInTheDocument();
  });

  it("pokazuje blad, gdy backend nie odpowiada", async () => {
    vi.mocked(api.getChargers).mockRejectedValue(new Error("network"));

    render(<Reservations />);

    expect(
      await screen.findByText("Nie udało się pobrać danych. Czy backend działa na porcie 3001?"),
    ).toBeInTheDocument();
  });
});

describe("Reservations - podglad czystej energii", () => {
  it("pokazuje procent czystej energii dla wybranego terminu", async () => {
    await renderLoaded();

    expect(await screen.findByText("40.6% czystej energii")).toBeInTheDocument();
    expect(screen.getByText(/4 z 4/)).toBeInTheDocument();
  });

  it("mowi wprost, gdy API nie ma jeszcze prognozy (clean = null)", async () => {
    vi.mocked(api.getCleanShare).mockResolvedValue(NO_FORECAST);

    await renderLoaded();

    expect(await screen.findByText(/Brak danych o czystej energii dla tego terminu/)).toBeInTheDocument();
  });

  it("pokazuje blad podgladu, gdy zapytanie sie nie uda", async () => {
    vi.mocked(api.getCleanShare).mockRejectedValue(new Error("502"));

    await renderLoaded();

    expect(await screen.findByText("Nie udało się sprawdzić czystej energii.")).toBeInTheDocument();
  });
});

describe("Reservations - rezerwowanie", () => {
  it("po udanej rezerwacji odswieza liste", async () => {
    const user = userEvent.setup();

    await renderLoaded();

    vi.mocked(api.createReservation).mockResolvedValue({ ok: true, reservation: RESERVATION });
    vi.mocked(api.getReservations).mockResolvedValue([RESERVATION]);

    await user.click(screen.getByRole("button", { name: "Zarezerwuj" }));

    expect(await screen.findByText("Wszystkie rezerwacje (1)")).toBeInTheDocument();
    expect(api.createReservation).toHaveBeenCalledWith("ch1", expect.any(String), 2);
  });

  it("przy 409 tlumaczy, ze termin jest juz zajety, i nie odswieza listy", async () => {
    const user = userEvent.setup();

    await renderLoaded();

    vi.mocked(api.createReservation).mockResolvedValue({ ok: false, status: 409 });

    await user.click(screen.getByRole("button", { name: "Zarezerwuj" }));

    expect(
      await screen.findByText("Ta ładowarka jest już zarezerwowana w tym terminie."),
    ).toBeInTheDocument();
    expect(screen.getByText("Wszystkie rezerwacje (0)")).toBeInTheDocument();
  });

  it("przy 400 tlumaczy, ze termin jest nieprawidlowy", async () => {
    const user = userEvent.setup();

    await renderLoaded();

    vi.mocked(api.createReservation).mockResolvedValue({ ok: false, status: 400 });

    await user.click(screen.getByRole("button", { name: "Zarezerwuj" }));

    expect(
      await screen.findByText("Nieprawidłowy termin. Rezerwacja nie może być w przeszłości."),
    ).toBeInTheDocument();
  });

  it("przy 404 tlumaczy, ze nie ma takiej ladowarki", async () => {
    const user = userEvent.setup();

    await renderLoaded();

    vi.mocked(api.createReservation).mockResolvedValue({ ok: false, status: 404 });

    await user.click(screen.getByRole("button", { name: "Zarezerwuj" }));

    expect(await screen.findByText("Nie znaleziono takiej ładowarki.")).toBeInTheDocument();
  });

  it("przy braku polaczenia nie udaje, ze sie udalo", async () => {
    const user = userEvent.setup();

    await renderLoaded();

    vi.mocked(api.createReservation).mockRejectedValue(new Error("network"));

    await user.click(screen.getByRole("button", { name: "Zarezerwuj" }));

    expect(await screen.findByText("Nie udało się połączyć z backendem.")).toBeInTheDocument();
  });
});

describe("Reservations - anulowanie", () => {
  it("po potwierdzeniu anuluje rezerwacje i odswieza liste", async () => {
    const user = userEvent.setup();

    vi.mocked(api.getReservations).mockResolvedValue([RESERVATION]);

    render(<Reservations />);
    await screen.findByText("Wszystkie rezerwacje (1)");

    vi.stubGlobal("confirm", vi.fn(() => true));
    vi.mocked(api.cancelReservation).mockResolvedValue(true);
    vi.mocked(api.getReservations).mockResolvedValue([]);

    await user.click(screen.getByRole("button", { name: "Anuluj" }));

    expect(api.cancelReservation).toHaveBeenCalledWith("res1");
    expect(await screen.findByText("Wszystkie rezerwacje (0)")).toBeInTheDocument();

    vi.unstubAllGlobals();
  });

  it("bez potwierdzenia nic nie robi", async () => {
    const user = userEvent.setup();

    vi.mocked(api.getReservations).mockResolvedValue([RESERVATION]);

    render(<Reservations />);
    await screen.findByText("Wszystkie rezerwacje (1)");

    vi.stubGlobal("confirm", vi.fn(() => false));

    await user.click(screen.getByRole("button", { name: "Anuluj" }));

    expect(api.cancelReservation).not.toHaveBeenCalled();
    expect(screen.getByText("Wszystkie rezerwacje (1)")).toBeInTheDocument();

    vi.unstubAllGlobals();
  });
});
