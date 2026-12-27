import { ArrowRight, BrainCircuit, Database, GitBranch, Layout, Server } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';

const LAYERS = [
  {
    icon: Layout,
    title: 'React + Vite Studio',
    stack: 'React 18 · Tailwind · Recharts · ForceGraph2D',
    desc: 'Five focused workspace tabs: Data & Discovery, Causal Model diagnostics, Intervene/ATE/Goal Seeker, Pearl Counterfactuals, and Online Stream updates.',
    accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
  },
  {
    icon: Server,
    title: 'FastAPI REST Layer',
    stack: 'FastAPI · Pydantic v2 · Uvicorn/Gunicorn',
    desc: 'Validates dataset paths, sanitizes CSV uploads, exposes structured discovery/SCM/ATE/optimization/streaming endpoints, and serves health & model metadata.',
    accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    icon: BrainCircuit,
    title: 'Causal Core Engine',
    stack: 'PyTorch · causal-learn · NetworkX · NumPy',
    desc: 'PC (with proper GraphNode BackgroundKnowledge), GES, GRaSP, Augmented-Lagrangian NOTEARS, calibrated Neural SCMs with empirical residual σ, CRN ATE, and 3-step counterfactuals.',
    accent: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
  },
  {
    icon: Database,
    title: 'Storage & Optional Integrations',
    stack: 'CSV Catalog · SQLite/Postgres · DuckDB · Opt-in MLflow · Gemini',
    desc: 'Built-in modern CSV benchmark datasets with safe single-source loading, history persistence via SQLAlchemy, opt-in MLflow (ENABLE_MLFLOW=true), and optional Gemini narratives.',
    accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  },
];

const ENDPOINTS = [
  ['GET', '/health', 'Liveness check, model fit flag, LLM availability'],
  ['GET', '/datasets', 'List built-in and uploaded CSV datasets + metadata'],
  ['GET', '/datasets/{id}/preview', 'Sample rows and numeric summary statistics'],
  ['POST', '/upload', 'Sanitized CSV upload with row/column validation'],
  ['POST', '/discover', 'Run PC / GES / GRaSP / NOTEARS with constraints & metadata'],
  ['POST', '/fit_scm', 'Train Neural SCM and return R², MSE, and residual σ per node'],
  ['POST', '/simulate', 'Monte Carlo do(X=x) draws with calibrated 90% CI'],
  ['POST', '/ate', 'Paired Common Random Numbers ATE estimator'],
  ['POST', '/optimize', 'Goal Seeker sweep returning optimal lever + response curve'],
  ['POST', '/counterfactual', 'Pearl 3-step abduction → action → prediction'],
  ['POST', '/stream/update', 'Online incremental SCM update from micro-batch events'],
  ['POST', '/explain', 'Structured node roles + Gemini or graph-theory narrative'],
];

const DIFFS = [
  ['Dataset Loading', 'DuckDB events table silently ignored uploaded CSVs', 'Single-source validated req.dataset_path + built-in catalog'],
  ['Simulation Noise', 'Hardcoded N(0, 1) unit noise distorted CIs', 'Calibrated empirical residual std (σᵢ) learned per node'],
  ['Simulation Schema', 'Duplicate class stripped lower_ci / upper_ci', 'Single Pydantic model preserving full intervals'],
  ['NOTEARS', 'Single LBFGS step without Lagrangian loop', 'Full Augmented-Lagrangian loop enforcing h(W)=0'],
  ['PC Constraints', 'Passed raw strings to BackgroundKnowledge', 'Proper causallearn GraphNode instances + fallback'],
  ['Domain Forwarding', 'discover_causal_graph() dropped options dict', 'Forwards domain & algorithm options properly'],
  ['Frontend API URL', 'Hardcoded HF Space URL, ignored VITE_API_URL', 'Honors VITE_API_URL + runtime endpoint switcher'],
  ['UI & UX', '510-line Dashboard, alert() popups, neon blobs', 'Modular 5-tab studio, toasts, DAG editor, ATE & curves'],
  ['CI Workflow', 'Broken [cite_start] YAML text, empty tests', 'Valid GitHub Actions CI running pytest + Vite build'],
];

export default function Architecture() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <Navbar />

      <main className="max-w-7xl mx-auto px-5 py-14 space-y-16 flex-1 w-full">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-indigo-400 mb-3">
            <GitBranch className="w-3.5 h-3.5" /> Architecture &amp; Migration Notes
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mb-4">
            How RCIE v2.0 is engineered — and what changed from v1
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            This overhaul replaced overstated documentation, silent causal-math bugs, and an outdated dashboard with an honest, calibrated, end-to-end decision engine. See <span className="font-mono text-zinc-200">CHANGES.md</span> in the repository for the full changelog.
          </p>
        </div>

        {/* Layers */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {LAYERS.map((l) => {
            const Icon = l.icon;
            return (
              <div key={l.title} className="rounded-2xl border border-white/[0.08] bg-[#111114] p-6 space-y-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${l.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">{l.title}</h2>
                    <p className="font-mono text-[10px] text-zinc-500">{l.stack}</p>
                  </div>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{l.desc}</p>
              </div>
            );
          })}
        </section>

        {/* v1 -> v2 Diff Table */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-white tracking-tight">Key Changes: v1 → v2</h2>
          <div className="rounded-2xl border border-white/[0.08] bg-[#111114] overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-white/[0.03] border-b border-white/[0.06] font-mono text-[10px] uppercase text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3">Before (v1)</th>
                  <th className="px-4 py-3 text-emerald-300">After (v2)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {DIFFS.map(([area, before, after]) => (
                  <tr key={area} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-semibold text-zinc-100 whitespace-nowrap">{area}</td>
                    <td className="px-4 py-3 text-zinc-500">{before}</td>
                    <td className="px-4 py-3 text-zinc-200">{after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* API Reference */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-white tracking-tight">REST API Reference</h2>
          <div className="rounded-2xl border border-white/[0.08] bg-[#111114] overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-white/[0.03] border-b border-white/[0.06] font-mono text-[10px] uppercase text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Endpoint</th>
                  <th className="px-4 py-3">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {ENDPOINTS.map(([method, path, desc]) => (
                  <tr key={path} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5">
                      <span
                        className={`font-mono text-[10px] px-2 py-0.5 rounded ${
                          method === 'GET'
                            ? 'bg-sky-500/15 text-sky-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {method}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-zinc-100">{path}</td>
                    <td className="px-4 py-2.5 text-zinc-400">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="pt-4">
          <button
            onClick={() => navigate('/dashboard')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
          >
            Open Interactive Studio
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </main>
    </div>
  );
}
