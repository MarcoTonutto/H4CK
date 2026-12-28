/**
 * Legal copy and versions for the public alpha.
 * Player-facing strings are English. These pages are a plain draft:
 * a lawyer has not reviewed them.
 *
 * CHOICE: request logs are capped by size (LEGAL_REQUEST_LOG_MAX_MB files,
 * LEGAL_REQUEST_LOG_MAX_FILES of them per container), matching the deploy
 * compose. That is not a fixed number of days.
 */

export const LEGAL_CONTROLLER_NAME = "Marco Tonutto";

/**
 * Not a real inbox. Replace this single constant when Marco publishes
 * the contact address. The same token is shown on the public pages.
 */
export const LEGAL_CONTACT_EMAIL = "CONTACT_EMAIL_NOT_PUBLISHED";

export const LEGAL_TERMS_VERSION = "2026-12-16";
export const LEGAL_PRIVACY_VERSION = "2026-12-16";

export const LEGAL_MIN_AGE = 16;

/**
 * CHOICE: each container keeps this many log files, then drops the oldest.
 * Matches deploy compose json-file logging. Not a fixed number of days.
 */
export const LEGAL_REQUEST_LOG_MAX_MB = 10;
export const LEGAL_REQUEST_LOG_MAX_FILES = 5;

export const ACCOUNT_DELETE_CONFIRM_PHRASE = "DELETE MY ACCOUNT";

export function isAccountDeleteConfirmPhrase(value: string): boolean {
  return value.trim() === ACCOUNT_DELETE_CONFIRM_PHRASE;
}

/**
 * Default of deploy/scripts/backup-db.sh (RETENTION_DAYS). A scheduled run
 * of that script is not confirmed.
 */
export const LEGAL_BACKUP_RETENTION_DAYS = 14;

export const LEGAL_SESSION_DAYS = 7;

export const LEGAL_ACCEPTANCE_REQUIRED_MESSAGE =
  "Confirm that you are at least 16 and that you accept the Terms and Privacy Policy.";

export const LEGAL_ACCEPTANCE_LABEL =
  "I am at least 16 years old and I accept the Terms and Privacy Policy";

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

function contactParagraph(): string {
  return `Contact email: ${LEGAL_CONTACT_EMAIL}. That text is a placeholder, not a working inbox. The operator has to replace it with a real address before you can send a request there.`;
}

export function privacyPolicySections(): LegalSection[] {
  return [
    {
      id: "who",
      heading: "Who is responsible",
      paragraphs: [
        `${LEGAL_CONTROLLER_NAME} runs Future Hackers and is the controller of your personal data under the General Data Protection Regulation.`,
        contactParagraph(),
        "This text is version " +
          LEGAL_PRIVACY_VERSION +
          ". It describes this public alpha as the software works today.",
      ],
    },
    {
      id: "what",
      heading: "What this game is",
      paragraphs: [
        "Future Hackers is an online game in public alpha. You play on a fictional computer. Other players can see your public name, the picture you pick from a fixed gallery, your short bio, the chat you send, and what you do in the game. They cannot see your email or your password.",
        "Game money is not real money. Data packets in the game are fictional items. They are not copies of your email or of files from your device.",
        "The alpha can break. Game data can disappear. There is no promise that progress, messages, or ranks will still be there tomorrow.",
      ],
    },
    {
      id: "account",
      heading: "Account and password",
      paragraphs: [
        "To create an account the game asks for an email address and a password. The email is stored and used to sign you in. The game sends a confirmation link to this address, and you must confirm it before logging in. The password is not stored. Only a one-way hash is stored, so the game can check a later sign-in without keeping the password itself.",
        "The game also stores the time you created the account, and the time and text version of your confirmation that you are at least 16 and that you accept the Terms of Use and this Privacy Policy. Age is a declaration. There is no check against an identity document.",
        "Columns for a future Google or Apple sign-in exist in the database and are unused. Those sign-in methods are not offered.",
      ],
    },
    {
      id: "cookie",
      heading: "Session cookie",
      paragraphs: [
        `When you sign in, the browser stores one cookie named h4ck_session. It keeps you signed in. It lasts ${LEGAL_SESSION_DAYS} days from that sign-in. Page scripts cannot read it. The browser does not attach it to requests that other websites make toward this game. On the public site it is sent only over an encrypted connection.`,
        "The database stores a hash of the session token, not the token itself. The cookie is required to play while you are signed in. It is not an advertising cookie. The game does not use analytics cookies and does not build an advertising profile.",
      ],
    },
    {
      id: "profile",
      heading: "Public profile, chat, and reports",
      bullets: [
        "A public name of 3 to 24 letters, numbers, or underscores. The name is unique.",
        "A short bio of up to 160 characters.",
        "An avatar chosen from a fixed gallery. You do not upload a file.",
        "Messages you send in direct chat, company chat, and syndicate chat, up to 500 characters. People in that chat can read them.",
        "Friends, mutes, blocks, and reports you file in UserFaces.",
      ],
    },
    {
      id: "game",
      heading: "Game records",
      paragraphs: [
        "The database also keeps game records tied to the account: money and a ledger of money moves, installed apps, server levels, hack jobs, fictional data packets, market listings, bounties, companies, jobs, stocks, collectible cards, syndicate membership, scores in F.I.G.A., notifications, and the layout of your home screen.",
      ],
    },
    {
      id: "ip",
      heading: "IP address",
      paragraphs: [
        "The game does not store your IP address on the account row.",
        "A short-lived memory store on the server (Redis) keeps counters for sign-in, registration, and failed invite checks. Those counters can contain your IP address. Some of them also contain the email you typed. They expire on their own, from 15 minutes to 1 hour, depending on the counter.",
        "A F.I.G.A. match row can store your IP address until that row is deleted: up to about 6 hours after a finished match, and up to about 5 hours after an unused match is opened.",
        `The web server and the API write request logs. A log line can include your IP address, the time, and the path. Each container keeps at most ${LEGAL_REQUEST_LOG_MAX_FILES} log files of ${LEGAL_REQUEST_LOG_MAX_MB} megabytes. When a new file starts, the oldest file is deleted. That is a size cap, not a fixed number of days. On a quiet day a line can stay for a long time. On a busy day it rolls sooner.`,
      ],
    },
    {
      id: "redis",
      heading: "Redis",
      paragraphs: [
        "Redis holds short counters, locks for game ticks, and similar technical keys. It is not a profile database. Keys expire on their own, or when the action they lock has finished. It does not keep your password or your bio.",
      ],
    },
    {
      id: "backups",
      heading: "Backups",
      paragraphs: [
        `A backup script writes a full copy of the game database and deletes copies older than ${LEGAL_BACKUP_RETENTION_DAYS} days. A copy includes emails, password hashes, chat, and game records as they were at that moment. After you delete an account, an older copy can still contain the email until that copy is deleted. Copies stay on the same machine as the game.`,
        "The host schedule file runs that script every day at 03:15 Europe/Rome when the schedule is installed on the machine. A copy sent to another service is prepared in a script and is not turned on.",
      ],
    },
    {
      id: "not",
      heading: "What is not collected",
      bullets: [
        "No photo upload.",
        "No payment card. Nothing in the game is a real-money payment.",
        "No advertising or analytics tracker in the client.",
        "No newsletter. The game sends email only to confirm your email address or to reset your password.",
      ],
    },
    {
      id: "bases",
      heading: "Why the data is used",
      bullets: [
        "Contract: to open the account you asked for and to run the game (email, password hash, session, profile, chat, game records).",
        "Legitimate interest: to limit abuse, keep the service up, and look into cheating or attacks (IP address in short counters, match rows, and server logs).",
        "Your confirmation: the checkbox that you are at least 16 and that you accept the Terms of Use and this policy.",
      ],
    },
    {
      id: "keep",
      heading: "How long it is kept",
      bullets: [
        "Account, profile, chat, and game records: until you delete the account, or until the alpha loses them. Survival is not promised.",
        `Session: ${LEGAL_SESSION_DAYS} days from the sign-in that created it, or sooner if you log out or delete the account.`,
        "IP address in Redis counters: 15 minutes to 1 hour.",
        "IP address on a F.I.G.A. match row: until that row is removed (about 6 hours after a finished match, about 5 hours after an unused match is opened).",
        `Request logs that can contain an IP address: at most ${LEGAL_REQUEST_LOG_MAX_FILES} files of ${LEGAL_REQUEST_LOG_MAX_MB} megabytes per container, then the oldest file is deleted. Not a fixed number of days.`,
        `Database copies: ${LEGAL_BACKUP_RETENTION_DAYS} days after the backup script writes them, when that script's own cleanup runs.`,
      ],
    },
    {
      id: "who-sees",
      heading: "Who can see it",
      paragraphs: [
        "Other players see your public name, avatar, bio, chat you send them, and public game actions.",
        `${LEGAL_CONTROLLER_NAME} is the only moderator. An admin view can show the email on an account, game stats, and reports filed in UserFaces.`,
        "The game runs on a server in Milan, Italy, rented from Oracle Cloud. The database and Redis stay on that machine. They are not open on the public internet as databases you can connect to from outside.",
        "The public site name is a technical address on sslip.io, so the name points at that server. Let's Encrypt issues the HTTPS certificate. Those services see the site name and ordinary certificate requests. They do not receive your password.",
        "Your email is not sold. It is not given to advertisers.",
      ],
    },
    {
      id: "rights",
      heading: "Your rights",
      paragraphs: [
        "You can ask to access the personal data held about you, to correct it, to delete it, to limit it, or to object to processing that relies on legitimate interest. You can ask for a copy in a common format. You can complain to a data protection authority, including the Italian Garante per la protezione dei dati personali, or the authority in the country where you live.",
        "There is no download button in the game. Write to the contact email. There is no automatic reply. The operator reads messages in person. Until the placeholder above is a real address, that path does not work, and that gap is stated here on purpose.",
        "Deleting the account closes it and anonymizes it. Internally the unique name becomes deleted (or deleted2, deleted3, and so on, if that name is already used, because names are unique). Other players do not see that closed account in search, lists, chat, markets, rankings, or other player screens. Email, password hash, avatar, and profile text are removed. Sessions end. Chat and game history stay on the closed row. The Terms of Use describe company, syndicate, listings, bounties, and hacks in progress.",
      ],
    },
    {
      id: "children",
      heading: "Age",
      paragraphs: [
        `You must be at least ${LEGAL_MIN_AGE} years old. The game is not for younger children. If the operator learns that an account belongs to someone under ${LEGAL_MIN_AGE}, the account will be closed and the personal data removed as described above.`,
      ],
    },
    {
      id: "changes",
      heading: "Changes",
      paragraphs: [
        "If this text changes, the version date changes. A new account stores the version accepted at registration. A version you already accepted is not rewritten in silence.",
      ],
    },
  ];
}

export function termsOfUseSections(): LegalSection[] {
  return [
    {
      id: "game",
      heading: "The game",
      paragraphs: [
        "Future Hackers is a public alpha of a fictional game. In this alpha it is free to play. Game money has no cash value and cannot be withdrawn. New accounts need an invite code from the operator. One invite creates one account.",
        "This text is version " +
          LEGAL_TERMS_VERSION +
          ". " +
          LEGAL_CONTROLLER_NAME +
          " offers the game. " +
          contactParagraph(),
      ],
    },
    {
      id: "age",
      heading: "Age",
      paragraphs: [
        `You must be at least ${LEGAL_MIN_AGE} years old. Creating an account confirms that. There is no identity document check. If the operator learns that you are under ${LEGAL_MIN_AGE}, the account will be closed.`,
      ],
    },
    {
      id: "password",
      heading: "Password and recovery",
      paragraphs: [
        "You sign in with email and password. Keep the password to yourself. Do not share the account.",
        'If you forget your password, use "Forgot your password?" on the sign-in screen. The game sends a single-use link that expires to your email address. Changing your password closes your previous sessions. You can also write to the contact address on the Privacy Policy and ask ' +
          LEGAL_CONTROLLER_NAME +
          " to set a new password by hand. He can do that only when he can tell the request is yours. Until the contact address is a real inbox, that request has nowhere to go. Keep your password.",
      ],
    },
    {
      id: "one",
      heading: "One account",
      paragraphs: [
        "One person, one account. A second account for the same person is not allowed. Selling an account, or letting someone else play as you, is not allowed.",
      ],
    },
    {
      id: "conduct",
      heading: "Conduct",
      paragraphs: [
        "Do not use the game for illegal content. Do not threaten people. Do not harass them. Do not publish another person's private information, including a real name, a home address, a phone number, a personal email, a password, or a photo they did not choose to share.",
        "Names, short bios, and chat are visible to other players. Do not put secrets there.",
        "Actions inside the game rules, such as stealing fictional data, are part of the game. They are not permission to commit a crime outside the game.",
      ],
    },
    {
      id: "moderation",
      heading: "Moderation",
      paragraphs: [
        LEGAL_CONTROLLER_NAME +
          " is the only moderator. He can remove a message, block an account, or close an account when a report or these rules call for it. UserFaces has a report action. There is no promised response time.",
      ],
    },
    {
      id: "alpha",
      heading: "Alpha and lost data",
      paragraphs: [
        "This is an alpha. Bugs happen. The world can break. Game data can disappear, including money, items, companies, chat, and ranks. Do not treat progress as permanent.",
        "A full reset of the existing world is not planned at the time of this version. Survival of data is still not promised.",
      ],
    },
    {
      id: "delete",
      heading: "Closing your account",
      paragraphs: [
        "You can delete your account from Account in the game. You confirm with your password and by typing DELETE MY ACCOUNT.",
        "The account closes. You are signed out. Open sessions and live connections end. Your email, password hash, avatar, and profile text are removed. An IP address stored on a match row for your account is cleared. Internally the unique name becomes deleted. If that name is already taken, it becomes deleted2, deleted3, and so on, because public names must be unique. Other players do not see that closed account. The operator audit row keeps the time and the previous public name. It does not keep the email.",
        "Chat you already sent, and game history such as scores and the money ledger, stay on the closed account. Wallet money, data packets, and shares stay there. You cannot sign in to use them. Future dividends can still arrive there. Other players do not see the closed account, including its messages in chat.",
        "Open market listings are cancelled. The packets stay on the closed account and are no longer for sale. Open bounties you posted are cancelled and the escrow returns to the closed account. Open card listings are cancelled. Open card bounties you posted are cancelled and the escrow returns to the closed account. Open virus bounties you posted are cancelled and the escrow returns to the closed account. A hack you started that is still running is cancelled with the same refund as the in-game cancel. A hack that has already reached its end is settled instead. DataCrawlers that are running are stopped. Their current job ends without that cancel refund. AIHelpers that are running are stopped the same way.",
        "If you work at a company and you are not the founder, you leave that job. If you own a company and at least one other person works there, the longest serving coworker becomes the owner and you leave. If you are the only person at the company, the company closes the same way an automatic close works: shareholders are refunded from what cash remains, and the company is removed.",
        "If you are in a syndicate and you are not the leader, you leave the same way a normal leave works. That leave waits while a group attack is in preparation, and it waits while a group attack you joined is still running. If you are the leader, leadership passes immediately under the same heir rule used after a long absence: the Vice, otherwise a member active in the last 30 days, otherwise the syndicate dissolves and the vault is burned. Then you leave. If a group attack is in preparation, deletion waits and the game tells you to try again when preparation ends.",
      ],
    },
    {
      id: "warranty",
      heading: "No promise of fitness",
      paragraphs: [
        "The game is offered as it is, in alpha. It may be down, unfair, or full of bugs. Lost game progress is part of that risk. Nothing in these terms removes rights you cannot waive under the law where you live.",
      ],
    },
    {
      id: "law",
      heading: "Law",
      paragraphs: [
        "These terms are written in English for players in the European Union. Mandatory protections in your country of residence still apply, including consumer rules where they apply to you. The operator is " +
          LEGAL_CONTROLLER_NAME +
          ". If a dispute is not solved by writing to the contact address, you can still use the authority and the courts the law already gives you.",
      ],
    },
  ];
}
