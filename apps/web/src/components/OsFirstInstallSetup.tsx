import { useEffect, useMemo, useState, type FormEvent } from "react";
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
  type AuthUserPublic,
  type RegistrationMode,
} from "@h4ck/shared";
import { fetchRegistrationMode, register } from "../api/client";
import { BusyLabel } from "./Loading";
import styles from "./OsFirstInstallSetup.module.css";

interface OsFirstInstallSetupProps {
  onComplete: (user: AuthUserPublic) => void;
  onBackToLogin: () => void;
}

export function OsFirstInstallSetup({
  onComplete,
  onBackToLogin,
}: OsFirstInstallSetupProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [acceptLegal, setAcceptLegal] = useState(false);
  const [nick, setNick] = useState("");
  const [bio, setBio] = useState("");
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [registrationMode, setRegistrationMode] =
    useState<RegistrationMode>("invite");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchRegistrationMode()
      .then((result) => {
        if (!cancelled) setRegistrationMode(result.registrationMode);
      })
      .catch(() => {
        /* Safer default: keep invite required until the server answers. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const series = useMemo(
    () =>
      PLAYER_AVATAR_GALLERY_SERIES.map((id) => ({
        id,
        label: PLAYER_AVATAR_GALLERY_SERIES_LABELS[id],
        avatars: PLAYER_AVATAR_GALLERY.filter((a) => a.series === id),
      })),
    [],
  );

  const inviteRequired = registrationMode === "invite";
  const selectedUrl =
    avatarId == null
      ? null
      : (PLAYER_AVATAR_GALLERY.find((a) => a.id === avatarId)?.url ?? null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (!acceptLegal) {
      setError(
        "Confirm that you are at least 16 and that you accept the Terms and Privacy Policy.",
      );
      return;
    }
    if (!navigator.onLine) {
      setError("No network. Check your connection and try again.");
      return;
    }

    const nickValue = nick.trim();
    const emailValue = email.trim();
    const passwordValue = password;
    if (
      nickValue.length < USERFACES_NICK_MIN ||
      nickValue.length > USERFACES_NICK_MAX ||
      !USERFACES_NICK_PATTERN.test(nickValue)
    ) {
      setError(USERFACES_NICK_INVALID_MESSAGE);
      return;
    }
    if (!emailValue || !emailValue.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    if (passwordValue.length < 8 || passwordValue.length > 128) {
      setError("Password must be 8 to 128 characters.");
      return;
    }

    setBusy(true);
    try {
      const { user } = await register({
        email: emailValue,
        password: passwordValue,
        inviteCode: inviteCode.trim() || undefined,
        acceptLegal: true,
        nick: nickValue,
        bio: bio.trim() || undefined,
        avatarId,
      });
      onComplete(user);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not finish setup";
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
        <p className={styles.eyebrow}>First installation</p>
        <h1 className={styles.title}>Prepare your UserFaces account</h1>
        <p className={styles.sub}>
          Pick your public name and face for the game. Then we install your OS.
          You still sign in with email and password.
        </p>

        <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
          <section className={styles.section} aria-label="UserFaces">
            <h2 className={styles.sectionTitle}>UserFaces</h2>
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
          </section>

          <section className={styles.section} aria-label="OS account">
            <h2 className={styles.sectionTitle}>OS account</h2>
            <label className={styles.label}>
              Email
              <input
                className={styles.input}
                type="email"
                name="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className={styles.label}>
              Password
              <input
                className={styles.input}
                type="password"
                name="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className={styles.label}>
              Invite code
              <input
                className={`${styles.input} ${styles.inviteInput}`}
                type="text"
                name="inviteCode"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                required={inviteRequired}
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                disabled={busy}
                inputMode="text"
              />
            </label>
            <div className={styles.legalCheck}>
              <input
                id="first-install-accept-legal"
                className={styles.checkbox}
                type="checkbox"
                checked={acceptLegal}
                onChange={(e) => setAcceptLegal(e.target.checked)}
                disabled={busy}
                required
              />
              <label
                className={styles.legalLabel}
                htmlFor="first-install-accept-legal"
              >
                I am at least 16 years old and I accept the{" "}
                <a href="/terms">Terms</a> and{" "}
                <a href="/privacy">Privacy Policy</a>
              </label>
            </div>
          </section>

          {error ? <p className={styles.error}>{error}</p> : null}

          <button
            className={styles.submit}
            type="submit"
            disabled={busy}
            aria-busy={busy}
          >
            <BusyLabel busy={busy} idle="Next" pending="Creating account…" />
          </button>
        </form>

        <button
          type="button"
          className={styles.switch}
          disabled={busy}
          onClick={onBackToLogin}
        >
          Already registered? Log in
        </button>
      </div>
    </div>
  );
}
