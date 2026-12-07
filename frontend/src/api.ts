// Adres naszego backendu. Lokalnie jest to port 3001.
// Przy deployu ustawisz zmienną VITE_API_URL i nic w kodzie nie trzeba zmieniać.
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001'

// Jeden dzień miksu energii - dokładnie to, co zwraca GET /api/energy-mix.
export type DayMix = {
  date: string
  intervals: number
  fuels: { [fuel: string]: number }
  clean: number
}

// Pobiera średni miks energii dla trzech dni: dziś, jutro i pojutrze.
export async function getEnergyMix(): Promise<DayMix[]> {
  const response = await fetch(`${API_URL}/api/energy-mix`)

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`)
  }

  return response.json()
}

// Jedno najlepsze okno ładowania - to, co zwraca GET /api/best-window?hours=N.
export type ChargingWindow = {
  start: string
  end: string
  startLabel: string
  endLabel: string
  clean: number
}

// Pobiera najczystsze okna dla podanej liczby godzin.
// Backend zwraca tablicę, bo przy remisie najlepszych okien może być kilka.
// Razem z oknami dostajemy zakres, który backend naprawdę przeanalizował.
export type WindowsResult = {
  hours: number
  intervals: number
  from: string
  to: string
  missing: number
  windows: ChargingWindow[]
}

export async function getBestWindows(hours: number): Promise<WindowsResult> {
  const response = await fetch(`${API_URL}/api/best-window?hours=${hours}`)

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`)
  }

  return response.json()
}

// Udział czystej energii w wybranym terminie - to zwraca GET /api/clean-share.
// clean = null, gdy API nie ma jeszcze prognozy na ten dzień.
export type CleanShare = {
  from: string
  hours: number
  intervals: number
  expected: number
  clean: number | null
}

// Ile procent czystej energii jest w podanym terminie.
// fromIso to czas UTC, np. "2026-12-08T10:00:00.000Z".
export async function getCleanShare(fromIso: string, hours: number): Promise<CleanShare> {
  const response = await fetch(
    `${API_URL}/api/clean-share?from=${encodeURIComponent(fromIso)}&hours=${hours}`,
  )

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`)
  }

  return response.json()
}

// Ładowarka z bazy - to zwraca GET /api/chargers.
export type Charger = {
  id: string
  name: string
  location: string
}

// Jedna rezerwacja - to zwraca GET /api/reservations.
export type Reservation = {
  id: string
  chargerId: string
  startTime: string
  endTime: string
}

// Lista ładowarek do wyboru w formularzu.
export async function getChargers(): Promise<Charger[]> {
  const response = await fetch(`${API_URL}/api/chargers`)

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`)
  }

  return response.json()
}

// Wszystkie rezerwacje, posortowane od najwcześniejszej.
export async function getReservations(): Promise<Reservation[]> {
  const response = await fetch(`${API_URL}/api/reservations`)

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`)
  }

  return response.json()
}

// Ten sam wzorzec co w backendzie: albo się udało, albo znamy kod błędu.
// Dzięki temu ekran wie, czy pokazać "zajęte" (409), czy "złe dane" (400).
export type CreateResult =
  | { ok: true; reservation: Reservation }
  | { ok: false; status: number }

// Rezerwuje ładowarkę na podaną datę i liczbę godzin.
export async function createReservation(
  chargerId: string,
  startTime: string,
  durationHours: number,
): Promise<CreateResult> {
  const response = await fetch(`${API_URL}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chargerId, startTime, durationHours }),
  })

  if (!response.ok) {
    return { ok: false, status: response.status }
  }

  return { ok: true, reservation: await response.json() }
}

// Anuluje rezerwację. Zwraca false, gdy takiej rezerwacji już nie ma.
export async function cancelReservation(id: string): Promise<boolean> {
  const response = await fetch(`${API_URL}/api/reservations/${id}`, {
    method: 'DELETE',
  })

  return response.ok
}
