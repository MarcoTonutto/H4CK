/**
 * Store product pages: what each catalog app does, in short English.
 * Prices stay on STORE_CATALOG. Screenshots live under /store-shots/.
 */

import { STORE_CATALOG_IDS, type StoreCatalogId } from "./store.js";

export interface StorePageCopy {
  id: StoreCatalogId;
  /** Short line under the app name. */
  subtitle: string;
  /** What the app does. Short sentences. */
  about: readonly string[];
  /** What happens when you use it. Short sentences. */
  whenYouUse: readonly string[];
}

export const STORE_PAGE_COPY: Record<StoreCatalogId, StorePageCopy> = {
  moneybank: {
    id: "moneybank",
    subtitle: "Your money and every payment.",
    about: [
      "MoneyBank shows how much money you have.",
      "Every payment in or out is listed here.",
      "This is the official place to check your balance.",
    ],
    whenYouUse: [
      "You open MoneyBank and see your balance at the top.",
      "The list below shows each payment, newest first.",
      "You can read where the money came from and where it went.",
    ],
  },
  workworkwork: {
    id: "workworkwork",
    subtitle: "Take a job and get paid.",
    about: [
      "WorkWorkWork is the job board.",
      "You can take a daily job from the game.",
      "You can also search player companies and apply to work there.",
    ],
    whenYouUse: [
      "Pick a job and keep it. Pay arrives each game day if you show up.",
      "If you skip a full day, that day pays less.",
      "If you work for a player company, this app becomes your work desk.",
      "A daily job and a company job cannot run at the same time.",
    ],
  },
  h4ck: {
    id: "h4ck",
    subtitle: "Steal data, scam, and other attacks.",
    about: [
      "H4CK is the attack toolkit.",
      "You pick a person, a company, a nation, or another player.",
      "Then you choose the attack. Steal takes data. Scam takes money if you already hold data on that target.",
      "Other attacks include spy, disinformation, a hidden door, sabotage, a service block, election interference, and counter hack.",
    ],
    whenYouUse: [
      "You start a job and wait until it ends.",
      "A success brings the result of that attack.",
      "A failed steal, scam, or similar job can raise Interception.",
      "You can cancel a running job. The start cost comes back.",
      "History shows jobs that already finished.",
    ],
  },
  serverhub: {
    id: "serverhub",
    subtitle: "Grow your server and back up data.",
    about: [
      "ServerHub is your server room.",
      "Disk holds stolen data. The processor raises hack success. Bandwidth shortens hack time. Firewall makes you harder to hit.",
      "Data Yield raises how much data a steal takes.",
      "Backup saves a copy of the data you hold.",
    ],
    whenYouUse: [
      "Turn the server on, then buy upgrades.",
      "Each upgrade changes one part of the server.",
      "The server also has a daily upkeep cost.",
      "The first Backup is free. Later Backups cost money.",
      "If Disk is full, you cannot steal, back up, or buy more data.",
    ],
  },
  bitch: {
    id: "bitch",
    subtitle: "Find copies of your data and remove them.",
    about: [
      "B.I.T.C.H. is a privacy suite.",
      "It scans who holds copies of your data.",
      "You can pay to delete those copies.",
      "You can also turn on continuous delete.",
    ],
    whenYouUse: [
      "Run a scan to see holders of your data.",
      "Delete a copy if you want it gone now.",
      "Continuous delete removes copies over the hours you buy.",
      "You can upgrade continuous delete so it removes more copies each hour.",
    ],
  },
  aiagents: {
    id: "aiagents",
    subtitle: "Bots that steal or scam while you wait.",
    about: [
      "AI Agents are bots that run steal, scam, or disinformation jobs.",
      "The first agent comes with the app.",
      "Extra agents cost more. You can own up to ten agents.",
    ],
    whenYouUse: [
      "Start a paid run for an agent and pick the job and the risk band.",
      "The agent works for the days you paid.",
      "It picks targets that fit that band.",
      "You can turn notifications on or off for each agent.",
    ],
  },
  bigblackmarket: {
    id: "bigblackmarket",
    subtitle: "Trade data, cards, and viruses.",
    about: [
      "BigBlackMarket is the market for data, collectible cards, and viruses.",
      "Your inventory lives here too.",
      "You can buy, sell, and post a Bounty from this app.",
    ],
    whenYouUse: [
      "Open the market Store tab to buy what is listed.",
      "Open Inventory to see what you own. Tap an item to sell it.",
      "You can sell data to a game buyer, or list it for other players.",
      "Open Bounty to post a buy order for something you want.",
      "Cards and ready viruses that are not camouflaged can be sold here too.",
    ],
  },
  entrepeniour: {
    id: "entrepeniour",
    subtitle: "Found your company and run the team.",
    about: [
      "Entrepeniour is for your own company.",
      "After you buy the app, founding a company is free.",
      "You hire people, set pay, open seats, and can list shares on the stock market.",
    ],
    whenYouUse: [
      "Found a company by picking a sector and a nation.",
      "Accept or reject job applications. Set each salary.",
      "Open more seats if you want a bigger team.",
      "Pay comes from company cash at midnight. If cash cannot cover every salary, nobody is paid that day.",
      "To work for someone else, use WorkWorkWork.",
    ],
  },
  globalnews23: {
    id: "globalnews23",
    subtitle: "Read nations, products, and friends.",
    about: [
      "GlobalNews23 is the world news desk.",
      "You can read nations, what products they like, and who they get along with.",
      "The atlas shows politics and products on a map.",
    ],
    whenYouUse: [
      "Open a nation to read its product likes and friends.",
      "Open the atlas to look at the map.",
      "This app is for reading. You do not change the world from here.",
    ],
  },
  figa: {
    id: "figa",
    subtitle: "One button duel and the arena board.",
    about: [
      "F.I.G.A. is a one button duel.",
      "You stand still to guard. You tap to strike when the rival is open.",
      "The best scores go on the arena board.",
    ],
    whenYouUse: [
      "A countdown starts each round. Then the fight begins.",
      "Guard by not pressing. Strike with one tap.",
      "After a strike you are open for a short time.",
      "Win rounds to raise your score.",
      "If you take first place on the board, you can earn the champion prize.",
    ],
  },
  stockandtonic: {
    id: "stockandtonic",
    subtitle: "Buy and sell company shares.",
    about: [
      "Stock&Tonic is the stock market.",
      "You can buy and sell shares in player companies and in world companies.",
      "Each listing shows price, a small chart, and your holdings.",
    ],
    whenYouUse: [
      "Pick a company and buy or sell shares.",
      "Each trade pays a fee.",
      "Prices move when people trade, and again at midnight.",
      "If a company pays dividends, the money goes to holders.",
    ],
  },
  deaddropdonut: {
    id: "deaddropdonut",
    subtitle: "Cover failed hacks and cut Interception noise.",
    about: [
      "Dead Drop Donut is a cover tunnel.",
      "You buy permanent upgrades on four lines.",
      "The upgrades cut how much a failed hack raises Interception, and how the bar recovers.",
    ],
    whenYouUse: [
      "Buy a level on a line. The effect stays.",
      "Log Wipe cuts Interception gain when your own hacks fail.",
      "Zombie Proxies cuts Interception gain when your AI Agents fail.",
      "Lay Low shortens the Interception cool down window.",
      "Burner Identity lowers Interception after a police raid.",
    ],
  },
  syndicatecoordinator: {
    id: "syndicatecoordinator",
    subtitle: "Hacker crews, vault, and group attacks.",
    about: [
      "Syndicate Coordinator is for hacker crews.",
      "You can found a syndicate or ask to join one.",
      "A syndicate has a shared vault, group attacks, crew upgrades, and chat.",
    ],
    whenYouUse: [
      "Found a syndicate, or search and send a join request.",
      "The leader and the Vice accept or refuse requests.",
      "Plan a group attack on a company or a nation. Several members fill the slots.",
      "When the attack runs, loot goes to the crew vault if it succeeds.",
      "Use Cipher chat to talk with the crew.",
    ],
  },
  missions: {
    id: "missions",
    subtitle: "Daily, weekly, and secret jobs.",
    about: [
      "Missions gives you jobs after the tutorial.",
      "There is one daily job and one weekly job.",
      "Secret jobs also appear from time to time.",
    ],
    whenYouUse: [
      "Open Missions and read the current jobs.",
      "Do the work the job asks for, such as a steal or a scam.",
      "When the job is done, take the reward.",
      "Gambero opens this app when the tutorial ends. Until then it stays locked in the Store.",
    ],
  },
  mail: {
    id: "mail",
    subtitle: "Write to other players.",
    about: [
      "Mail is your mailbox.",
      "You can write to other players.",
      "You can attach money, data, cards, or a virus.",
    ],
    whenYouUse: [
      "Open Inbox and tap a letter to read it.",
      "Download what was attached when you are ready.",
      "Use Compose to write a new letter. Suggestions appear as you type a name.",
      "You can reply from a letter you opened.",
    ],
  },
  virus: {
    id: "virus",
    subtitle: "Craft viruses and send them on.",
    about: [
      "Virus is a workshop for harmful programs.",
      "You craft a virus, wait while it builds, and can camouflage it.",
      "A camouflaged virus looks like a gift. If someone else downloads it, they get the virus.",
    ],
    whenYouUse: [
      "Start a craft and wait. Crafting appears only while a virus is building.",
      "When it is ready, you can camouflage it or keep it plain.",
      "Send a virus by Mail.",
      "Sell a ready virus that is not camouflaged on BigBlackMarket.",
    ],
  },
  antivirus: {
    id: "antivirus",
    subtitle: "Scan for viruses and remove them.",
    about: [
      "Antivirus scans your system for viruses.",
      "A scan takes time.",
      "If it finds viruses, you choose which ones to remove.",
    ],
    whenYouUse: [
      "Start a scan and wait until it finishes.",
      "Read the list of viruses it found.",
      "Remove a virus if you want it gone. Removal costs money.",
      "A scan also costs money.",
    ],
  },
};

export const STORE_PAGE_COPY_LIST: StorePageCopy[] = STORE_CATALOG_IDS.map(
  (id) => STORE_PAGE_COPY[id],
);

export function storePageShotPaths(id: StoreCatalogId): readonly string[] {
  return [`/store-shots/${id}-1.webp`, `/store-shots/${id}-2.webp`];
}
