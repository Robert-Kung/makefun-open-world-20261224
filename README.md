# EMBER DRIFT — Sky-Lantern Wind Layers over a Golden-Hour Mountain Coast

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/Robert-Kung/makefun-open-world-20261224/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/Robert-Kung/makefun-open-world-20261224/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original offline 3D open-world browser game built for [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000).

## Gameplay

Carry the sacred hearth ember to the Offshore Cape Lighthouse before sunset:

- **Sky-Lantern Wind-Layer Flight**: Heat the burner (`W` / `Space`) to climb or vent (`S` / `Shift`) to descend into three distinct altitude wind highways (**Sea Breeze**, **Valley Wind**, **Ridge Monsoon**).
- **Seamless On-Foot Exploration**: Touch down on beaches, terraced cliff plazas, or salt-pan dikes and press `F` to moor the lantern and explore on foot (`WASD` + `Space`).
- **Five World-Reshaping Hearths**: Ignite (`E`) the Tea Kiln in **Stairlight Town**, the brazier on **Red-Arch Viaduct**, the stove in **Mirror Salt Pans**, the Tea Ridge Brazier in the **Jade Pavilion** (it pulls the winding Ridge Monsoon straight) or the **Tidewatch Islet** beacon (it raises a golden updraft mid-bay). Each one shifts the wind toward the **Cape Lighthouse**.
- **Twelve Survey Stones**: Read them on foot to ink each stretch of wind road on your chart.
- **A Living Coast**: A little train steams over the viaduct, egrets fly the wind roads, and kites, boats and chimney smoke all answer to the same wind.
- **1:1 Topographic Sea Chart**: Press `M` to open **The Ember Coast** contour chart (generated from the exact same heightfield as the 3D world) and click anywhere to set a waypoint.

## Run Locally

```bash
# Serve game/ locally in desktop Chrome (offline, zero network requests)
python3 -m http.server 8080 --directory game

# Produce deterministic /output bundle & dossier.json
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
