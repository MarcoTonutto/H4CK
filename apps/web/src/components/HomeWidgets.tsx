import type { GlobalClockView } from "../hooks/useGlobalClock";
import styles from "./HomeWidgets.module.css";

type WeatherKind = "clear" | "partly" | "overcast" | "rain" | "storm" | "fog";

interface FakeWeather {
  kind: WeatherKind;
  label: string;
  tempC: number;
  place: string;
}

const WEATHER_POOL: Omit<FakeWeather, "tempC" | "place">[] = [
  { kind: "clear", label: "Clear skies" },
  { kind: "partly", label: "Partly cloudy" },
  { kind: "overcast", label: "Overcast" },
  { kind: "rain", label: "Light rain" },
  { kind: "storm", label: "Thunderstorms" },
  { kind: "fog", label: "Coastal fog" },
];

const PLACES = [
  "Neo Harbor",
  "Grid District",
  "Signal Bay",
  "Packet Pier",
  "Relay Heights",
] as const;

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Decorative weather derived from game day (stable for the day, no network). */
function fakeWeatherForDay(gameDayUtc: string): FakeWeather {
  const seed = gameDayUtc || "1970-01-01";
  const h = hashSeed(seed);
  const entry = WEATHER_POOL[h % WEATHER_POOL.length]!;
  const place = PLACES[(h >>> 8) % PLACES.length]!;
  const tempC = 8 + ((h >>> 16) % 23);
  return { ...entry, place, tempC };
}

function WeatherGlyph({ kind }: { kind: WeatherKind }) {
  if (kind === "clear") {
    return (
      <svg viewBox="0 0 48 48" className={styles.glyph} aria-hidden="true">
        <circle cx="24" cy="24" r="9" fill="currentColor" opacity="0.95" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const x1 = 24 + Math.cos(rad) * 13;
          const y1 = 24 + Math.sin(rad) * 13;
          const x2 = 24 + Math.cos(rad) * 18.5;
          const y2 = 24 + Math.sin(rad) * 18.5;
          return (
            <line
              key={deg}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.75"
            />
          );
        })}
      </svg>
    );
  }

  if (kind === "partly") {
    return (
      <svg viewBox="0 0 48 48" className={styles.glyph} aria-hidden="true">
        <circle cx="17" cy="18" r="7" fill="currentColor" opacity="0.9" />
        <ellipse cx="28" cy="28" rx="12" ry="8" fill="currentColor" opacity="0.55" />
        <ellipse cx="20" cy="29" rx="9" ry="6.5" fill="currentColor" opacity="0.7" />
      </svg>
    );
  }

  if (kind === "overcast") {
    return (
      <svg viewBox="0 0 48 48" className={styles.glyph} aria-hidden="true">
        <ellipse cx="24" cy="22" rx="14" ry="8" fill="currentColor" opacity="0.55" />
        <ellipse cx="18" cy="26" rx="10" ry="6.5" fill="currentColor" opacity="0.7" />
        <ellipse cx="30" cy="26" rx="11" ry="7" fill="currentColor" opacity="0.65" />
      </svg>
    );
  }

  if (kind === "rain") {
    return (
      <svg viewBox="0 0 48 48" className={styles.glyph} aria-hidden="true">
        <ellipse cx="24" cy="18" rx="13" ry="7.5" fill="currentColor" opacity="0.6" />
        <ellipse cx="18" cy="21" rx="9" ry="6" fill="currentColor" opacity="0.75" />
        <line x1="16" y1="30" x2="14" y2="38" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
        <line x1="24" y1="31" x2="22" y2="39" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
        <line x1="32" y1="30" x2="30" y2="38" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      </svg>
    );
  }

  if (kind === "storm") {
    return (
      <svg viewBox="0 0 48 48" className={styles.glyph} aria-hidden="true">
        <ellipse cx="24" cy="16" rx="13" ry="7" fill="currentColor" opacity="0.55" />
        <ellipse cx="18" cy="19" rx="9" ry="5.5" fill="currentColor" opacity="0.7" />
        <path
          d="M26 24 L20 34 H26 L22 42 L34 30 H27 L32 24 Z"
          fill="currentColor"
          opacity="0.95"
        />
      </svg>
    );
  }

  // fog
  return (
    <svg viewBox="0 0 48 48" className={styles.glyph} aria-hidden="true">
      <line x1="10" y1="18" x2="38" y2="18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" opacity="0.45" />
      <line x1="8" y1="24" x2="40" y2="24" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" opacity="0.65" />
      <line x1="12" y1="30" x2="36" y2="30" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" opacity="0.5" />
      <line x1="14" y1="36" x2="34" y2="36" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.35" />
    </svg>
  );
}

interface HomeWidgetsProps {
  clock: Pick<
    GlobalClockView,
    "timeWithSeconds" | "dateLabel" | "gameDayUtc" | "synced"
  >;
}

export function HomeWidgets({ clock }: HomeWidgetsProps) {
  const weather = fakeWeatherForDay(clock.gameDayUtc);
  const timeText = clock.synced ? clock.timeWithSeconds : "--:--:--";
  const dateText = clock.synced && clock.dateLabel ? clock.dateLabel : "Syncing…";

  return (
    <aside className={styles.widgets} aria-label="Desktop widgets">
      <article
        className={styles.card}
        data-widget="clock"
        aria-label="Game clock"
      >
        <p className={styles.eyebrow}>Local time</p>
        <p className={styles.clockTime} aria-live="polite">
          {timeText}
        </p>
        <p className={styles.clockDate}>{dateText}</p>
      </article>

      <article
        className={styles.card}
        data-widget="weather"
        aria-label="Weather"
      >
        <p className={styles.eyebrow}>Weather</p>
        <div className={styles.weatherRow}>
          <span className={styles.glyphWrap} data-kind={weather.kind}>
            <WeatherGlyph kind={weather.kind} />
          </span>
          <div className={styles.weatherCopy}>
            <p className={styles.temp}>
              {weather.tempC}
              <span className={styles.tempUnit}>°C</span>
            </p>
            <p className={styles.condition}>{weather.label}</p>
            <p className={styles.place}>{weather.place}</p>
          </div>
        </div>
      </article>
    </aside>
  );
}
