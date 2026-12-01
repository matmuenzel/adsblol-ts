# adsblol-ts 0.2.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 0.2.0 bringt den Client auf den Stand der Spec vom 16.11.2026 (Issue #1: Trace-Endpunkte, veröffentlichte Quoten, `dbFlags`-Bit 2) und ergänzt die re-api als eigenen Bereich `adsb.reApi`.

**Architecture:** Alles bleibt in der bestehenden Schicht: neue Methoden an `AdsbLol`, reine Hilfsmodule in `src/client/` (Trace-Parser, re-api-Query-Builder), dieselbe Transport-Schicht. Die re-api bekommt eine zweite Transport-Instanz mit eigener Basis-URL und denselben Optionen (Key, Retries, Hooks). Trace-Arrays werden in Objekte mit Einheiten im Feldnamen übersetzt.

**Tech Stack:** wie 0.1: TypeScript 5.9 strict, tsup, vitest, msw 3 (`onUnhandledFrame`), openapi-typescript, Changesets.

**Spec:** dieser Plan (Abschnitt „Entscheidungen“) + `CLAUDE.md` + `docs/API-FINDINGS.md` + Live-Spec `https://api.adsb.lol/api/openapi.json` (Stand 16.11.2026) + readsb-Doku `README-json.md` (Abschnitte „--net-api-port query formats“ und „trace jsons“).

## Entscheidungen (Design, vom Matze zu bestätigen)

1. **Trace:** `adsb.aircraft.trace(hex)` → `/1/trace/full/{hex}`, `adsb.aircraft.recentTrace(hex)` → `/1/trace/recent/{hex}`. Rückgabe `Trace | null` (`null` bei 404, wie `airports.get`). Punkte werden in Objekte übersetzt; die Roh-Typen (`RawTrace`, `RawTracePoint`) und `parseTrace()` werden ebenfalls exportiert, damit man Dateien aus `globe_history` damit lesen kann.
2. **re-api:** Bereich `adsb.reApi` mit `circle`, `closest`, `box`, `all`, `findHex`, `findCallsign`, `findRegistration`, `findType`, `findSquawk`. Optionales zweites Argument `ReApiFilter`. Immer mit `&jv2`, also Rückgabe `AircraftResponse` wie bei der normalen API. Kein `status()`, kein `filter_uuid`, kein Format ohne `jv2`.
3. **Kein neuer Fehlertyp.** Die drei 401-Texte der re-api (`api key required`, `invalid api key`, `api key expired`) bleiben `HttpError` mit `status === 401`; die README nennt die Texte.
4. **Doku:** README-Abschnitt „Rate limits“ wird auf die veröffentlichten Quoten umgestellt (nicht mehr „unveröffentlicht/dynamisch“).
5. **Version:** `minor` (0.1.0 → 0.2.0), eine Changeset-Datei pro Task.

## Global Constraints

- Keine Laufzeit-Abhängigkeiten. Node ≥ 22. ESM + CJS, Typen für beide.
- Nichts aus `src/generated` oder `validate.ts` öffentlich exportieren.
- Benannte Parameter mit Einheit im Namen (`radiusNm`, `altitudeFt`, `groundSpeedKt`, `trackDeg`, `verticalRateFpm`).
- Eingaben vor dem Request validieren; ungültige Eingabe → `ValidationError`, **null** Requests. Pfad- und Query-Werte kodieren.
- Retries nur bei Netzwerkfehlern, 408, 429, 500, 502, 503, 504; `Retry-After` hat Vorrang. 401/404 nie wiederholen.
- Offene Enums `Known | (string & {})`; unbekannte Werte nie ein Fehler.
- JSDoc an jedem Feld und jeder Methode, mit Einheit und `@example` an Methoden.
- API-Keys nie in URLs, Logs, Fehlermeldungen. Header ist `x-api-key` (jetzt in der Spec dokumentiert).
- Tests nur gegen msw und Fixtures. Echte Requests nur in Task 1 (Main-Session) und in `scripts/live-smoke.ts`.
- Fixtures klein, Quelle und ODbL in `tests/fixtures/README.md`, keine personenbezogenen Daten (LADD/PIA-Flugzeuge anonymisieren).
- Typen der neuen Endpunkte erst aus echten Antworten ableiten (Task 1), nicht nur aus der Spec.
- **Nicht committen.** Jeder Task endet mit „Commit-Nachricht übergeben“ (Matze committet selbst).

## Review Focus

1. Hex mit `~`-Präfix oder in Großbuchstaben bei `trace`/`recentTrace`: Großbuchstaben werden kleingeschrieben, `~` wird mit `ValidationError` abgelehnt (Spec-Pattern `^[0-9a-fA-F]{6}$`), null Requests. → Test in Task 4.
2. Trace-Punkte mit nur 8 Einträgen (Dateien vor 2022) und `null` an Index 3–13: Felder sind `undefined`, kein Absturz. → Test in Task 3.
3. re-api ohne Key von einer IP, die nicht feedet: 401 `api key required` → `HttpError` 401, genau ein Request, Key nie im Fehler. → Test in Task 6.
4. `findHex([])`, mehr als 1000 Werte oder ein Wert mit Komma: `ValidationError`, null Requests. → Test in Task 5.
5. `apiKey` gilt für beide Hosts, `redirect: "error"` auch bei der re-api; ein `reApiBaseUrl`-Override schickt den Key nur an diesen Host. → Test in Task 6.

## Modelle

| Task | Modell |
|---|---|
| 1 Probes | Main-Session (echte Requests, Key-Handling) |
| 2 Spec-Update, DbFlag, Quoten-Doku | haiku |
| 3 Trace-Typen und Parser | sonnet |
| 4 Trace-Endpunkte | sonnet |
| 5 re-api Query-Builder | sonnet |
| 6 re-api in `AdsbLol` | sonnet |
| Reviews | sonnet; Abschluss-Review opus |

---

### Task 1: Probes und Fixtures (Main-Session)

**Files:**
- Create: `tests/fixtures/trace-recent.json`, `tests/fixtures/trace-full.json`, `tests/fixtures/trace-404.txt`, `tests/fixtures/reapi-circle-jv2.json`, `tests/fixtures/reapi-find-hex-jv2.json`, `tests/fixtures/reapi-api-key-required.txt`
- Modify: `tests/fixtures/README.md`, `tests/fixtures/index.ts`, `docs/API-FINDINGS.md`

**Interfaces:**
- Produces: `fixtures.traceRecent`, `fixtures.traceFull` (Typ `RawTraceFixture = Record<string, unknown>`), `fixtures.reApiCircle`, `fixtures.reApiFindHex` (`V2ListFixture`), `traceNotFoundBody`, `reApiKeyRequiredBody` (Strings).

- [ ] **Step 1:** Probe-Skript im Scratchpad, höchstens 10 Requests, 2,5 s Abstand, Abbruch beim ersten unerwarteten 401/429. Kein Key nötig (Feeder-IP; vorher `/0/me` prüfen, das ist quotenfrei).
- [ ] **Step 2:** Trace klären, je ein Request: `/1/trace/recent/{hex}` und `/1/trace/full/{hex}` für ein Flugzeug aus einem frischen `/v2/point/51.47/-0.45/10`, dazu `/1/trace/recent/000000` für 404. Festhalten: `content-encoding`, `content-type`, ob `await res.json()` in Node 24 direkt funktioniert, 404-Body, Länge der Punkte-Arrays, Werte an Index 8 und 9.
- [ ] **Step 3:** re-api klären: `?circle=51.47,-0.45,10&jv2`, `?find_hex=a,b&jv2` mit zwei Hex-Codes aus dem circle-Ergebnis, `?find_hex=a%2Cb&jv2` (wird ein kodiertes Komma akzeptiert?), `?box=51,52,-1,0&filter_with_pos&below_alt_baro=10000&jv2`, `?circle=51.47,-0.45,10&jv2&filter_mil=` (wird ein Flag mit `=` akzeptiert?). Festhalten: Top-Level-Keys, `now` in ms, Felder `dst`/`dir`, Rate-Limit-Header.
- [ ] **Step 4:** Fixtures kürzen (2–3 Flugzeuge, Trace auf ≤ 20 Punkte, `total` anpassen), PII prüfen, README-Tabelle und `index.ts` ergänzen, Befunde als Abschnitte „Trace“ und „re-api“ in `docs/API-FINDINGS.md`.
- [ ] **Step 5:** `pnpm lint && pnpm typecheck && pnpm test` grün (bestehender Fixture-Test prüft neue Einträge mit).
- [ ] **Step 6:** Die Befunde, die Task 3–6 beeinflussen (gzip, Komma-Kodierung, Flag-Syntax), in diesen Plan unter „Probe-Ergebnisse“ eintragen. Commit-Nachricht übergeben.

### Task 2: Spec-Update, `DbFlag.Interesting`, Quoten-Doku

**Files:**
- Modify: `spec/openapi.json`, `src/generated/schema.d.ts` (nur via `pnpm spec:update`), `src/client/aircraft.ts`, `src/client/types.ts`, `src/index.ts`, `README.md`
- Create: `.changeset/spec-2026-11.md` (`minor`)
- Test: `tests/client/aircraft.test.ts`, `tests/client/types.test.ts`

**Interfaces:**
- Produces: `DbFlag.Interesting = 2`, `isInteresting(a: Pick<Aircraft, "dbFlags">): boolean`.

- [ ] **Step 1: Failing test** in `aircraft.test.ts`: `isInteresting({ dbFlags: 2 }) === true`, `isInteresting({ dbFlags: 3 }) === true`, `isInteresting({ dbFlags: 1 }) === false`, `isInteresting({}) === false`, `DbFlag.Interesting === 2`.
- [ ] **Step 2:** `pnpm spec:update`. `tests/client/types.test.ts` muss weiter grün sein (die Spec hat an `V2Response_AcItem` nur Beschreibungen geändert, `dst`/`dir` sind jetzt Spec-Felder); falls die Key-Abdeckung `dst`/`dir` bisher als Zusatz behandelt, entsprechend anpassen.
- [ ] **Step 3:** `DbFlag.Interesting` und `isInteresting` mit JSDoc; `dbFlags`-JSDoc in `types.ts` auf „`1` military, `2` interesting, `4` PIA, `8` LADD“. Export in `src/index.ts`.
- [ ] **Step 4:** README „Rate limits“ ersetzen durch die Werte aus der Spec-Beschreibung: ohne Key 500/Tag pro IP; anonym 500/Tag (30 Tage); adhoc 1.000/Tag; Feeder 7.200/Tag, 20 GB/Monat, re-api; Sponsor bis 360.000/Tag (Link `https://www.adsb.lol/sponsor`). Gezählt nur „metered“ (`/v2/`, `/api/0/airport`, `/1/trace/`), frei `/0/`, `/api/0/routeset`, `/api/0/my`. Tagesfenster ist ein fester 24-h-Bucket, nicht Mitternacht UTC. Über Quote: 429 mit `Retry-After`. Die Bitte um rücksichtsvolle Nutzung bleibt. Auth-Abschnitt: „keys are optional today“ bleibt, Header-Name als `x-api-key` „documented in the spec“.
- [ ] **Step 5:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` grün. Commit-Nachricht übergeben (schließt Issue #1: `Closes #1`).

### Task 3: Trace-Typen und Parser

**Files:**
- Create: `src/client/trace.ts`, `tests/client/trace.test.ts`
- Modify: `src/index.ts`

**Interfaces:**
- Consumes: `Aircraft` (Task 8 von 0.1), `fixtures.traceRecent`/`traceFull` (Task 1).
- Produces:
  ```ts
  type RawTracePoint = [number, number, number, number | "ground" | null, number | null, number | null,
    number, number | null, (Record<string, unknown> | null)?, (string | null)?, (number | null)?,
    (number | null)?, (number | null)?, (number | null)?];
  interface RawTrace { icao: string; timestamp: number; trace: RawTracePoint[]; r?: string; t?: string;
    dbFlags?: number; desc?: string; ownOp?: string; year?: string; version?: string | number }
  interface TracePoint {
    time: number;                 // Unix ms = (timestamp + offset) * 1000
    lat: number; lon: number;
    altitudeFt?: number | "ground"; groundSpeedKt?: number; trackDeg?: number;
    stale: boolean; newLeg: boolean; geometricVerticalRate: boolean; geometricAltitude: boolean;
    verticalRateFpm?: number; details?: Partial<Aircraft>; source?: AircraftSourceType;
    geomAltitudeFt?: number; geomVerticalRateFpm?: number; iasKt?: number; rollDeg?: number;
  }
  interface Trace { hex: string; registration?: string; type?: string; description?: string;
    ownerOperator?: string; year?: string; version?: string | number; dbFlags?: number;
    startTime: number; points: TracePoint[] }   // startTime in Unix ms
  function parseTrace(raw: RawTrace): Trace;
  ```

- [ ] **Step 1: Failing tests:** `parseTrace(fixtures.traceRecent)` liefert `points.length === raw.trace.length`; erster Punkt `time === Math.round((raw.timestamp + raw.trace[0][0]) * 1000)`; `lat`/`lon` gleich Index 1/2; Flags-Bits `1|2|4|8` einzeln geprüft an einem synthetischen Punkt mit `flags = 0b1011`; Punkt mit Länge 8 und `null` an 3, 4, 5, 7 → `altitudeFt`, `groundSpeedKt`, `trackDeg`, `verticalRateFpm` sind `undefined`, `details` fehlt; `"ground"` bleibt `"ground"`; Punkt mit Index 9 `"adsb_icao"` → `source === "adsb_icao"`; unbekannter String an Index 9 wirft nicht.
- [ ] **Step 2:** Tests schlagen fehl.
- [ ] **Step 3:** `parseTrace` in `src/client/trace.ts` implementieren, JSDoc mit Einheiten an jedem Feld (Quelle: `TracePoint`-Beschreibung der Spec). `time` mit `Math.round`, um Fließkomma-Rauschen zu vermeiden. Exporte in `src/index.ts`: `parseTrace` und die vier Typen.
- [ ] **Step 4:** `pnpm lint && pnpm typecheck && pnpm test` grün. Changeset `.changeset/trace-parser.md` (`minor`). Commit-Nachricht übergeben.

### Task 4: Trace-Endpunkte

**Files:**
- Modify: `src/client/AdsbLol.ts`, `src/client/validate.ts`, `README.md`
- Test: `tests/client/AdsbLol.test.ts`, `tests/client/validate.test.ts`

**Interfaces:**
- Consumes: `parseTrace`, `RawTrace`, `Trace` (Task 3); `normalizeHex`, `pathSegment` (0.1).
- Produces: `aircraft.trace(hex: string, o?: RequestOptions): Promise<Trace | null>`, `aircraft.recentTrace(hex: string, o?: RequestOptions): Promise<Trace | null>`; in `validate.ts` `normalizeIcaoHex(hex: string): string` (`^[0-9a-f]{6}$` nach Trim und Kleinschreibung, ohne `~`).

- [ ] **Step 1: Failing tests:** `trace("4CA87C")` trifft `/1/trace/full/4ca87c` und liefert `Trace` mit `hex === "4ca87c"`-Wert aus der Fixture; `recentTrace` trifft `/1/trace/recent/…`; 404 mit `traceNotFoundBody` → `null`, genau ein Request; `trace("~2c1a3b")` und `trace("xyz")` → `ValidationError`, null Requests; 500 wird wiederholt (bestehendes Retry-Verhalten, ein Test reicht).
- [ ] **Step 2:** Tests schlagen fehl.
- [ ] **Step 3:** Implementieren. 404-Erkennung: `HttpError` mit `status === 404` abfangen → `null`, alles andere weiterwerfen. Falls Task 1 ergeben hat, dass `fetch` den Body nicht selbst entpackt: siehe „Probe-Ergebnisse“ (dann zusätzlich `RequestSpec.decompress?: "gzip"` in `http.ts` mit `DecompressionStream`). JSDoc mit `@example`, Hinweis „metered“, Hinweis `null` bei 404.
- [ ] **Step 4:** README: Abschnitt „Traces“ mit Beispiel (`trace`, Punkte durchlaufen, `altitudeFt`) und dem Hinweis, dass `parseTrace` auch Dateien aus `adsblol/globe_history` liest.
- [ ] **Step 5:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` grün. Changeset `.changeset/trace-endpoints.md` (`minor`). Commit-Nachricht übergeben.

### Task 5: re-api Query-Builder

**Files:**
- Create: `src/client/reapi.ts`, `tests/client/reapi.test.ts`

**Interfaces:**
- Consumes: `assertLat`, `assertLon`, `assertRadiusNm`, `normalizeHex`, `assertSquawk`, `normalizeCallsign`, `normalizeRegistration`, `normalizeAircraftType` (0.1).
- Produces:
  ```ts
  interface ReApiFilter {
    callsignExact?: string[]; callsignPrefix?: string; squawks?: string[]; types?: string[];
    withPosition?: boolean; aboveAltBaroFt?: number; belowAltBaroFt?: number;
    military?: boolean; pia?: boolean; ladd?: boolean;
  }
  interface BoxQuery { south: number; north: number; west: number; east: number }
  // intern, nicht öffentlich:
  function buildReApiQuery(base: ReApiBase, filter?: ReApiFilter): string; // beginnt mit "/?", endet mit "&jv2"
  type ReApiBase =
    | { kind: "circle" | "closest"; lat: number; lon: number; radiusNm: number }
    | { kind: "box"; box: BoxQuery }
    | { kind: "all"; withPosition: boolean }
    | { kind: "find_hex" | "find_callsign" | "find_reg" | "find_type" | "find_squawk"; values: string[] };
  ```

- [ ] **Step 1: Failing tests** (reine Funktion, keine Requests):
  - circle → `/?circle=51.47,-0.45,10&jv2`; closest analog; box → `/?box=51,52,-1,0&jv2`; all → `/?all&jv2`, mit Position → `/?all_with_pos&jv2`
  - `find_hex` mit `["4CA87C", "~2c1a3b"]` → `/?find_hex=4ca87c,~2c1a3b&jv2`
  - Filter in fester Reihenfolge: `{ military: true, belowAltBaroFt: 10000, withPosition: true }` → `…&filter_with_pos&below_alt_baro=10000&filter_mil&jv2` (Reihenfolge wie Feldliste von `ReApiFilter`)
  - `military: false` erzeugt nichts
  - Fehler (`ValidationError`): leere Liste, 1001 Werte, Wert mit `,`, `&`, `=`, Leerstring; `south > north`; Lat/Lon außerhalb; Radius außerhalb 0–250; `belowAltBaroFt` nicht endlich; `callsignPrefix` leer
- [ ] **Step 2:** Tests schlagen fehl.
- [ ] **Step 3:** Implementieren. Werte mit `encodeURIComponent` kodieren, Listen mit literalem `,` verbinden, Flags ohne `=` (oder gemäß „Probe-Ergebnisse“). Filter-Flags `filter_mil`, `filter_pia`, `filter_ladd`; Mehrfachwerte `filter_callsign_exact`, `filter_squawk`, `filter_type` als Komma-Liste; `filter_callsign_prefix`, `above_alt_baro`, `below_alt_baro`. JSDoc an `ReApiFilter`: `military`/`pia`/`ladd` sind untereinander ODER, alle übrigen Filter UND; Höhe barometrisch in Fuß, `ground` zählt als 0 ft.
- [ ] **Step 4:** `pnpm lint && pnpm typecheck && pnpm test` grün. Commit-Nachricht übergeben (Changeset folgt mit Task 6).

### Task 6: re-api in `AdsbLol`

**Files:**
- Modify: `src/client/AdsbLol.ts`, `src/index.ts`, `README.md`, `scripts/live-smoke.ts`
- Create: `.changeset/re-api.md` (`minor`)
- Test: `tests/client/AdsbLol.test.ts`

**Interfaces:**
- Consumes: `buildReApiQuery`, `ReApiFilter`, `BoxQuery` (Task 5); `createTransport`, `TransportOptions` (0.1).
- Produces:
  ```ts
  interface AdsbLolOptions extends TransportOptions {
    /** Base URL of the re-api. Default: "https://re-api.adsb.lol". */
    reApiBaseUrl?: string;
  }
  readonly reApi: {
    circle(q: PointQuery, f?: ReApiFilter, o?: RequestOptions): Promise<AircraftResponse>;
    closest(q: PointQuery, f?: ReApiFilter, o?: RequestOptions): Promise<Aircraft | null>;
    box(q: BoxQuery, f?: ReApiFilter, o?: RequestOptions): Promise<AircraftResponse>;
    all(q?: { withPosition?: boolean }, f?: ReApiFilter, o?: RequestOptions): Promise<AircraftResponse>;
    findHex(hexes: string[], f?: ReApiFilter, o?: RequestOptions): Promise<AircraftResponse>;
    findCallsign(callsigns: string[], f?: ReApiFilter, o?: RequestOptions): Promise<AircraftResponse>;
    findRegistration(regs: string[], f?: ReApiFilter, o?: RequestOptions): Promise<AircraftResponse>;
    findType(types: string[], f?: ReApiFilter, o?: RequestOptions): Promise<AircraftResponse>;
    findSquawk(squawks: string[], f?: ReApiFilter, o?: RequestOptions): Promise<AircraftResponse>;
  };
  ```
  Exporte in `src/index.ts`: `ReApiFilter`, `BoxQuery` (Typen). `AdsbLolOptions` wird vom Typ-Alias zum Interface.

- [ ] **Step 1: Failing tests** (msw auf beiden Hosts):
  - `reApi.circle(...)` trifft `https://re-api.adsb.lol/?circle=…&jv2` und liefert die Fixture; normale `aircraft.near` trifft weiter `api.adsb.lol`
  - `reApiBaseUrl: "http://localhost:1234"` wird genutzt
  - `apiKey: "sk-lol-test-key"` → `x-api-key` auf beiden Hosts, `redirect === "error"` auf beiden
  - 401 mit `reApiKeyRequiredBody` → `HttpError` 401, ein Request, Key nicht in `message`/`String`/`JSON`/`cause`
  - `closest` mit leerer Liste → `null`
  - `findHex([])` → `ValidationError`, null Requests
- [ ] **Step 2:** Tests schlagen fehl.
- [ ] **Step 3:** Implementieren: zweite Transport-Instanz `createTransport({ ...options, baseUrl: options.reApiBaseUrl ?? "https://re-api.adsb.lol" })`. JSDoc mit `@example`, Hinweis „feeders only: feeder IP or feeder key; otherwise 401 `api key required`“.
- [ ] **Step 4:** README: Abschnitt „re-api (feeders)“ mit Zugang (Feeder-IP oder Feeder-Key, Link auf `https://www.adsb.lol/docs/feeders-only/re-api/`), Beispiel mit Filtern, die drei 401-Texte. `scripts/live-smoke.ts`: optionaler Schritt `reApi.circle` nur wenn Env `SMOKE_REAPI=1`, sonst `SKIP`; Gesamtbudget bleibt ≤ 6 Requests.
- [ ] **Step 5:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build` grün, ESM/CJS-Import prüfen. Commit-Nachricht übergeben.

### Abschluss

- [ ] Ganzer Stand grün; Abschluss-Review (opus) gegen `CLAUDE.md`, diesen Plan, Global Constraints, Review Focus.
- [ ] `pnpm smoke` (normal) einmal laufen lassen; mit `SMOKE_REAPI=1` nur von der Feeder-IP.
- [ ] Release über den Workflow: Push → PR „Release new version“ → Merge. Erster echter Test von Trusted Publishing.

## Probe-Ergebnisse

Stand 16.11.2026, Details in `docs/API-FINDINGS.md`.

- **Trace gzip:** `content-encoding: gzip`, `fetch` entpackt selbst. Keine Änderung an `RequestSpec` nötig.
- **Trace 404:** `text/html`, Body nicht lesbar (`TypeError: terminated`). Der Transport macht daraus heute einen wiederholten `NetworkError`. **Task 4 muss `http.ts` ändern:** Schlägt das Lesen des Bodys bei einem Nicht-2xx-Status fehl, gilt der Body als `""`, und es entsteht der normale Statusfehler (`HttpError` 404, nicht wiederholt). Test mit einer `fetch`-Attrappe, deren Body-Stream mit einem Fehler abbricht.
- **Trace `version`:** String (`"readsb 3.16.15 05df27d"`), nicht Integer. `RawTrace.version: string | number`, `Trace.version?: string | number` mit JSDoc „readsb build string as observed; the spec says ADS-B version“. Das Feld `adsbVersion` aus Task 3 entfällt dafür.
- **Trace-Punkte:** alle 14 Einträge, Index 8 Objekt oder `null`, Index 9 `adsb_icao`. Fixtures `trace-recent.json` (12 Punkte), `trace-full.json` (15 Punkte).
- **re-api:** von der Feeder-IP ohne Key 401 `api key required`. Keine echte 200-Antwort verfügbar. Entscheidung: Task 5 und 6 werden umgesetzt; die Antwortform mit `jv2` folgt der readsb-Doku und nutzt `AircraftResponse`. Tests mocken die re-api mit den v2-Fixtures; README und JSDoc kennzeichnen die re-api als „experimental, response shape not yet verified“. Query-Syntax: Listen mit literalem Komma, Flags ohne `=` (laut readsb-Doku). `live-smoke.ts` prüft die re-api mit `SMOKE_REAPI=1` und `ADSBLOL_API_KEY`.
