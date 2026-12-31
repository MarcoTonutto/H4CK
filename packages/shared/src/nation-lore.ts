/**
 * Desk copy for the 23 nations: short description, longer history, emblem hint.
 * English UI. Invented, tied to the seed industries and companies.
 */

import type { WorldNationId } from "./world.js";

export interface NationLore {
  description: string;
  history: string;
}

export const NATION_LORE: Record<WorldNationId, NationLore> = {
  golia: {
    description:
      "Golia keeps its money in fuel, guns, and plate steel. Karnavex Arms Group sells to the state first and to anyone the foundry towns will still stamp a crate for. The river yards run hot through winter, and the border posts facing Domoria stay manned even in a quiet year.",
    history:
      "Three hill towns on the Karnath shelf shared one arsenal after the ore fights of the last century. The rail line to the coast came later, once Goro and Tuscaria put their names on the foundry papers. Homiria's split left Golia buying northern steel and ignoring southern hotels. Domoria still argues the old ridge line, and the argument has never quite gone to court.",
  },
  braka: {
    description:
      "Braka lives off contractors, light guns, and mill towns that never learned a second trade. Veldrik Security Works hires out crews to Golia and to Northern Homiria when those capitals want a job done without their own colors on the truck. Shops close early. The barracks do not.",
    history:
      "The country began as a string of company forts along the western roads. When the shelf towns needed guards more than clerks, Braka sold them men who already knew the passes. A cultural spat with Southern Homiria still fills the cheaper papers. Domo and Amyriad get little more than a nod at customs.",
  },
  domo: {
    description:
      "Domo is a small civic republic of housing blocks, public clinics, and city software that CivicNet Domo keeps patched on a municipal budget. People here like a quiet street more than a parade. The harbor is modest, and so is the army.",
    history:
      "Domo grew from a river market that refused a crown and wrote its own town charter instead. Later it tied its schools and clinics to Paraten grain credit, then drifted toward neighbors who liked software and recycling more than foundries. Formal letters still go to Berendir. Membership never followed.",
  },
  goro: {
    description:
      "The Union of the States of Goro sells oil, gas, hulls, and the ships that carry them. GoroEnergo Export signs the long contracts. Inland, the member states still argue over pipeline tolls, then vote as one when a foreign navy asks for a berth.",
    history:
      "Goro was a league of port states that pooled their fleets after a winter of empty bunkers. Energy money paid for the yards, the yards paid for the fleet, and the fleet kept the lanes open for Tuscar plate and Golia crates. Berendir still treats Goro as a rival with better lawyers. Domoria hears from Goro whenever a new field is rumored under the eastern hills.",
  },
  tuscaria: {
    description:
      "The Alliance of Tuscaria is mills, mines, and the roads that haul ore to Braka and Porran. Tuscar Heavy Foundries owns the loudest plants. The alliance council sits in a brick hall that still smells of coal even after the new filters went in.",
    history:
      "Tuscaria formed when five mining cantons agreed to share a customs house and a cannon foundry. The compact with Goro and Golia came after a decade of selling them plate at a loss just to keep the furnaces lit. Samassa still complains about Tuscar cargo clogging the southern roads. Unidas writes angry notes about the same trucks.",
  },
  homiria_nord: {
    description:
      "Northern Homiria is steel towns, coal smoke, and a war ministry that still prints maps of the old united country. Nordforge Steel Concern fills state orders first. The southern border is a line of watchtowers and loudspeakers.",
    history:
      "When Homiria broke, the north kept the mills and the draft. Goro, Golia, and Braka sent fuel and spare parts through the lean years. A narrow ore deal with Zaniry still runs, cash only, no speeches. Southern radio is treated as enemy weather.",
  },
  homiria_sud: {
    description:
      "Southern Homiria sells sun, rooms, and light factories. Sunveil Hospitality Group books the coast hotels. The ports take consumer goods that the north would call soft, and the cafes stay open later than any Karnath mill town would allow.",
    history:
      "The south kept the beaches and the universities when the country split. Hotel loans arrived from Berendir banks, without a flag on the mast. Lowe and Amaran still send quiet grants. Braka is spoken of as a rude neighbor, and the northern radio is switched off in most kitchens.",
  },
  amaran: {
    description:
      "Amaran is clinics, classrooms, and small wind fields. Heliora Ethica Labs tests cheap medicines and publishes the results. Visitors notice the bicycle lanes before they notice any ministry.",
    history:
      "Amaran started as a hospital town with a printing press. It stayed small on purpose. Paraten grain and Domo software kept the lights on. The speeches against Golia and Northern Homiria are old, and they still draw a crowd on market day.",
  },
  lowe: {
    description:
      "Lowe is a ledger town: green patents, clinic shares, and funds that Verdant Ledger Partners steers toward Southern Homiria. The streets are tidy. The arguments are about interest rates.",
    history:
      "Lowe made its name insuring river barges, then moved into research money when the barges got cheaper. Berendir banks like the paperwork. Goro and Weren dislike the climate filings. The town still rings a noon bell that nobody under forty can explain.",
  },
  soveriti: {
    description:
      "Soveriti farms the old way, sells feast food, and fills the calendar with pilgrim seasons. Sanctara Harvest Co-op runs the granaries. Foreign uniforms are rare, and foreign banks are rarer.",
    history:
      "The high valleys kept their own saints and their own weights after the lowland crowns came and went. A thin treaty with Malla covers the pilgrim roads and little else. Berendir and Goro both asked for a listening post. Both were told the inns were full.",
  },
  malla: {
    description:
      "The Kingdom of Malla lives on hotels, jewelers, and the kind of dinner that needs a reservation. Maison Mallaré sets the tone. The court still opens the season with a harbor race that tourists film and locals bet on.",
    history:
      "Malla was a string of spa towns under one crown that learned to tax pleasure instead of ore. Paraten grain fed the kitchens. Soveriti pilgrims and Jota boat parties filled the cheaper rooms. Unidas still gets a trade desk, carefully worded.",
  },
  parateni: {
    description:
      "The Union of the Parateni Kingdoms grows food, spins turbines, and ships both on green freight. Paraten Greenways is the name on the crates. The union parliament meets in a hall built from river timber, not marble.",
    history:
      "The kingdoms pooled harvests after a flood year that emptied three valleys. Later they refused Goro and Golia arms contracts in public and kept Berendir at a polite distance. Amaran and Lasty still get seed credit. Domoria is treated as a grain rival, not a friend.",
  },
  berendir: {
    description:
      "The United States of Berendir runs on software, banks, private intelligence, and newsrooms that other capitals quote. Aetherion Systems sits behind a lot of those contracts. The capital smells of coffee and printer heat.",
    history:
      "Berendir began as a coastal republic that sold charts, then sold code. Unidas and Samassa grew up in the same weather of open harbors. Goro and Tuscaria remain the old argument. Homiria's south and Boloenta still get dinner invitations that stop short of a treaty.",
  },
  samassa: {
    description:
      "Samassa is cranes, insurance slips, and pilots who know every sandbar. Tidegate Maritime writes the policies. The night shift on the quay is louder than the day shift in the ministries.",
    history:
      "Samassa started as a free port with a harsh pilot guild. Berth papers with Boloenta came after the guild realized flags mattered less than a clear channel. Weren tankers still crowd the water and the two sides still file protests. Boloenta is a partner with a jealous streak.",
  },
  unidas: {
    description:
      "Unidas writes the rule books that shops and hotels pretend they invented. Unidas Retail Standards stamps the labels. Tour buses and customs forms share the same avenues.",
    history:
      "The country grew from a customs union of market towns that got tired of three sets of weights. A careful trade desk with Malla followed the paperwork. Boloenta undercuts the fees and Unidas never forgets it. Golia is discussed as a problem for other people's lawyers.",
  },
  domoria: {
    description:
      "Domoria sits on rare ore and mixed power plants. Deepvein Commodities sells to whoever pays on time. The capital is brighter than the mining provinces, and both know it.",
    history:
      "Domoria stayed out of the big clubs because every club wanted a different piece of the hills. Goro asked for fuel deals. Berendir asked for standards. Golia still claims a ridge that Domoria fences every spring. The harvest fight with the Parateni is quieter and older.",
  },
  boloenta: {
    description:
      "Boloenta is a trade desk with a skyline. Clearspan Trade Bank clears cargo that never touches a Boloenta warehouse. The coffee houses fill with brokers who speak four languages and trust none of them.",
    history:
      "The city minted its own notes when two empires could not agree on a toll. Later it learned to sell Weren fuel without joining Weren's friends. Unidas calls the fee schedule unfair. Samassa calls the same schedule useful. Both still clear through Clearspan.",
  },
  weren: {
    description:
      "Weren pumps gas and oil and runs the pipes that carry them. Pipehold Energy is the company on the tank farms. The towns smell of solvent, and the union halls still fill on payday.",
    history:
      "Weren was pasture until the first well came in wet. Goro bought the early output. Boloenta bought the rest when the price was right. Samassa hates the tanker queues. Lowe hates the climate reports. Weren keeps drilling.",
  },
  jota: {
    description:
      "Jota is islands, nets, and guest houses that close when the swell is wrong. Coralreach Fisheries owns the long boats. The council meets in a school hall and adjourns if the ferry is late.",
    history:
      "The islands stayed independent by being expensive to occupy and cheap to visit. A tourism paper with Malla still brings summer money. Goro and Berendir both asked for a base. Both were offered a fishing license instead.",
  },
  zaniry: {
    description:
      "Zaniry is state mines, party papers, and cooperative canteens. People's Ore Collective runs the pits. Foreign radio is jammed more often than it is translated.",
    history:
      "The revolution kept the old mine names and painted the gates red. A cash ore deal with Northern Homiria still moves trucks at night. Berendir and Unidas are denounced on feast days. Amaran gets a rare, stiff visit.",
  },
  amyriad: {
    description:
      "Amyriad sells songs, posters, and the software that spreads them. Signalweave Studio is the loudest house. The night trams run late because the clubs do.",
    history:
      "Amyriad was a print quarter that learned to rent cameras, then servers. Berendir and Unidas booked the films. Lowe and Amaran liked the pamphlets. Northern Homiria and Golia get unkind sketches, which the studios reprint whenever a tour needs a poster.",
  },
  lasty: {
    description:
      "Lasty is hill farms, smokehouses, and crates too small for a Unidas chain store. Hillcroft Niche Foods packs the jars by hand. The bus to the next town runs twice a day if the road is dry.",
    history:
      "Lasty kept its cheeses when the valleys below switched to bulk grain. Paraten credit paid for the cold store. Domo still buys the winter apples. Golia salesmen are offered tea and a polite no.",
  },
  porran: {
    description:
      "Porran is a border strip of pits, light guns, and contract guards. Frontier Korr Security staffs the posts. The towns are small, the fences are new, and the nights are quiet until they are not.",
    history:
      "Porran was a mining march that Tuscaria armed so Braka would not have to. The same contractors still rotate through the posts. Southern Homiria and Amaran are listed as trouble in the briefing books. Treaties beyond the shelf are thin on purpose.",
  },
};

export function nationLore(id: WorldNationId): NationLore {
  return NATION_LORE[id];
}
