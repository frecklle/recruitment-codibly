import { useState } from 'react'
import BestWindow from './BestWindow'
import EnergyMix from './EnergyMix'
import Reservations from './Reservations'

// Nazwy trzech zakładek w jednej tablicy.
// Dzięki temu pasek u góry robi się sam w pętli, a nie z trzech ręcznie pisanych przycisków.
const TABS = ['Miks energii', 'Najlepsze okno', 'Rezerwacje']

function App() {
  // Która zakładka jest teraz otwarta. Na start pierwsza z listy.
  const [activeTab, setActiveTab] = useState(TABS[0])

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-6">
          <h1 className="text-2xl font-bold">Smart Charging</h1>
          <p className="mt-1 text-sm text-slate-500">
            Czysta energia i rezerwacje ładowarek
          </p>
        </div>

        {/* Pasek zakładek. activeTab mówi, która jest podświetlona. */}
        <nav className="mx-auto flex max-w-5xl gap-1 px-6">
          {TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={
                tab === activeTab
                  ? 'rounded-t-lg border-b-2 border-emerald-600 px-4 py-3 text-sm font-semibold text-emerald-700'
                  : 'rounded-t-lg border-b-2 border-transparent px-4 py-3 text-sm text-slate-500 hover:text-slate-800'
              }
            >
              {tab}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {activeTab === 'Miks energii' && <EnergyMix />}

        {activeTab === 'Najlepsze okno' && <BestWindow />}

        {activeTab === 'Rezerwacje' && <Reservations />}
      </main>
    </div>
  )
}

export default App
