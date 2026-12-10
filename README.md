# AquaSentinel — Intelligent Water Loss & Leakage Prediction System

AquaSentinel is a full-stack water utility control centre application for monitoring municipal distribution networks, detecting pipeline leakage and consumption anomalies, forecasting zone-wise water demand, assessing area-wise shortage risks, prioritising field inspections, and exploring subterranean pipeline networks in interactive 3D.

## Architecture & Live Stack Notes

- **Live Web Application (runs directly in this workspace)**:
  - **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, Three.js (interactive 3D hero, subterranean pipeline network & smart-city overlay with graceful 2D SVG fallback), Recharts, React Router, Lucide icons.
  - **Backend API**: Node.js + Express (`server.ts` on port `3000`) serving REST endpoints under `/api/*`, `scrypt`-hashed authentication with HMAC-signed Bearer tokens, role-based access control (`Administrator`, `Water Management Officer`), live controllable sensor simulator, CSV dataset import/export, and audit logging.
  - **Cloud Persistence & Auth**: Firebase Firestore (`firebase-applet-config.json` + hardened `firestore.rules`) and Firebase Authentication (Google sign-in + local credentials + first-run admin setup). *(Note: Cloud SQL PostgreSQL provisioning hit the project Developer Edition quota limit, so cloud persistence uses provisioned Firebase Firestore.)*
  - **Live Machine Learning Engine (`src/ml/`)**: Real TypeScript implementations executed live on the Express server and covered by automated unit tests (`src/ml/ml.test.ts`):
    - **Random Forest Classifier (`src/ml/randomForest.ts`)**: 28 CART trees with bootstrap + feature subsampling, chronological 75/25 holdout split, Precision/Recall/F1/ROC-AUC/PR-AUC, Confusion Matrix, and Gini feature importances.
    - **Isolation Forest Detector (`src/ml/isolationForest.ts`)**: 45 isolation trees (`ψ = 128`) computing Liu–Ting–Zhou normalized anomaly scores with explicit unsupervised evaluation limitation disclosures.
    - **Demand Forecaster (`src/ml/demandForecaster.ts`)**: L2-regularized Gradient Boosted Regression Trees (XGBoost-style) benchmarked against a Seasonal Holt-Winters baseline (24-hour and 7-day horizons, MAE/RMSE/MAPE).
    - **Shortage & Inspection Prioritisation (`src/ml/shortageAndInspection.ts`)**: Area-wise supply/demand deficit calculation and weighted 5-factor pipeline inspection scoring with explicit segment-level pinpointing disclaimer.
- **Standalone Python ML & Docker Reference (`machine_learning/`, `docker-compose.yml`)**:
  - Reference `scikit-learn` / `xgboost` / `statsmodels` training scripts and Docker Compose Postgres stack are included for external Python/Docker environments where Python ML wheels and Docker Engine are available.

## Directory Structure

```text
├── server.ts                          # Express API server + Vite middleware / static serving
├── src/
│   ├── App.tsx                        # BrowserRouter + protected & admin routes
│   ├── context/AuthContext.tsx        # Session, Firebase Auth, and RBAC state
│   ├── layouts/ControlCenterLayout.tsx# Deep-navy control centre navigation shell
│   ├── lib/firebase.ts                # Firebase SDK, Auth, and Firestore sync helpers
│   ├── ml/                            # Live ML models, deterministic dataset & node:test suite
│   ├── pages/                         # All 14 pages (Landing, Auth, Dashboard..Admin)
│   ├── server/                        # Auth store (scrypt/HMAC) and stateful WaterStore
│   ├── services/api.ts                # Typed REST client (in-memory Bearer token)
│   ├── three/                         # Three.js 3D hero, 3D network & 2D WebGL fallbacks
│   └── types/domain.ts                # Shared TypeScript domain interfaces
├── machine_learning/                  # Standalone Python training scripts & requirements.txt
├── firestore.rules                    # Deployed Firestore security rules
├── firebase-blueprint.json            # Firestore schema blueprint
├── docker-compose.yml                 # Self-hosted Docker Compose configuration
└── .env.example                       # Environment variable template (no secrets)
```

## Installation & Execution Commands

```bash
# 1. Install dependencies
npm install

# 2. Run automated Machine Learning unit tests
npm test

# 3. Start full-stack development server (port 3000)
npm run dev

# 4. Type-check and build production bundle
npm run lint
npm run build

# 5. Start production server
npm start
```

## Standalone Python ML Training (Optional External Environment)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r machine_learning/requirements.txt
python machine_learning/training/train_random_forest.py
python machine_learning/training/train_isolation_forest.py
python machine_learning/training/train_demand_xgboost.py
```

## Environment Variables & Security

Copy `.env.example` to `.env` for external deployments:
- `SESSION_SECRET`: Strong random secret for signing server Bearer tokens.
- `ADMIN_BOOTSTRAP_PASSCODE`: Optional passcode for initial local admin claim.
- `APP_URL`: Public application URL.
- Review and tighten `firestore.rules` before sharing across multiple utility teams.
