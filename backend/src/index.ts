// Serwer HTTP - jedyne miejsce, do ktorego wola frontend.
// Start lokalnie: npm run dev   (albo: npm run build && npm start)

import "dotenv/config";
import express from "express";
import cors from "cors";

import { getEnergyMix } from "./energyMix.js";
import { getBestWindow, getCleanShare } from "./bestChargingWindow.js";
import {
  cancelReservation,
  createReservation,
  getChargers,
  getReservations,
} from "./chargerReservations.js";

const app = express();

// Frontend stoi na innym porcie (5173), wiec przegladarka potrzebuje CORS.
app.use(cors());

// express.json() zamienia cialo POST-a (JSON) na obiekt w req.body.
app.use(express.json());

const PORT = Number(process.env.PORT ?? 3001);

// --- Task 1: sredni miks energii na 3 dni ---
app.get("/api/energy-mix", async (req, res) => {
  try {
    res.json(await getEnergyMix());
  } catch (problem) {
    console.error(problem);
    res.status(502).json({ error: "Nie udalo sie pobrac danych z Carbon Intensity API." });
  }
});

// --- Task 2: najczystsze okno ladowania ---
app.get("/api/best-window", async (req, res) => {
  const hours = Number(req.query.hours);

  if (!Number.isInteger(hours) || hours < 1 || hours > 6) {
    res.status(400).json({ error: "hours musi byc cala liczba od 1 do 6." });
    return;
  }

  try {
    res.json(await getBestWindow(hours));
  } catch (problem) {
    console.error(problem);
    res.status(502).json({ error: "Nie udalo sie pobrac danych z Carbon Intensity API." });
  }
});

// --- Task 2 (podglad w formularzu): czysta energia w wybranym terminie ---
app.get("/api/clean-share", async (req, res) => {
  const from = String(req.query.from ?? "");
  const hours = Number(req.query.hours);

  if (from === "" || Number.isNaN(new Date(from).getTime())) {
    res.status(400).json({ error: "from musi byc data, np. 2026-12-09T10:00:00Z." });
    return;
  }

  if (!Number.isInteger(hours) || hours < 1 || hours > 6) {
    res.status(400).json({ error: "hours musi byc cala liczba od 1 do 6." });
    return;
  }

  try {
    res.json(await getCleanShare(from, hours));
  } catch (problem) {
    console.error(problem);
    res.status(502).json({ error: "Nie udalo sie pobrac danych z Carbon Intensity API." });
  }
});

// --- Task 3: ladowarki i rezerwacje ---
app.get("/api/chargers", async (req, res) => {
  try {
    res.json(await getChargers());
  } catch (problem) {
    console.error(problem);
    res.status(500).json({ error: "Nie udalo sie pobrac ladowarek." });
  }
});

app.get("/api/reservations", async (req, res) => {
  try {
    res.json(await getReservations());
  } catch (problem) {
    console.error(problem);
    res.status(500).json({ error: "Nie udalo sie pobrac rezerwacji." });
  }
});

app.post("/api/reservations", async (req, res) => {
  const body = req.body as { chargerId?: string; startTime?: string; durationHours?: number };

  const result = await createReservation(
    String(body.chargerId ?? ""),
    String(body.startTime ?? ""),
    Number(body.durationHours)
  );

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  res.status(201).json(result.reservation);
});

app.delete("/api/reservations/:id", async (req, res) => {
  try {
    const deleted = await cancelReservation(req.params.id);

    if (!deleted) {
      res.status(404).json({ error: "Nie ma takiej rezerwacji." });
      return;
    }

    res.status(204).end();
  } catch (problem) {
    // 22P02 = id nie jest uuid, wiec takiej rezerwacji na pewno nie ma.
    const code = (problem as { code?: string }).code;

    if (code === "22P02") {
      res.status(404).json({ error: "Nie ma takiej rezerwacji." });
      return;
    }

    console.error(problem);
    res.status(500).json({ error: "Nie udalo sie anulowac rezerwacji." });
  }
});

// Male sprawdzenie, czy serwer zyje.
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.listen(PORT, () => {
  console.log(`Backend dziala na http://localhost:${PORT}`);
});
