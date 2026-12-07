# Smart Charging — frontend

React + TypeScript + Vite. Three tabs: **Miks energii**, **Najlepsze okno**, **Rezerwacje**.

It talks only to our backend. The address comes from `VITE_API_URL` and falls back to `http://localhost:3001`.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 22 tests in tests/
npm run build
npm run lint
```

Everything else — how to run the backend, the endpoints and the tests — is described in the [root README](../README.md).
