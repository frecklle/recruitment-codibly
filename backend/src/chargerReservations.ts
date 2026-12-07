// Task 3: rezerwacje ladowarek.
// Rezerwacja: konkretna ladowarka + termin + 1-6 pelnych godzin.
// Terminy tej samej ladowarki nie moga sie nakladac.

import "dotenv/config";
import pg from "pg";

// DATABASE_URL jest w backend/.env (patrz .env.example).
const connectionString = process.env.DATABASE_URL;
if (connectionString === undefined) {
  throw new Error("DATABASE_URL is missing. Copy backend/.env.example to backend/.env and fill it in.");
}

// Jedna pula polaczen dla calego pliku.
const pool = new pg.Pool({ connectionString });

// ---------------------------------------------------------------------------
// Zasady rezerwacji. Nie dotykaja bazy ani HTTP, wiec latwo je przetestowac.
// ---------------------------------------------------------------------------

// Ile godzin mozna zarezerwowac: 1-6 pelnych godzin (bez polowek).
// Zwraca null, gdy godziny sa dobre, albo komunikat bledu.
export function checkHours(hours: number): string | null {
  if (!Number.isInteger(hours) || hours < 1 || hours > 6) {
    return "hours musi byc cala liczba od 1 do 6.";
  }

  return null;
}

// Start musi byc poprawna data i nie moze byc w przeszlosci.
// Zwraca null, gdy start jest dobry, albo komunikat bledu.
export function checkStart(startTime: string, now: number): string | null {
  const start = new Date(startTime);

  if (Number.isNaN(start.getTime())) {
    return "startTime musi byc data, np. 2026-12-09T10:00:00Z.";
  }

  if (start.getTime() < now) {
    return "Rezerwacja nie moze zaczynac sie w przeszlosci.";
  }

  return null;
}

// Kiedy rezerwacja sie zaczyna i konczy.
export type TimeRange = {
  start: Date;
  end: Date;
};

// Koniec = start + godziny. Rezerwacja trwa 1-6 pelnych godzin.
export function rangeOf(startTime: string, hours: number): TimeRange {
  const start = new Date(startTime);
  const end = new Date(start.getTime() + hours * 60 * 60 * 1000);

  return { start: start, end: end };
}

// Czy dwie rezerwacje sie nakladaja?
// Styk to NIE nakladka: jesli jedna konczy sie dokladnie wtedy, gdy druga sie
// zaczyna (10:00-11:00 i 11:00-12:00), obie moga istniec.
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}


// Ladowarka tak, jak ja widzi frontend.
export type Charger = {
  id: string;
  name: string;
  location: string;
};

// Rezerwacja tak, jak ja widzi frontend (nazwy pol camelCase).
export type Reservation = {
  id: string;
  chargerId: string;
  startTime: Date;
  endTime: Date;
};

// Albo sie udalo, albo znamy powod (status to kod HTTP, np. 409).
export type CreateResult =
  | { ok: true; reservation: Reservation }
  | { ok: false; status: number; error: string };

// Wszystkie ladowarki do listy w formularzu.
export async function getChargers(): Promise<Charger[]> {
  const result = await pool.query<Charger>("select id, name, location from chargers order by name");

  return result.rows;
}

// Wszystkie rezerwacje (zadanie nie ma kont uzytkownikow).
export async function getReservations(): Promise<Reservation[]> {
  const result = await pool.query<Reservation>(
    `select id, charger_id as "chargerId", start_time as "startTime", end_time as "endTime"
     from reservations order by start_time`
  );

  return result.rows;
}

// Nowa rezerwacja.
export async function createReservation(
  chargerId: string,
  startTime: string,
  hours: number
): Promise<CreateResult> {
  // 1. Godziny: cala liczba od 1 do 6 (bez polowek).
  const hoursError = checkHours(hours);
  if (hoursError !== null) {
    return { ok: false, status: 400, error: hoursError };
  }

  // 2. Start nie moze byc w przeszlosci.
  const startError = checkStart(startTime, Date.now());
  if (startError !== null) {
    return { ok: false, status: 400, error: startError };
  }

  // 3. Koniec = start + godziny.
  const range = rangeOf(startTime, hours);
  const start = range.start;
  const end = range.end;

  try {
    // 4. Czy ta sama ladowarka ma juz rezerwacje w tym czasie?
    // Nakladaja sie, gdy istniejaca zaczyna sie przed naszym koncem i konczy po naszym starcie.
    const clash = await pool.query(
      `select id from reservations
       where charger_id = $1 and start_time < $3 and end_time > $2`,
      [chargerId, start.toISOString(), end.toISOString()]
    );

    if (clash.rows.length > 0) {
      return { ok: false, status: 409, error: "Ta ladowarka jest juz zarezerwowana w tym terminie." };
    }

    // 5. Zapis do bazy.
    const result = await pool.query<Reservation>(
      `insert into reservations (charger_id, start_time, end_time)
       values ($1, $2, $3)
       returning id, charger_id as "chargerId", start_time as "startTime", end_time as "endTime"`,
      [chargerId, start.toISOString(), end.toISOString()]
    );

    const reservation = result.rows[0];
    if (!reservation) {
      return { ok: false, status: 500, error: "Baza nie zwrocila zapisanej rezerwacji." };
    }

    return { ok: true, reservation: reservation };
  } catch (problem) {
    // 23503 = klucz obcy (nie ma takiej ladowarki), 22P02 = to nie jest uuid.
    const code = (problem as { code?: string }).code;

    if (code === "23503" || code === "22P02") {
      return { ok: false, status: 404, error: "Nie ma ladowarki o takim id." };
    }

    return { ok: false, status: 500, error: "Nie udalo sie zapisac rezerwacji." };
  }
}

// Anulowanie rezerwacji. Zwraca true, gdy cos usunieto.
export async function cancelReservation(id: string): Promise<boolean> {
  const result = await pool.query("delete from reservations where id = $1", [id]);

  return (result.rowCount ?? 0) > 0;
}
