import { useEffect, useState } from 'react'
import {
  cancelReservation,
  createReservation,
  getChargers,
  getCleanShare,
  getReservations,
  type Charger,
  type CleanShare,
  type Reservation,
} from './api'

// Ile godzin można zarezerwować - takie samo ograniczenie jak w zadaniu.
const HOURS = [1, 2, 3, 4, 5, 6]

// Data z API jest w UTC. toLocaleString pokazuje ją w czasie lokalnym.
function formatTime(iso: string): string {
  return new Date(iso).toLocaleString('pl-PL', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Pole <input type="datetime-local"> chce datę w czasie LOKALNYM,
// w formacie "2026-12-07T10:00" - bez litery Z na końcu.
// Domyślnie proponujemy jutro o 10:00.
function tomorrowAt10(): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(10, 0, 0, 0)

  const pad = (number: number) => String(number).padStart(2, '0')

  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  )
}

// Tłumaczymy kod błędu z backendu na zdanie po polsku.
function errorText(status: number): string {
  if (status === 409) return 'Ta ładowarka jest już zarezerwowana w tym terminie.'
  if (status === 400) return 'Nieprawidłowy termin. Rezerwacja nie może być w przeszłości.'
  if (status === 404) return 'Nie znaleziono takiej ładowarki.'
  return 'Nie udało się zapisać rezerwacji.'
}

function Reservations() {
  const [chargers, setChargers] = useState<Charger[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Pola formularza.
  const [chargerId, setChargerId] = useState('')
  const [startTime, setStartTime] = useState(tomorrowAt10())
  const [hours, setHours] = useState(2)

  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  // Podgląd czystej energii dla wybranego terminu.
  // null = jeszcze nie wiemy, albo API nie ma prognozy na ten dzień.
  const [cleanShare, setCleanShare] = useState<CleanShare | null>(null)
  const [cleanLoading, setCleanLoading] = useState(false)
  const [cleanError, setCleanError] = useState('')

  // Pobiera ładowarki i rezerwacje. Wołamy ją na starcie, po dodaniu i po anulowaniu.
  async function load() {
    try {
      const chargerList = await getChargers()
      const reservationList = await getReservations()

      setChargers(chargerList)
      setReservations(reservationList)

      // Pierwsza ładowarka jako domyślny wybór - tylko gdy nic jeszcze nie wybrano.
      if (chargerId === '' && chargerList[0] !== undefined) {
        setChargerId(chargerList[0].id)
      }
    } catch (problem) {
      console.error(problem)
      setLoadError('Nie udało się pobrać danych. Czy backend działa na porcie 3001?')
    } finally {
      setLoading(false)
    }
  }

  // Pusta tablica zależności = pobierz raz, po pierwszym pokazaniu strony.
  useEffect(() => {
    load()
  }, [])

  // Ten efekt odświeża podgląd czystej energii za każdym razem,
  // gdy zmieni się data albo liczba godzin - bez klikania żadnego przycisku.
  useEffect(() => {
    // Puste pole daty (np. gdy użytkownik je wyczyści) - nie ma czego liczyć.
    if (startTime === '') {
      setCleanShare(null)
      setCleanError('')
      return
    }

    const startIso = new Date(startTime).toISOString()

    if (Number.isNaN(new Date(startTime).getTime())) {
      setCleanShare(null)
      setCleanError('Podaj poprawną datę, żeby zobaczyć udział czystej energii.')
      return
    }

    // Zamiana lokalnej daty z formularza na UTC - tak samo jak w book().
    let cancelled = false

    setCleanLoading(true)
    setCleanError('')

    getCleanShare(startIso, hours)
      .then((result) => {
        // Użytkownik mógł już zmienić datę, więc stara odpowiedź jest nieaktualna.
        if (!cancelled) setCleanShare(result)
      })
      .catch((problem) => {
        console.error(problem)
        if (!cancelled) {
          setCleanShare(null)
          setCleanError('Nie udało się sprawdzić czystej energii.')
        }
      })
      .finally(() => {
        if (!cancelled) setCleanLoading(false)
      })

    // Funkcja czyszcząca - React woła ją, gdy efekt startuje ponownie
    // albo gdy wychodzimy z zakładki. Dzięki temu nie zapisujemy starego wyniku.
    return () => {
      cancelled = true
    }
  }, [startTime, hours])

  async function book() {
    if (chargerId === '') {
      setFormError('Wybierz ładowarkę.')
      return
    }

    // Pole datetime-local daje czas lokalny. new Date() czyta go jako lokalny,
    // a toISOString() zamienia na UTC - i taki format rozumie backend.
    const startIso = new Date(startTime).toISOString()

    if (Number.isNaN(new Date(startTime).getTime())) {
      setFormError('Podaj poprawną datę i godzinę.')
      return
    }

    setSaving(true)
    setFormError('')

    try {
      const result = await createReservation(chargerId, startIso, hours)

      if (result.ok) {
        setReservations(await getReservations())
      } else {
        setFormError(errorText(result.status))
      }
    } catch (problem) {
      console.error(problem)
      setFormError('Nie udało się połączyć z backendem.')
    } finally {
      setSaving(false)
    }
  }

  async function cancel(reservation: Reservation, name: string) {
    const sure = window.confirm(
      `Anulować rezerwację ${name} od ${formatTime(reservation.startTime)}?`,
    )
    if (!sure) return

    try {
      await cancelReservation(reservation.id)
      setReservations(await getReservations())
    } catch (problem) {
      console.error(problem)
      setLoadError('Nie udało się anulować rezerwacji.')
    }
  }

  // Nazwa ładowarki po jej id - potrzebna na liście rezerwacji.
  function chargerName(id: string): string {
    for (const charger of chargers) {
      if (charger.id === id) return charger.name
    }
    return 'Nieznana ładowarka'
  }

  if (loading) {
    return <p className="text-sm text-slate-500">Ładowanie danych z API...</p>
  }

  if (loadError !== '') {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {loadError}
      </div>
    )
  }

  return (
    <div>
      <h2 className="text-lg font-semibold text-slate-800">Rezerwacje ładowarek</h2>
      <p className="mt-1 text-sm text-slate-500">
        Wybierz ładowarkę, datę rozpoczęcia i liczbę godzin (1-6). Termin nie
        musi pokrywać się z najczystszym oknem ładowania.
      </p>

      {/* Formularz rezerwacji. */}
      <form
        noValidate
        className="mt-6 rounded-xl border border-slate-200 bg-white p-5"
        onSubmit={(event) => {
          event.preventDefault()
          book()
        }}
      >
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-sm text-slate-600">
            Ładowarka
            <select
              value={chargerId}
              onChange={(event) => setChargerId(event.target.value)}
              className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800"
            >
              {chargers.map((charger) => (
                <option key={charger.id} value={charger.id}>
                  {charger.name} — {charger.location}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-slate-600">
            Początek
            <input
              type="datetime-local"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-slate-600">
            Godziny
            <select
              value={hours}
              onChange={(event) => setHours(Number(event.target.value))}
              className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800"
            >
              {HOURS.map((value) => (
                <option key={value} value={value}>
                  {value} h
                </option>
              ))}
            </select>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? 'Zapisywanie...' : 'Zarezerwuj'}
          </button>
        </div>

        {/* Podgląd czystej energii. Liczy się sam, po każdej zmianie daty lub godzin. */}
        <div className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {cleanLoading && <span className="text-emerald-700">Sprawdzam czystą energię...</span>}

          {!cleanLoading && cleanError !== '' && <span>{cleanError}</span>}

          {!cleanLoading && cleanError === '' && cleanShare !== null && (
            <>
              {cleanShare.clean !== null ? (
                <>
                  <span className="font-semibold">
                    {cleanShare.clean}% czystej energii
                  </span>{' '}
                  w tym terminie ({cleanShare.intervals} z {cleanShare.expected}{' '}
                  interwałów półgodzinnych).
                </>
              ) : (
                <>
                  Brak danych o czystej energii dla tego terminu — API podaje
                  prognozę tylko na około 48 godzin do przodu.
                </>
              )}
            </>
          )}
        </div>

        {formError !== '' && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {formError}
          </p>
        )}
      </form>

      {/* Lista rezerwacji. */}
      <h3 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">
        Wszystkie rezerwacje ({reservations.length})
      </h3>

      {reservations.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
          Brak rezerwacji. Zarezerwuj pierwszą powyżej.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {reservations.map((reservation) => {
            // Rezerwacja jest miniona, gdy jej koniec już był.
            const past = new Date(reservation.endTime).getTime() < Date.now()

            return (
              <li
                key={reservation.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"
              >
                <div>
                  <p className="font-medium text-slate-800">
                    {chargerName(reservation.chargerId)}
                    {past && (
                      <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                        miniona
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-slate-500">
                    {formatTime(reservation.startTime)} — {formatTime(reservation.endTime)}
                  </p>
                </div>

                <button
                  onClick={() => cancel(reservation, chargerName(reservation.chargerId))}
                  className="rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
                >
                  Anuluj
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {/* Podgląd ładowarek w bazie - przydaje się na rozmowie. */}
      <h3 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">
        Ładowarki w bazie ({chargers.length})
      </h3>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {chargers.map((charger) => (
          <li
            key={charger.id}
            className="rounded-xl border border-slate-200 bg-white p-3 text-sm"
          >
            <p className="font-medium text-slate-800">{charger.name}</p>
            <p className="text-slate-500">{charger.location}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default Reservations
