import { useMemo, useState, type FormEvent } from "react";
import {
  PLAYER_AVATAR_GALLERY,
  PLAYER_AVATAR_GALLERY_SERIES,
  PLAYER_AVATAR_GALLERY_SERIES_LABELS,
  USERFACES_BIO_MAX,
  USERFACES_NICK_HINT,
  USERFACES_NICK_INVALID_MESSAGE,
  USERFACES_NICK_LABEL,
  USERFACES_NICK_MAX,
  USERFACES_NICK_MIN,
  USERFACES_NICK_PATTERN,
} from "@h4ck/shared";
import { upsertUserFacesProfile } from "../api/client";
import { BusyLabel } from "./Loading";
import styles from "./OsFirstInstallSetup.module.css";

interface OsUserFacesSetupProps {
  onComplete: () => void;
}

export function OsUserFacesSetup({ onComplete }: OsUserFacesSetupProps) {
  const [nick, setNick] = useState("");
  const [bio, setBio] = useState("");
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const series = useMemo(
    () =>
      PLAYER_AVATAR_GALLERY_SERIES.map((id) => ({
        id,
        label: PLAYER_AVATAR_GALLERY_SERIES_LABELS[id],
        avatars: PLAYER_AVATAR_GALLERY.filter((a) => a.series === id),
      })),
    [],
  );

  const selectedUrl =
    avatarId == null
      ? null
      : (PLAYER_AVATAR_GALLERY.find((a) => a.id === avatarId)?.url ?? null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);

    const nickValue = nick.trim();
    if (
      nickValue.length < USERFACES_NICK_MIN ||
      nickValue.length > USERFACES_NICK_MAX ||
      !USERFACES_NICK_PATTERN.test(nickValue)
    ) {
      setError(USERFACES_NICK_INVALID_MESSAGE);
      return;
    }
    if (!navigator.onLine) {
      setError("No network. Check your connection and try again.");
      return;
    }

    setBusy(true);
    try {
      await upsertUserFacesProfile({
        nick: nickValue,
        bio: bio.trim() || undefined,
        avatarId,
      });
      onComplete();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not save profile";
      if (
        /failed to fetch|networkerror|load failed|network request failed/i.test(
          message,
        )
      ) {
        setError("No network. Check your connection and try again.");
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>UserFaces</p>
        <h1 className={styles.title}>Create your public profile</h1>
        <p className={styles.sub}>
          Choose the name and face other players see. You already signed in with
          email.
        </p>

        <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
          <div className={styles.preview}>
            <div className={styles.previewAvatar} aria-hidden="true">
              {selectedUrl ? (
                <img src={selectedUrl} alt="" width={72} height={72} />
              ) : (
                <span>{nick.trim().slice(0, 1).toUpperCase() || "?"}</span>
              )}
            </div>
            <p className={styles.previewNick}>
              {nick.trim() ? `@${nick.trim()}` : "@your_public_name"}
            </p>
          </div>
          <label className={styles.label}>
            {USERFACES_NICK_LABEL}
            <input
              className={styles.input}
              value={nick}
              onChange={(e) => setNick(e.target.value)}
              name="nick"
              autoComplete="nickname"
              maxLength={USERFACES_NICK_MAX}
              required
              disabled={busy}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              inputMode="text"
              aria-describedby="public-name-hint"
            />
          </label>
          <p className={styles.hint} id="public-name-hint">
            {USERFACES_NICK_HINT}
          </p>
          <label className={styles.label}>
            Bio (optional)
            <textarea
              className={styles.textarea}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={USERFACES_BIO_MAX}
              rows={2}
              disabled={busy}
            />
          </label>
          <div className={styles.avatarGallery}>
            <h3 className={styles.subhead}>Avatar gallery</h3>
            {series.map((serie) => (
              <div key={serie.id} className={styles.avatarSerie}>
                <p className={styles.avatarSerieLabel}>{serie.label}</p>
                <div
                  className={styles.avatarGrid}
                  role="listbox"
                  aria-label={`${serie.label} avatars`}
                >
                  {serie.avatars.map((avatar) => {
                    const selected = avatarId === avatar.id;
                    return (
                      <button
                        key={avatar.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={styles.avatarPick}
                        data-selected={selected ? "true" : undefined}
                        disabled={busy}
                        onClick={() => setAvatarId(avatar.id)}
                      >
                        <img
                          src={avatar.url}
                          alt=""
                          width={56}
                          height={56}
                          loading="lazy"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {error ? <p className={styles.error}>{error}</p> : null}

          <button
            className={styles.submit}
            type="submit"
            disabled={busy}
            aria-busy={busy}
          >
            <BusyLabel busy={busy} idle="Next" pending="Saving…" />
          </button>
        </form>
      </div>
    </div>
  );
}
