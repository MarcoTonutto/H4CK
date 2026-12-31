/**
 * Store product pages: what each catalog app does, plus screenshot files.
 * Prices stay on STORE_CATALOG. Copy here is player-facing English.
 */

import {
  AMARKET_SHOP_WEEK_CARD_COUNT,
  AMARKET_SHOP_WEEK_COMPONENT_COUNT,
  AMARKET_SHOP_WEEK_VIRUS_COUNT,
} from "./amarket.js";
import { CASYNO_MAX_BET, CASYNO_MIN_BET } from "./casyno.js";
import { formatMoney } from "./format-number.js";
import {
  MISSIONS_DAILY_BONUS_PACK,
  MISSIONS_DAILY_COUNT,
  MISSIONS_WEEKLY_BONUS_PACK,
  MISSIONS_WEEKLY_COUNT,
  missionsPackLabel,
} from "./missions.js";
import type { StoreCatalogId } from "./store.js";

export interface StoreAppScreenshot {
  src: string;
  alt: string;
}

export interface StoreAppPage {
  id: StoreCatalogId;
  subtitle: string;
  about: readonly string[];
  screenshots: readonly StoreAppScreenshot[];
}

function shot(file: string, alt: string): StoreAppScreenshot {
  return { src: `/store/screenshots/${file}`, alt };
}

export const STORE_APP_PAGES: Record<StoreCatalogId, StoreAppPage> = {
  moneybank: {
    id: "moneybank",
    subtitle: "Balance, chart, and every payment",
    about: [
      "MoneyBank shows how much money you have right now. The top of the page is the balance. Under that you get a chart of recent movement and a list of each payment.",
      "Pay, Store purchases, sales, and other money changes land here with the amount and the reason. You do not send money from this app. Use Mail when you want to send money to another player.",
    ],
    screenshots: [
      shot("moneybank.webp", "MoneyBank balance, chart, and recent payments"),
    ],
  },
  workworkwork: {
    id: "workworkwork",
    subtitle: "Daily jobs and company work",
    about: [
      "WorkWorkWork is the job board. Pick one public job, such as Software Engineer or Accountant, and get paid each game day when you sign in.",
      "You can also search player companies and apply. If a company hires you, that desk replaces the public job. You cannot hold both at once. If you own a company, you run it in Entrepeniour, and this board is only for finding work or staff.",
    ],
    screenshots: [
      shot("workworkwork.webp", "WorkWorkWork job listings and daily pay"),
    ],
  },
  h4ck: {
    id: "h4ck",
    subtitle: "Pick a target, then run a hack",
    about: [
      "H4CK starts with a target. Search a person, a company, or a nation, then choose the job. Steal copies data. Scam spends data you already hold on that target to take money. Other jobs include Spy, Hidden Port, Sabotage, and Counter-hack. Nation Disinformation, Block Services, and Electoral Interference run in FakeNewser.",
      "A job takes time. You can stop a running manual hack and get the start costs back. History lists hacks that already finished, including jobs from DataCrawlers. Sell stolen data in BigBlackMarket.",
    ],
    screenshots: [
      shot("h4ck.webp", "H4CK new operation with a searched target"),
      shot("h4ck-history.webp", "H4CK History with finished hacks"),
    ],
  },
  serverhub: {
    id: "serverhub",
    subtitle: "Your server, Disk, and Backup",
    about: [
      "ServerHub is the machine you run. Buy the first server, then raise Disk, CPU, Bandwidth, Firewall, and Data Yield.",
      "Disk is how much data you can hold. CPU is hack power. Bandwidth is hack speed. Firewall is defense. Data Yield is how much a steal brings. Backup copies data so police cannot take that copy. The server also charges a daily fee at midnight. From level 10, each upgrade also uses one matching server part from BigBlackMarket inventory.",
    ],
    screenshots: [
      shot("serverhub.webp", "ServerHub Disk meter and upgrade list"),
    ],
  },
  bitch: {
    id: "bitch",
    subtitle: "Find and remove copies of your data",
    about: [
      "B.I.T.C.H. scans for people who still hold copies of your data. The holder list shows who has those copies and how many.",
      "You can delete copies from that list. Continuous delete runs for the hours you pay in advance. Stopping early does not return the money. Each upgrade makes continuous delete faster and raises the hourly price.",
    ],
    screenshots: [
      shot("bitch.webp", "B.I.T.C.H. holder counts and scan panel"),
    ],
  },
  aiagents: {
    id: "aiagents",
    subtitle: "Crawlers that steal while you work",
    about: [
      "DataCrawlers steal data while you do other work. The first crawler comes with the app. Later crawlers cost more.",
      "Pay in advance for the days you want a crawler to work. A crawler run needs a server. A crawler always steals from easy targets. You cannot pick the job or the risk. Each crawler starts at Data Yield level 1. You can raise that crawler's Data Yield up to level 20, even without a server. ServerHub Data Yield does not change crawler loot. Crawlers skip you, your company, and players who still have the new player shield. Alerts for a crawler start off. You can turn them on for that crawler.",
    ],
    screenshots: [
      shot("aiagents.webp", "DataCrawlers idle crawler ready to start a run"),
    ],
  },
  bigblackmarket: {
    id: "bigblackmarket",
    subtitle: "Market and inventory for data, cards, packs, parts, and viruses",
    about: [
      "BigBlackMarket is the market and the inventory. Store lists player data, cards, packs, server parts, and viruses together. Inventory holds what you already have. Cards and the Binder sit here too. Game cards and new parts are sold in Amarket.",
      "Open a row in Inventory to sell. A pack can also be opened there. Data can go to the game buyer or onto a player listing. A virus can be listed only when it is ready and not camouflaged. Bounty is a buy order: you lock the money until someone fills it.",
    ],
    screenshots: [
      shot(
        "bigblackmarket.webp",
        "BigBlackMarket Store with a data dossier and a virus USB stick",
      ),
      shot(
        "bigblackmarket-inventory.webp",
        "BigBlackMarket Inventory with data dossiers, colored virus USB sticks, cards, and Binder",
      ),
    ],
  },
  entrepeniour: {
    id: "entrepeniour",
    subtitle: "Start a company and run the team",
    about: [
      "Entrepeniour is where you found a company. Founding is free. The paid part is this app. Pick a name, a product, and a home nation.",
      "After the company exists you hire, set pay, open extra seats, and watch cash. Workers are paid at midnight. If cash cannot cover everyone, nobody is paid that day. When the company is old enough and has enough cash, you can put shares on Stock&Tonic.",
    ],
    screenshots: [
      shot("entrepeniour.webp", "Entrepeniour company overview and cash"),
    ],
  },
  globalnews23: {
    id: "globalnews23",
    subtitle: "Headlines, the world map, and the nation list",
    about: [
      "GlobalNews23 is a news desk you can read. Headlines collect notes about alliances and the day. Map opens the world atlas. Nations opens the country list.",
      "Map colors follow what each nation likes and which nations share an alliance. Open a nation from the list to read every product taste, a short history, and the live allies, friends, and enemies. This app does not change those likes. Disinformation in FakeNewser is the job that nudges a nation.",
    ],
    screenshots: [
      shot("globalnews23.webp", "GlobalNews23 Headlines and a sponsored banner"),
      shot("globalnews23-nations.webp", "GlobalNews23 Nations map in Politics view"),
    ],
  },
  figa: {
    id: "figa",
    subtitle: "One button fights and the board",
    about: [
      "F.I.G.A. is a fight with one button. The round starts with 3, 2, 1, GO. If you do not tap, you guard. If you tap, you strike, then you are open for a moment. If the other fighter blocks you twice in a row, the guard breaks.",
      "Win fights to climb levels and add score. Your best score stays on the board. When first place changes, the new first place is paid a prize.",
    ],
    screenshots: [
      shot("figa.webp", "F.I.G.A. hub with Fight button and leaderboard"),
    ],
  },
  stockandtonic: {
    id: "stockandtonic",
    subtitle: "Buy and sell company shares",
    about: [
      "Stock&Tonic lists shares in world companies and in player companies that have gone on the market. Open a company to see the price, the chart, and the trade buttons.",
      "Buying and selling both take a fee. Portfolio shows what you hold. Archive keeps price and dividend history after a company leaves the market.",
    ],
    screenshots: [
      shot("stockandtonic.webp", "Stock&Tonic Market list of world companies"),
      shot("stockandtonic-portfolio.webp", "Stock&Tonic Portfolio with shares held"),
    ],
  },
  deaddropdonut: {
    id: "deaddropdonut",
    subtitle: "Cover programs for quieter hacks",
    about: [
      "Dead Drop Donut sells four cover programs: Log Wipe, Zombie Proxies, Lay Low, and Burner Identity. Each program has five levels.",
      "Log Wipe cuts Interception when your own hacks fail. Zombie Proxies does the same for DataCrawlers. Lay Low shortens the cool-down. Burner Identity lowers Interception after a police raid. Bought levels stay even if you remove the app. You need the app installed to buy more.",
    ],
    screenshots: [
      shot("deaddropdonut.webp", "Dead Drop Donut Cover tab with Log Wipe"),
      shot("deaddropdonut-status.webp", "Dead Drop Donut Status tab and Interception"),
    ],
  },
  syndicatecoordinator: {
    id: "syndicatecoordinator",
    subtitle: "Crews, a shared vault, and group attacks",
    about: [
      "Syndicate Coordinator is for hacker crews. Search a syndicate and ask to join, or pay from your wallet to start one. After you leave or get kicked, you wait before you can join again.",
      "Inside a crew you share a vault, take seats on group attacks, buy crew upgrades, and talk in Cipher chat. Cipher opens from the top bar while you are in a crew.",
    ],
    screenshots: [
      shot(
        "syndicatecoordinator.webp",
        "Syndicate Coordinator seal board and roster",
      ),
    ],
  },
  missions: {
    id: "missions",
    subtitle: "Daily and weekly jobs",
    about: [
      "Missions gives you jobs after Gambero finishes the tutorial. Until then the Store keeps this app closed.",
      `When it is open you get ${MISSIONS_DAILY_COUNT} daily jobs and ${MISSIONS_WEEKLY_COUNT} weekly jobs, on two pages. A job tells you the target and the hack to run. Open H4CK from the card when you are ready. Nation Disinformation, Block Services, and Electoral Interference are assigned only if FakeNewser is already installed, and those cards open FakeNewser. Pay arrives when the job is done.`,
      `Finish all ${MISSIONS_DAILY_COUNT} daily jobs to earn a ${missionsPackLabel(MISSIONS_DAILY_BONUS_PACK)} of cards. Finish all ${MISSIONS_WEEKLY_COUNT} weekly jobs to earn a ${missionsPackLabel(MISSIONS_WEEKLY_BONUS_PACK)}.`,
    ],
    screenshots: [
      shot("missions.webp", "Missions daily page with three jobs"),
    ],
  },
  mail: {
    id: "mail",
    subtitle: "Letters, money, data, cards, packs, parts, and viruses",
    about: [
      "Mail is a mailbox. Inbox holds letters until you open them. Compose writes a new letter to another player by UserFaces name.",
      "A letter needs a title. You can attach money, data, a card, a pack, a server part, or a virus. Open Inventory from Compose to choose those objects. In that window you see whether a chosen copy of a card, data, pack, or part has a virus. The other player cannot see the virus before downloading. Those things stay on the letter until the other player downloads them. From an open letter you can reply.",
    ],
    screenshots: [
      shot("mail.webp", "Mail Inbox with an unread letter"),
      shot("mail-compose.webp", "Mail Compose with title, message, and attachments"),
    ],
  },
  virus: {
    id: "virus",
    subtitle: "Build a payload and disguise it",
    about: [
      "Virus is the bench where you make a payload. Create spends data and waits while the virus builds. If a virus is building, Crafting is the first tab and shows the time left.",
      "Camouflage uses up a ready virus and infects the data you chose, one card, one pack, or one server part. You can see the infected mark on your groups. Other players cannot see those inventory marks. When you list a card or data on BigBlackMarket, only you can see whether it has a virus attached. Infections lists who is carrying a virus. You sell a virus only in BigBlackMarket, and only when it is ready and not camouflaged.",
    ],
    screenshots: [
      shot("virus.webp", "Virus Create tab with the five payload types"),
      shot("virus-camouflage.webp", "Virus Camouflage tab for a ready payload"),
    ],
  },
  antivirus: {
    id: "antivirus",
    subtitle: "Scan the system and remove viruses",
    about: [
      "Antivirus scans your system. A scan has a price and takes time. When the scan finishes, Findings lists what it found. If you start another scan, the last findings stay on screen until the new scan finishes.",
      "You choose which virus to remove. Removing one virus costs the same as a scan. Use this app when you think a letter or a trade left a virus on your machine.",
    ],
    screenshots: [
      shot("antivirus.webp", "Antivirus scan panel and empty findings"),
    ],
  },
  fakenewser: {
    id: "fakenewser",
    subtitle: "World command for nation jobs",
    about: [
      "FakeNewser is the world command board for nation jobs that used to sit in H4CK. Pick a nation, then Disinformation, Block Services, or Electoral Interference. Costs, times, and results stay the same as before.",
      "Disinformation needs a product and a push up or down. Block Services and Electoral Interference cost money when you start. You can stop a running job and get the start costs back.",
    ],
    screenshots: [
      shot("fakenewser.webp", "FakeNewser world command board with the three nation jobs"),
    ],
  },
  aihelpers: {
    id: "aihelpers",
    subtitle: "Helpers that repeat one hack on one target",
    about: [
      "AIHelpers buy helpers that keep hitting one target with one hack while you do other work. The first helper comes with the app. Later helpers cost more. Each helper is separate from your DataCrawlers.",
      "Pick a target and a hack that fits that target. Hidden Port is not on this list. A run needs a server and H4CK or FakeNewser, matching the hack. Pay for 1 to 30 days. After each attack ends, the helper waits its pause, then tries again. Stop does not refund. Change the target, the hack, or an upgrade only while the helper is idle.",
    ],
    screenshots: [
      shot("aihelpers.webp", "AIHelpers idle helper with target, hack, pause, and upgrades"),
    ],
  },
  casyno: {
    id: "casyno",
    subtitle: "Slot machine with a shared jackpot",
    about: [
      `Casyno is a three reel slot machine. Choose any whole bet from ${formatMoney(CASYNO_MIN_BET)} to ${formatMoney(CASYNO_MAX_BET)} and spin. Wins go from small and frequent to large and rare. On average the machine pays back less than you bet.`,
      "Part of every bet goes into one jackpot shared by all players. Every spin has the same chance to win it, whatever the bet. The winner takes the whole jackpot, and everyone can read the name in Casyno and in GlobalNews23. You can download Casyno after the tutorial.",
    ],
    screenshots: [
      shot("casyno.webp", "Casyno slot machine with the jackpot, reels, and bet controls"),
    ],
  },
  amarket: {
    id: "amarket",
    subtitle: "Daily shop for cards, parts, and viruses",
    about: [
      `Amarket is a free daily shop. Each game day it puts ${AMARKET_SHOP_WEEK_CARD_COUNT} cards, ${AMARKET_SHOP_WEEK_COMPONENT_COUNT} ServerHub parts, and ${AMARKET_SHOP_WEEK_VIRUS_COUNT} virus types on sale. Each slot first picks a band, then one remaining item in that band. Stock is shared by every player and restocks every game day, with no player-count gate. The first buyer takes the piece.`,
      "Cards, parts, and viruses you buy land in BigBlackMarket. You need that app installed to keep them. Packs from Missions stay in Inventory until you open them.",
    ],
    screenshots: [
      shot("amarket.webp", "Amarket daily shop with cards, parts, and viruses"),
    ],
  },
};

export const STORE_APP_PAGE_LIST: StoreAppPage[] = (
  Object.keys(STORE_APP_PAGES) as StoreCatalogId[]
).map((id) => STORE_APP_PAGES[id]);
