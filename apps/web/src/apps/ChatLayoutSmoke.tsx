import type { CSSProperties } from "react";
import { playerAvatarUrl } from "@h4ck/shared";
import { ChatMessageLine } from "../components/ChatMessageLine";
import { UserFacesProfileOpener } from "../lib/userFacesNavigation";
import { renderEntityRichText } from "../lib/richText";

const SAMPLE_AT = "2026-12-13T13:35:00.000Z";
const LONG_NICK = "VeryLongHackerNickNameXYZ";

/**
 * DEV-only: `?smoke=chat-layout`
 * Compact chat row (avatar + name | day/time 24h) for Cipher, company, DMs.
 */
export function ChatLayoutSmoke() {
  const avatarA = playerAvatarUrl("CipherOne");
  const avatarB = playerAvatarUrl(LONG_NICK);
  const avatarC = playerAvatarUrl("YouSelf");

  return (
    <UserFacesProfileOpener openProfile={() => undefined}>
      <div
        style={{
          minHeight: "100dvh",
          background: "#0b1220",
          color: "#e8eef7",
          overflowX: "hidden",
          padding: 12,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
        data-smoke="chat-layout"
      >
        <section
          data-shot="cipher"
          style={{
            border: "1px solid rgb(255 255 255 / 12%)",
            borderRadius: 12,
            padding: 10,
            background: "color-mix(in srgb, #1a2a40 80%, #0b1220)",
          }}
        >
          <h2 style={{ margin: "0 0 8px", fontSize: "0.85rem" }}>
            Cipher (header tray)
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <ChatMessageLine
              nick="CipherOne"
              avatarUrl={avatarA}
              createdAt={SAMPLE_AT}
              tone="os"
            >
              Drop confirmed. Keep the channel quiet.
            </ChatMessageLine>
            <ChatMessageLine
              nick={LONG_NICK}
              avatarUrl={avatarB}
              createdAt={SAMPLE_AT}
              tone="os"
            >
              Long nick must ellipsis on narrow viewports without overflow.
            </ChatMessageLine>
          </div>
        </section>

        <section
          data-shot="company"
          style={{
            border: "1px solid rgb(255 255 255 / 12%)",
            borderRadius: 12,
            padding: 10,
            background: "color-mix(in srgb, #1a2a40 80%, #0b1220)",
          }}
        >
          <h2 style={{ margin: "0 0 8px", fontSize: "0.85rem" }}>
            Company chat
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <ChatMessageLine
              nick="OfficeBot"
              avatarUrl={playerAvatarUrl("OfficeBot")}
              createdAt={SAMPLE_AT}
              tone="os"
            >
              Payroll hits at midnight. Do not ping the boss.
            </ChatMessageLine>
            <ChatMessageLine
              nick="CipherOne"
              avatarUrl={avatarA}
              createdAt="2026-12-12T09:05:00.000Z"
              tone="os"
            >
              Got it. I am on the floor.
            </ChatMessageLine>
          </div>
        </section>

        <section
          data-shot="syndicate"
          style={
            {
              border: "1px solid rgb(139 92 246 / 35%)",
              borderRadius: 12,
              overflow: "hidden",
              background: "#0c101c",
              ["--sc-violet"]: "#a78bfa",
              ["--sc-faint"]: "#8b9bb3",
            } as CSSProperties
          }
        >
          <h2
            style={{
              margin: 0,
              padding: "10px 10px 0",
              fontSize: "0.85rem",
              color: "#a78bfa",
            }}
          >
            Syndicate Cipher channel
          </h2>
          <ChatMessageLine
            nick="CipherOne"
            avatarUrl={avatarA}
            createdAt={SAMPLE_AT}
            tone="syndicate"
            trailing={
              <button type="button" style={{ fontSize: "0.7rem" }}>
                Report
              </button>
            }
          >
            Vault share locked. Stay on the op channel.
          </ChatMessageLine>
          <ChatMessageLine
            nick={LONG_NICK}
            avatarUrl={avatarB}
            createdAt={SAMPLE_AT}
            tone="syndicate"
            trailing={
              <button type="button" style={{ fontSize: "0.7rem" }}>
                Report
              </button>
            }
          >
            Ellipsis check inside the Syndicate tone.
          </ChatMessageLine>
        </section>

        <section
          data-shot="direct"
          style={{
            border: "1px solid rgb(255 255 255 / 12%)",
            borderRadius: 12,
            padding: 10,
            background: "#f4f7fb",
            color: "#122033",
          }}
        >
          <h2 style={{ margin: "0 0 8px", fontSize: "0.85rem" }}>
            Messages (direct)
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <ChatMessageLine
              nick="CipherOne"
              avatarUrl={avatarA}
              createdAt={SAMPLE_AT}
              tone="direct"
              namePrefix="@"
            >
              {renderEntityRichText("Hey @YouSelf, are you online?")}
            </ChatMessageLine>
            <ChatMessageLine
              nick="YouSelf"
              avatarUrl={avatarC}
              createdAt={SAMPLE_AT}
              tone="direct"
              nameLabel="You"
            >
              Yes. Compact layout looks good on phone.
            </ChatMessageLine>
          </div>
        </section>
      </div>
    </UserFacesProfileOpener>
  );
}
