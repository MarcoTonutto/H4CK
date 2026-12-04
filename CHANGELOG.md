# Changelog

All notable changes to H4CK / Future Hackers are documented here.
Format: version → date (UTC). Alpha builds are pre-releases.

## [0.1.0-alpha.1] — 2026-12-04

Checkpoint after the **economy FINAL (no leveling)** package and related balance work since `v0.1.0-alpha` (2026-12-01).

### Economy FINAL (#96)

- **Store unlock prices:** ServerHub 500 · GlobalNews23 1 000 · AI Agents **15 000** · B.I.T.C.H. **50 000** · BigBlackMarket **100 000** · Entrepeniour **2 000 000**
- **ServerHub curves:** first combat upgrade base **2200**; CPU/Firewall cost ×**1.82**/level; Bandwidth ×**1.50**/level (Disk curve unchanged)
- **WorkWorkWork NPC salaries (Marco):** Influencer **330** · Software Engineer **420** · Network Technician **470** · Accountant **390** · Crypto Lover **500** / day
- **AI Agents:** buy cost **15k × 5^(n−1)**; steal yield decay **0.22** per extra agent; prepaid runs **16k→480k** (~16k/day, 24h tick)
- **Sinks:** daily server upkeep `floor(45 × 1.2^avgCombatLevel)`; scam softcap **5 000**/hit; BigBlackMarket **2%+2%** fees; Entrepeniour seat upkeep / extract rules as in README
- Explicitly **out of scope** for this checkpoint: steal diminishing returns, returner / catch-up, wealth tax, base passive income

### Notable since previous alpha tag

- Steal success floor **50%**; Bandwidth growth tuned (#95)
- Scam payout scales with packets held on target; consume on success (#94)
- Flat steal yield **10–20**; NPC sale **100×qty** (#93)
- Disinfo MVP (H4CK + AI Agents) + duration aligned to scam-on-state (#89–#90)
- GlobalNews23 modern nations atlas; AI Agents history / lane polish; Work employee desk; OS wallpaper updates

### Versioning

- Introduces numbered alpha pre-releases (`0.1.0-alpha.N`)
- Pre-bump tip (economy FINAL on main) tagged **`v0.1.0-alpha.0`**
- Prior unnumbered tag **`v0.1.0-alpha`** remains the 2026-12-01 checkpoint

## [0.1.0-alpha] — 2026-12-01

Initial tagged alpha checkpoint (`v0.1.0-alpha`): Gambero onboarding, icons/loaders, offline notifications, and related OS polish through PR #26.
