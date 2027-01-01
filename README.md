# ReguFlow: one factory's waste, another's raw material

**[Try it live](https://reguflow.onrender.com)** (free server: the first visit after a quiet spell can take about a minute). Demo data only.

[![Tests](https://github.com/sps-exe/ReguFlow/actions/workflows/test.yml/badge.svg)](https://github.com/sps-exe/ReguFlow/actions/workflows/test.yml)

A steel plant pays to dump slag. A cement plant nearby pays to buy the same kind of material. **ReguFlow finds that pair**, ranks it by how good the fit is, and tracks the deal from offer to delivery, with the estimated CO₂ it saves.

![A scroll story: a truck takes slag from a steel plant to a cement plant.](docs/story.png)

> This is a student demo. The offers, prices and records in it are made up, and the companies named are not connected with it. Its transfer summary is a sample, not an official document.

## Who it is for

Plant and purchase managers. One has a byproduct that costs money to dump. Another is buying new material that the first one's leftover could replace.

## What you can do

1. **Find a partner.** Red cards have material, blue cards need it. Add your own if it is not there.
2. **See who fits.** Only the same material, from another company. The score is material (40%), distance (35%) and amount (25%).
3. **Move the deal.** Agree the price, send the truck, confirm it arrived.
4. **See what was saved:** material kept out of dumps, CO₂, water and money, with the figures used to estimate them.

![Cards showing who has material and who needs it.](docs/marketplace.png)

![A match: a cement plant 49 km away, 94% fit.](docs/matches.png)

## Run it

You need Node 24 or newer.

```bash
git clone https://github.com/sps-exe/ReguFlow.git
cd ReguFlow
npm install --prefix server
npm start
```

Open <http://localhost:5001>. No database is needed: without a `MONGODB_URI` it uses demo data held in memory.

```bash
npm test                      # matching, distance and data rules
npm test --prefix server      # deals and impact figures
```

## Built with

Node.js and Express for the server, a page written in plain HTML, CSS and JavaScript (no framework), and optional MongoDB. The matching and distance core uses only Node's standard library. The database coursework (normalisation, schema, queries and timings in PostgreSQL) is in [`dbms/`](dbms/).

## Team

A four-person university project (Team T0010). This is my copy, with fixes made after the team version.

| Member | Role |
|---|---|
| Arnav Gupta ([@WhiteShadow005](https://github.com/WhiteShadow005)), group lead | Architecture and core platform |
| Ashwin Maurya ([@ashwincraft80](https://github.com/ashwincraft80)) | Logistics, deal steps and impact engine |
| **Shaurya Pratap Singh ([@sps-exe](https://github.com/sps-exe))** | Geolocation and spatial indexing |
| Yashvardhan Mundhra | ESG analytics and impact accounting |

The commit history shows who wrote what. [Team repository](https://github.com/WhiteShadow005/Project_ReguFlow_AP_2026).

---

# Technical notes from the team

## 4. Member 1 Backend Core Services & Matchmaking Gateway

As specified for Member 1, the core backend implements four foundational services:

### 4.1 Domain Models & Schemas
- **Organizations**: Industrial enterprises categorized by industry sector (Chemicals, Metallurgy, Cement, Power, Textiles) with CIN, GSTIN, and validated ESG rating ($0-100$).
- **Facilities**: Physical production sites with WGS84 decimal coordinates (`latitude`, `longitude`), corridor assignment, and environmental clearance status.
- **Material Catalog**: Standardized byproduct taxonomy mapping physical states (`SOLID`, `LIQUID`, `GAS`, `SLURRY`), UN hazard classifications, and baseline embodied carbon offset coefficients ($\text{kg } CO_2e / \text{ton}$).
- **Byproduct Supply Listings**: Real-time batch listings with purity percentages, minimum order quantities (MOQ), unit pricing, and chemical composition profiles.
- **Demand Requirements**: Offtake tenders specifying acceptable purity ranges, quantity requirements, and maximum allowable logistics radii.
- **Matches & Exchanges**: Proposed and accepted matchmaking pairings with contractual unit prices, Incoterms, and settlement status.
- **Sustainability Metrics**: Computed life-cycle impact records ($CO_2e$ avoided, landfill mass diverted, and Material Circularity Indicator).

### 4.2 Algorithmic Matchmaking Engine
The matching engine ranks candidate byproduct listings against demand requirements using a multi-attribute weighted scoring algorithm:

$$\text{NetScore} = w_m \cdot S_{\text{mat}} + w_q \cdot S_{\text{qty}} + w_d \cdot S_{\text{dist}} + w_e \cdot S_{\text{esg}}$$

Where:
1. **Material Compatibility ($S_{\text{mat}}$)**: Enforces physical state parity, hazard tier admissibility, and purity satisfaction. If minimum purity is not met or physical states conflict, $S_{\text{mat}} = 0$ (hard prune).
2. **Quantity Satisfaction ($S_{\text{qty}}$)**: A non-linear power curve modeling fulfillment capacity:
   $$S_{\text{qty}} = \min\left(1.0, \left(\frac{Q_{\text{supply}}}{Q_{\text{demand}}}\right)^{0.8}\right)$$
3. **Logistics Proximity Decay ($S_{\text{dist}}$)**: An exponential distance decay function that penalizes long-haul transport emissions:
   $$S_{\text{dist}} = \max\left(0, \exp\left(-\frac{d}{d_0}\right)\right) \quad \text{where } d_0 = 300\text{ km}$$
4. **ESG & Reliability Composite ($S_{\text{esg}}$)**: Weighted harmonic mean of counter-party corporate ESG ratings and transaction completion track records.

### 4.3 Geolocation & Logistics Service
- **WGS84 Great-Circle Haversine Formula**:
  $$a = \sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)$$
  $$d = 2 R \cdot \operatorname{atan2}\left(\sqrt{a}, \sqrt{1-a}\right) \quad (R = 6371.0088\text{ km})$$
- **Spatial Bounding Box Pruning**: Efficient lat/lon envelope pre-filtering ($\pm \Delta\phi, \pm \Delta\lambda$) to eliminate out-of-range facilities prior to trigonometric evaluation.
- **Hazmat Freight Cost & Transit Model**: Dynamic calculation of transport duration (incorporating Indian commercial vehicle average speeds) and tier-based freight pricing (incorporating Class A/B hazardous material surcharge multipliers).

### 4.4 Realistic Industrial Seed Data
Populates authentic industrial ecosystems across four premier Indian manufacturing corridors:
1. **Dahej & Ankleshwar (Gujarat)**: Petroleum refining, chlor-alkali, spent acid neutralization, and dyes/pigments.
2. **Pune-Chakan (Maharashtra)**: Automotive stamping, casting, machine tooling, and foundry slag.
3. **Coimbatore-Tirupur (Tamil Nadu)**: Textile processing, fly ash brick manufacturing, and textile effluent gypsum.
4. **Jamshedpur-Kalinganagar (Jharkhand / Odisha)**: Blast furnace slag, steel fabrication scrap, and coal power fly ash.

---

## 5. DBMS Academic & Industry Deliverables

All course project checkpoints for DBMS are consolidated under `dbms/`:

| Checkpoint | File Path | Focus & Deliverable Description |
|---|---|---|
| **CP1: Normalization** | `dbms/01_normalization.md` | Formal 1NF, 2NF, 3NF, and BCNF normalization proofs with minimal functional dependency bases ($\mathcal{F}_c$), candidate key derivations, and lossless-join / dependency-preservation verification for all 10 platform relations. |
| **CP2: ER Diagram & Schema** | `dbms/02_er_diagram.mmd`<br>`dbms/02_er_diagram.svg`<br>`dbms/03_schema.sql` | Conceptual, logical, and physical entity-relationship representations. Production PostgreSQL 16 DDL defining 10 tables, UUID PKs, referential integrity cascades, domain `CHECK` constraints, and composite B-tree / spatial bounding indexes. |
| **CP3: Platform SQL Queries** | `dbms/04_queries.sql` | 8 production SQL workflows: multi-criteria matchmaking, spatial Haversine proximity calculation, atomic exchange transaction with stock deduction, and regional ESG impact analytics. |
| **CP4: Execution Plans & Benchmarks** | `dbms/05_query_timings.md`<br>`dbms/plans/*.txt` | Raw PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)` query plans comparing unindexed baseline scans vs index-accelerated executions, accompanied by runtime timing benchmarks on MacBook Pro M4. |

---

## 6. Directory Structure

```
reguflow/
├── .gitignore                     # Git ignore specifications
├── package.json                   # Zero-dependency Node.js v24 manifest & scripts
├── team.json                      # Academic team metadata (T0010)
├── README.md                      # Comprehensive project documentation
├── PROJECT.md                     # Architecture specification & module ownership
├── TEST_INFRA.md                  # Test runner & verification standards
├── dbms/
│   ├── 01_normalization.md        # CP1: Relational normalization proofs
│   ├── 02_er_diagram.mmd          # CP2: Mermaid ER diagram source
│   ├── 02_er_diagram.svg          # CP2: Vector SVG diagram rendering
│   ├── 03_schema.sql              # CP2: PostgreSQL / ANSI SQL production DDL
│   ├── 04_queries.sql             # CP3: 8 core production SQL queries
│   ├── 05_query_timings.md        # CP4: Execution timing & benchmark report
│   └── plans/                     # CP4: EXPLAIN (ANALYZE, BUFFERS) query plans
├── docs/
│   ├── ARCHITECTURE_PLAN.md       # High-level architecture and design document
│   └── RESEARCH_SUMMARY.md        # Research notes on industrial byproduct markets
├── src/
│   ├── index.js                   # Application entry point
│   ├── db/
│   │   ├── database.js            # SQLite / PostgreSQL database connection manager
│   │   └── schema.js              # Database initialization & DDL runner
│   ├── models/                    # Pure JS domain entities and validation rules
│   │   ├── organization.js
│   │   ├── facility.js
│   │   ├── material.js
│   │   ├── listing.js
│   │   ├── demand.js
│   │   ├── match.js
│   │   ├── transaction.js
│   │   └── esg.js
│   └── services/
│       ├── geolocation.js         # Geodesy math, bounding box & logistics costing
│       └── matchmaking.js         # Multi-criteria matchmaking & ranking algorithm
├── scripts/
│   ├── seed.js                    # Deterministic Indian industrial corridor seeder
│   ├── verify_dbms.js             # DDL and SQL query verification harness
│   └── benchmark.js               # Latency & throughput benchmarking script
└── tests/
    ├── unit/
    │   ├── geolocation.test.js    # Unit tests for Haversine & logistics
    │   ├── matchmaking.test.js    # Unit tests for matching algorithms
    │   └── schema.test.js         # Unit tests for domain models & constraints
    └── e2e/
        ├── runner.js              # E2E test runner orchestrator
        ├── tier1_features.test.js # Core workflow acceptance tests
        ├── tier2_boundaries.test.js# Geodesy & purity boundary tests
        ├── tier3_combinations.test.js # Multi-criteria matchmaking tests
        └── tier4_scenarios.test.js # Industrial corridor symbiosis scenarios
```

---

## 7. Setup & Execution Instructions

### Prerequisites
- **Node.js**: Version `24.0.0` or higher (verified with Node.js v24.22.0).
- **External Dependencies**: None for the core engine, database seed and tests. The web app in `server/` uses Express and Mongoose (see step 4).

### Repository Remotes
This workspace is aligned with two designated repositories:
- `origin`: [`https://github.com/WhiteShadow005/Project_ReguFlow_AP_2026.git`](https://github.com/WhiteShadow005/Project_ReguFlow_AP_2026.git) (Project ReguFlow AP Deliverables)
- `phenix`: [`https://github.com/ashwincraft80/Phenix.git`](https://github.com/ashwincraft80/Phenix.git) (Phenix Core Platform)

### Verification & Testing Commands

#### 1. Validate Project Manifests
Verify JSON syntax and schema compliance for `package.json` and `team.json`:
```powershell
node -e "JSON.parse(require('fs').readFileSync('package.json')); JSON.parse(require('fs').readFileSync('team.json')); console.log('JSON VALID')"
```

#### 2. Run Database Seeding
Populate the 4 Indian industrial corridors with authentic organizations, materials, listings, and demands:
```powershell
node scripts/seed.js
```

#### 3. Run Automated Test Suites
Execute the entire test suite using Node.js native test runner:
```powershell
node --test tests/unit/*.test.js tests/e2e/*.test.js
```

Run unit tests exclusively:
```powershell
node --test tests/unit/*.test.js
```

Run end-to-end integration tests:
```powershell
node --test tests/e2e/*.test.js
```

#### 4. Run the Web App
```powershell
npm install --prefix server
npm start
```
Open <http://localhost:5001>. Without a `MONGODB_URI` it runs on built-in demo data held in memory.

### Verification & Lead Sign-off
- **Lead Sign-off**: Arnav Gupta (Lead / Member 1)
- **Suite Status**: All 189 tests across 12 suites passed (100% passing, 0 failures, 0 skipped).
- **Core Engine Verification**:
  - Algorithmic matchmaking, WGS84 spherical Haversine proximity calculations, and spatial bounding box pruning verified.
  - Relational schema invariants, BCNF decomposition guarantees, and domain `CHECK` constraints validated.
  - Indian industrial corridor seed dataset (18 organizations, 18 facilities, 90 total records) cleanly populated with referential integrity intact.
  - Logistics discrepancy detection and atomic multi-criteria exchange execution plans benchmarked.

