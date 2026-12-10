import { playerAvatarUrl, type AuthUserPublic } from "@h4ck/shared";
import { StatusBar } from "../components/StatusBar";
import { PlayerName } from "../components/PlayerName";
import { SubjectName } from "../components/SubjectName";
import { UserFacesProfileOpener } from "../lib/userFacesNavigation";
import { renderEntityRichText } from "../lib/richText";
import styles from "./Figa.module.css";

const smokeUser: AuthUserPublic = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "turbo@example.com",
  createdAt: "2026-01-01T00:00:00.000Z",
  isAdmin: false,
};

/**
 * DEV-only: `?smoke=player-name`
 * Clickable player nicks (leaderboard, seller, holders, @mentions).
 */
export function PlayerNameSmoke() {
  const clicks: string[] = [];
  const nick = "Turbo";

  return (
    <UserFacesProfileOpener
      openProfile={(n) => {
        clicks.push(n);
        const el = document.getElementById("player-name-smoke-log");
        if (el) el.textContent = `Open profile: @${n}`;
      }}
    >
      <div
        style={{
          minHeight: "100dvh",
          background: "#0b1220",
          color: "#e8eef7",
          overflowX: "hidden",
        }}
        data-smoke="player-name"
      >
        <StatusBar
          clockLabel="21:48"
          clockSynced
          user={smokeUser}
          profileNick={nick}
          profileAvatarUrl={playerAvatarUrl(nick)}
        />
        <main style={{ padding: 14, display: "flex", flexDirection: "column", gap: 16 }}>
          <p id="player-name-smoke-log" style={{ margin: 0, opacity: 0.7 }}>
            Tap a name to open their UserFaces profile.
          </p>

          <section className={styles.panel}>
            <h2>F.I.G.A. leaderboard</h2>
            <ul className={styles.leaderboard}>
              <li>
                <span className={styles.rank}>#1</span>
                <span className={styles.nick}>
                  <PlayerName nick="Turbo" />
                  <span className={styles.crown} title="Champion">
                    ★
                  </span>
                </span>
                <span className={styles.score}>111150</span>
              </li>
              <li>
                <span className={styles.rank}>#2</span>
                <span className={styles.nick}>
                  <PlayerName nick="PlacidOne" />
                </span>
                <span className={styles.score}>74400</span>
              </li>
            </ul>
          </section>

          <section className={styles.panel}>
            <h2>BigBlackMarket / B.I.T.C.H.</h2>
            <p style={{ margin: 0 }}>
              Seller <PlayerName nick="toto2" /> · subject{" "}
              <SubjectName label="PlacidOne" kind="player" /> · NPC{" "}
              <SubjectName label="CafeWiFi_NPC" kind="npc" />
            </p>
            <p style={{ margin: "8px 0 0" }}>
              Holder <PlayerName nick="tototun" />
            </p>
          </section>

          <section className={styles.panel}>
            <h2>Notification copy</h2>
            <p style={{ margin: 0 }}>
              {renderEntityRichText(
                "@Turbo tried to spy on you. Steal on **CafeWiFi_NPC**.",
              )}
            </p>
          </section>
        </main>
      </div>
    </UserFacesProfileOpener>
  );
}
