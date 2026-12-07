import { useState } from 'react'
import { getBestWindows, type ChargingWindow, type WindowsResult } from './api'

// Jedna karta z jednym najlepszym oknem.
function WindowCard({ window }: { window: ChargingWindow }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="rounded-lg bg-emerald-50 p-4">
        <p className="text-xs text-emerald-800">Czysta energia w oknie</p>
        <p className="text-3xl font-bold text-emerald-700">{window.clean}%</p>
      </div>

      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-slate-500">Start</dt>
          <dd className="text-right font-medium text-slate-800">
            {window.startLabel}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-slate-500">Koniec</dt>
          <dd className="text-right font-medium text-slate-800">
            {window.endLabel}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function BestWindow() {
  const [hours, setHours] = useState('2')
  const [windows, setWindows] = useState<ChargingWindow[]>([])
  // Ile danych backend naprawdę przejrzał - pokazujemy tylko, gdy czegoś brakuje.
  const [coverage, setCoverage] = useState<WindowsResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [searched, setSearched] = useState(false)

  // Ta funkcja uruchamia się po kliknięciu "Szukaj".
  // Najpierw sprawdzamy godziny, a dopiero potem pytamy backend.
  async function search() {
    const value = Number(hours)

    // Backend też to sprawdza, ale lepiej powiedzieć o błędzie od razu.
    if (!Number.isInteger(value) || value < 1 || value > 6) {
      setError('Podaj całą liczbę godzin od 1 do 6.')
      setWindows([])
      setCoverage(null)
      setSearched(true)
      return
    }

    setLoading(true)
    setError('')
    setSearched(true)

    try {
      const data = await getBestWindows(value)
      setWindows(data.windows)
      setCoverage(data)
    } catch (problem) {
      console.error(problem)
      setError('Nie udało się pobrać danych. Czy backend działa na porcie 3001?')
      setWindows([])
      setCoverage(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <h2 className="text-lg font-semibold text-slate-800">
        Najlepsze okno ładowania
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Podaj, ile godzin chcesz ładować (1-6). Szukamy najczystszego terminu na
        jutro i pojutrze. Okno może zacząć się jednego dnia, a skończyć
        następnego.
      </p>

      {/* Formularz: pole na godziny + przycisk. enter też uruchamia szukanie. */}
      <form
        className="mt-6 flex flex-wrap items-end gap-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          search()
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-slate-600">
          Godziny ładowania
          <input
            type="number"
            min={1}
            max={6}
            step={1}
            value={hours}
            onChange={(event) => setHours(event.target.value)}
            className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800"
          />
        </label>

        <button
          type="submit"
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Szukaj
        </button>
      </form>

      {loading && (
        <p className="mt-6 text-sm text-slate-500">Szukam najlepszego okna...</p>
      )}

      {!loading && error !== '' && (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {error}
        </div>
      )}

      {!loading && error === '' && searched && windows.length === 0 && (
        <p className="mt-6 text-sm text-slate-500">
          Brak danych dla takiego okna. Spróbuj krótszego ładowania.
        </p>
      )}

      {!loading && error === '' && windows.length > 0 && (
        <div className="mt-6">
          <p className="text-sm text-slate-500">
            {windows.length === 1
              ? 'Najlepsze okno:'
              : `Remis - ${windows.length} równie dobre okna:`}
          </p>

          <div className="mt-3 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {windows.map((window) => (
              <WindowCard key={window.start} window={window} />
            ))}
          </div>
        </div>
      )}

      {/* Uczciwa informacja: API nie zawsze ma cały drugi dzień. */}
      {!loading && error === '' && coverage !== null && coverage.missing > 0 && (
        <p className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Analizowany zakres: {coverage.from} – {coverage.to} ({coverage.intervals}{' '}
          z {coverage.intervals + coverage.missing} interwałów). API nie udostępnia
          jeszcze {coverage.missing} z nich, więc okna wymagające brakujących
          danych nie są brane pod uwagę.
        </p>
      )}
    </div>
  )
}

export default BestWindow
