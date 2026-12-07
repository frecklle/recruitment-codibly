// Dodatkowe matchery do DOM-u, np. expect(element).toBeInTheDocument().
import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest nie wstrzykuje globalnego afterEach, wiec porzadki robimy recznie.
afterEach(cleanup);
