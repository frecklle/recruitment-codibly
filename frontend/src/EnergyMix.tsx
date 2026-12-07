import { useEffect, useState } from 'react'
import { getEnergyMix, type DayMix } from './api'

// Te same pięć źródeł co w backendzie - tylko one liczą się jako czysta energia.
const CLEAN_FUELS = ['biomass', 'nuclear', 'hydro', 'wind', 'solar']

// Backend zawsze zwraca trzy dni w tej kolejności: dziś, jutro, pojutrze.
const DAY_NAMES = ['Dziś', 'Jutro', 'Pojutrze']

// Jeden interwał to pół godziny, więc 48 interwałów to 24 godziny.
// Gdy API ma mniej danych (np. na pojutrze), godzin jest mniej niż 24.
function hoursCovered(intervals: number): number {
  return intervals / 2
}

// Jeden pasek: nazwa źródła, pasek i procent.
// Szerokość paska to po prostu ten procent, więc 58% zajmuje 58% miejsca.
function FuelBar({ fuel, perc }: { fuel: string; perc: number }) {
  const isClean = CLEAN_FUELS.includes(fuel)

  return (
    <div className="flex items-center gap-3">
      <span className="w-20 shrink-0 text-sm text-slate-600">{fuel}</span>
      <div className="h-3 flex-1 rounded bg-slate-100">
        <div
          className={
            isClean ? 'h-3 rounded bg-emerald-500' : 'h-3 rounded bg-slate-400'
          }
          style={{ width: `${perc}%` }}
        />
      </div>
      <span className="w-12 shrink-0 text-right text-sm tabular-nums text-slate-700">
        {perc}%
      </span>
    </div>
  )
}

// Kafelek jednego dnia: duża liczba czystej energii na górze, pod nią wszystkie źródła.
function DayCard({ mix, index }: { mix: DayMix; index: number }) {
  // Największe źródła na górze, żeby kafelek czytało się od razu.
  const fuels = Object.keys(mix.fuels).sort(
    (a, b) => (mix.fuels[b] ?? 0) - (mix.fuels[a] ?? 0),
  )

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
        {DAY_NAMES[index] ?? mix.date}
      </p>
      <p className="text-sm text-slate-500">
        {mix.date} · {hoursCovered(mix.intervals)} h
      </p>

      <div className="mt-4 rounded-lg bg-emerald-50 p-4">
        <p className="text-xs text-emerald-800">Czysta energia</p>
        <p className="text-3xl font-bold text-emerald-700">{mix.clean}%</p>
      </div>

      <div className="mt-4 space-y-2">
        {fuels.map((fuel) => (
          <FuelBar key={fuel} fuel={fuel} perc={mix.fuels[fuel] ?? 0} />
        ))}
      </div>
    </section>
  )
}

function EnergyMix() {
  const [days, setDays] = useState<DayMix[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // useEffect uruchamia się raz, po pokazaniu strony.
  // Pobieramy dane i zapisujemy je w stanie, a React sam przerysuje ekran.
  useEffect(() => {
    async function load() {
      try {
        const data = await getEnergyMix()
        setDays(data)
      } catch (problem) {
        console.error(problem)
        setError('Nie udało się pobrać danych. Czy backend działa na porcie 3001?')
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [])

  if (loading) {
    return <p className="text-sm text-slate-500">Ładowanie danych z API...</p>
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error}
      </div>
    )
  }

  return (
    <div>
      <h2 className="text-lg font-semibold text-slate-800">
        Średni miks energii
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Udział każdego źródła oraz łączny udział czystej energii. Dane z
        półgodzinnych interwałów, uśrednione dla całego dnia.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {days.map((mix, index) => (
          <DayCard key={mix.date} mix={mix} index={index} />
        ))}
      </div>
    </div>
  )
}

export default EnergyMix
