import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BrainCircuit,
  Check,
  Database,
  Gauge,
  GitBranch,
  GitPullRequest,
  Layers,
  Minus,
  Radio,
  Scale,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import InteractiveHeroDag from '../components/InteractiveHeroDag';

const USE_CASES = [
  {
    icon: Sparkles,
    title: 'AI Eval & Latency Trade-offs',
    desc: 'Separate prompt caching, RAG top-k, and model tier effects on latency, token cost, eval accuracy, and thumbs-up rate.',
    dataset: 'ai_eval_telemetry.csv',
    accent: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
  },
  {
    icon: Gauge,
    title: 'SaaS Churn & Pricing',
    desc: 'Test whether faster support response, stronger onboarding, or discounting actually cuts churn and grows net MRR.',
    dataset: 'saas_churn.csv',
    accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    icon: ShoppingBag,
    title: 'E-Commerce Attribution',
    desc: 'Disentangle true ad-spend lift from seasonality and margin-eroding discount cannibalization across store revenue.',
    dataset: 'ecommerce_data.csv',
    accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
  },
  {
    icon: Radio,
    title: 'Online Drift Adaptation',
    desc: 'Stream micro-batches of live observations into deployed Neural SCMs so structural mechanisms update in real time.',
    dataset: '/stream/update',
    accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  },
];

const PIPELINE = [
  { step: '01', title: 'Ingest & Inspect', desc: 'Load 4 built-in datasets or drop any CSV. Inspect stats, nulls, and numeric types immediately.', icon: Database },
  { step: '02', title: 'Discover DAG', desc: 'Run PC, GES, GRaSP, or Augmented-Lagrangian NOTEARS with optional human constraints & LLM priors.', icon: GitBranch },
  { step: '03', title: 'Fit Neural SCM', desc: 'Train per-node PyTorch structural equations with R², MSE, and calibrated residual σ diagnostics.', icon: BrainCircuit },
  { step: '04', title: 'Simulate & Decide', desc: 'Compute paired ATE uplift, do(X) intervals, inverse Goal Seeker curves, and Pearl counterfactuals.', icon: Scale },
];

const COMPARISON = [
  { feature: 'Answers “What happens if we change X?”', ml: false, rcie: true },
  { feature: 'Separates confounding from causation', ml: false, rcie: true },
  { feature: 'Calibrated per-node uncertainty (empirical σ)', ml: false, rcie: true },
  { feature: 'Individual counterfactuals (Pearl 3-step)', ml: false, rcie: true },
  { feature: 'Human-in-the-loop required/forbidden edges', ml: false, rcie: true },
  { feature: 'Online micro-batch updates without full retrain', ml: false, rcie: true },
];

export default function Landing() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* HERO */}
        <section className="relative border-b border-white/[0.06] overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.12),transparent_55%)] pointer-events-none" />
          <div className="max-w-7xl mx-auto px-5 pt-16 pb-20 lg:pt-24 lg:pb-24 relative z-10">
            <div className="max-w-3xl mb-12">
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-xs font-medium mb-6"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                RCIE v2.0 — Calibrated Causal Decision Studio
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.05 }}
                className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08] mb-5"
              >
                Causal inference built for real decisions, not correlation.
              </motion.h1>

              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.12 }}
                className="text-base sm:text-lg text-zinc-400 leading-relaxed max-w-2xl mb-8"
              >
                Recover directed causal graphs from tabular telemetry, train calibrated PyTorch Structural Causal Models, estimate paired treatment effects, and replay counterfactual interventions — all in one fast interactive workbench.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.18 }}
                className="flex flex-wrap items-center gap-3"
              >
                <button
                  onClick={() => navigate('/dashboard')}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition shadow-sm"
                >
                  Launch Studio
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => navigate('/architecture')}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-white/[0.12] bg-white/[0.03] hover:bg-white/[0.07] text-zinc-200 text-sm font-medium transition"
                >
                  <Layers className="w-4 h-4 text-zinc-400" />
                  Architecture &amp; v2 Changes
                </button>
              </motion.div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
            >
              <InteractiveHeroDag />
            </motion.div>
          </div>
        </section>

        {/* WORKFLOW PIPELINE */}
        <section className="max-w-7xl mx-auto px-5 py-20 border-b border-white/[0.06]">
          <div className="mb-10">
            <p className="font-mono text-xs uppercase tracking-wider text-indigo-400 mb-2">End-to-End Pipeline</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              From raw CSV to interventional policy in four steps
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PIPELINE.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 flex flex-col gap-3 hover:border-white/[0.15] transition"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-indigo-400">
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="font-mono text-xs text-zinc-600">{item.step}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* MODERN USE CASES */}
        <section className="max-w-7xl mx-auto px-5 py-20 border-b border-white/[0.06]">
          <div className="mb-10">
            <p className="font-mono text-xs uppercase tracking-wider text-indigo-400 mb-2">Ready-to-Run Benchmarks</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Built for modern product, growth &amp; AI engineering teams
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {USE_CASES.map((u) => {
              const Icon = u.icon;
              return (
                <button
                  key={u.title}
                  onClick={() => navigate('/dashboard')}
                  className="text-left rounded-2xl border border-white/[0.08] bg-[#111114] p-6 hover:border-indigo-500/40 transition group"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${u.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500 group-hover:text-indigo-300 transition">
                      {u.dataset} →
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white mb-1.5">{u.title}</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">{u.desc}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* HONEST COMPARISON */}
        <section className="max-w-7xl mx-auto px-5 py-20">
          <div className="grid lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <p className="font-mono text-xs uppercase tracking-wider text-indigo-400 mb-2">Why Not Just Regression?</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mb-4">
                Predictive ML spots patterns. RCIE models interventions.
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed mb-6">
                Every capability listed here corresponds directly to tested backend modules in this repository — no hand-wavy claims. When no Gemini API key is set, discovery and graph explanation still work cleanly via deterministic statistical and graph-theoretic methods.
              </p>
              <div className="inline-flex items-center gap-2 text-xs text-zinc-400">
                <GitPullRequest className="w-4 h-4 text-emerald-400" />
                Honest open-source implementation · FastAPI + PyTorch + causal-learn + React
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#111114] overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-white/[0.03] border-b border-white/[0.06] text-zinc-400 uppercase font-mono text-[10px]">
                  <tr>
                    <th className="px-5 py-3 text-left">Capability</th>
                    <th className="px-4 py-3 text-center">Standard ML</th>
                    <th className="px-4 py-3 text-center text-indigo-300">RCIE v2</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {COMPARISON.map((row) => (
                    <tr key={row.feature}>
                      <td className="px-5 py-3 text-zinc-200">{row.feature}</td>
                      <td className="px-4 py-3 text-center">
                        <Minus className="w-4 h-4 text-zinc-600 mx-auto" />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Check className="w-4 h-4 text-emerald-400 mx-auto" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.07] bg-[#0c0c0f]">
        <div className="max-w-7xl mx-auto px-5 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-indigo-400" />
            <span>RCIE — Real-Time Causal Inference Engine (v2.0)</span>
          </div>
          <div className="flex items-center gap-5">
            <button onClick={() => navigate('/dashboard')} className="hover:text-zinc-200 transition">Studio</button>
            <button onClick={() => navigate('/architecture')} className="hover:text-zinc-200 transition">Architecture</button>
            <a
              href="https://github.com/ssshaise/Real-Time-Causal-Inference-Engine"
              target="_blank"
              rel="noreferrer"
              className="hover:text-zinc-200 transition"
            >
              GitHub
            </a>
            <span>© 2026</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
