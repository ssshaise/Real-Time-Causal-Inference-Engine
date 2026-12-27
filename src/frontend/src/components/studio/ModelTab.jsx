import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BrainCircuit, CheckCircle2, Play, RotateCcw } from 'lucide-react';

export default function ModelTab({
  edges,
  epochs,
  setEpochs,
  modelStatus,
  onTrain,
  loading,
  onContinueToIntervene,
}) {
  const nodeMetrics = modelStatus?.node_metrics || {};
  const meta = modelStatus?.metadata || {};

  const r2Data = Object.entries(nodeMetrics)
    .filter(([, m]) => m.r2 !== null && m.r2 !== undefined)
    .map(([node, m]) => ({ node, r2: Number((m.r2 * 100).toFixed(1)), rawR2: m.r2 }));

  const barColor = (r2) => {
    if (r2 >= 0.7) return '#34d399';
    if (r2 >= 0.4) return '#818cf8';
    return '#fbbf24';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Training Controls */}
      <div className="lg:col-span-4 space-y-4">
        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Neural Structural Model</h2>
              <p className="text-[11px] text-zinc-400">PyTorch MLP per non-root node</p>
            </div>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Fits one structural equation <span className="font-mono text-zinc-200">Xᵢ = fᵢ(PAᵢ) + Uᵢ</span> per child variable and records each node&apos;s empirical residual standard deviation <span className="font-mono text-zinc-200">σᵢ</span> for calibrated uncertainty intervals.
          </p>

          <div className="rounded-xl bg-zinc-900/70 border border-white/[0.06] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Training Epochs</span>
              <span className="font-mono font-semibold text-indigo-300 tabular-nums">{epochs}</span>
            </div>
            <input
              type="range"
              min="30"
              max="500"
              step="10"
              value={epochs}
              onChange={(e) => setEpochs(Number(e.target.value))}
              className="w-full accent-indigo-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-zinc-500 font-mono">
              <span>30 (fast)</span>
              <span>150 (balanced)</span>
              <span>500 (deep)</span>
            </div>
          </div>

          <button
            onClick={onTrain}
            disabled={loading || edges.length === 0}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
          >
            {loading ? <RotateCcw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            {loading ? 'Training SCM...' : `Train on ${edges.length} Causal Edges`}
          </button>

          {edges.length === 0 && (
            <p className="text-[11px] text-amber-300/90">
              Discover or add at least one causal edge in Data &amp; Discovery first.
            </p>
          )}

          {modelStatus?.is_fitted && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" /> Model Ready
              </div>
              <p className="text-[11px] text-emerald-200/80 font-mono">
                {meta.n_samples || '—'} samples · avg R² {meta.avg_r2 !== undefined && meta.avg_r2 !== null ? meta.avg_r2.toFixed(3) : '—'}
              </p>
              <button
                onClick={onContinueToIntervene}
                className="mt-1 inline-block text-[11px] font-semibold text-emerald-300 hover:text-white transition"
              >
                Proceed to Intervene &amp; ATE →
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Diagnostics */}
      <div className="lg:col-span-8 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Model State', value: modelStatus?.is_fitted ? 'Fitted' : 'Empty' },
            { label: 'Nodes / Edges', value: `${modelStatus?.nodes?.length ?? 0} / ${modelStatus?.edges?.length ?? 0}` },
            {
              label: 'Mean Fit (R²)',
              value: meta.avg_r2 !== undefined && meta.avg_r2 !== null ? meta.avg_r2.toFixed(3) : '—',
            },
            { label: 'Stream Updates', value: meta.stream_updates ?? 0 },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border border-white/[0.08] bg-[#111114] p-3.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">{kpi.label}</div>
              <div className="font-mono text-lg font-semibold text-white mt-1 tabular-nums">{kpi.value}</div>
            </div>
          ))}
        </div>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Structural Equation Fit (R² by Variable)
          </h3>
          {r2Data.length > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r2Data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="node" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#71717a" fontSize={11} domain={[0, 100]} unit="%" tickLine={false} axisLine={false} />
                  <Tooltip
                    formatter={(value) => [`${value}%`, 'R²']}
                    contentStyle={{
                      backgroundColor: '#18181b',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="r2" radius={[6, 6, 0, 0]} maxBarSize={48}>
                    {r2Data.map((entry) => (
                      <Cell key={entry.node} fill={barColor(entry.rawR2)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-44 flex items-center justify-center text-xs text-zinc-500">
              Train the SCM to inspect per-node R², MSE, and calibrated residual standard deviations.
            </div>
          )}
        </section>

        {Object.keys(nodeMetrics).length > 0 && (
          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.06] text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Per-Node Diagnostics Table
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-white/[0.03] text-zinc-400 font-mono text-[10px] uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Variable</th>
                    <th className="px-4 py-2.5">Role</th>
                    <th className="px-4 py-2.5">Parents</th>
                    <th className="px-4 py-2.5 text-right">R²</th>
                    <th className="px-4 py-2.5 text-right">MSE</th>
                    <th className="px-4 py-2.5 text-right">Residual σ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04] font-mono tabular-nums">
                  {Object.entries(nodeMetrics).map(([node, m]) => (
                    <tr key={node} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-semibold text-zinc-100">{node}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] ${
                            m.role === 'root'
                              ? 'bg-sky-500/15 text-sky-300'
                              : m.role === 'sink'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-indigo-500/15 text-indigo-300'
                          }`}
                        >
                          {m.role}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-zinc-400">{m.parents?.length ? m.parents.join(', ') : '—'}</td>
                      <td className="px-4 py-2.5 text-right text-zinc-200">{m.r2 !== null ? m.r2.toFixed(3) : '—'}</td>
                      <td className="px-4 py-2.5 text-right text-zinc-400">{m.mse !== null ? m.mse.toFixed(4) : '—'}</td>
                      <td className="px-4 py-2.5 text-right text-zinc-200">{m.residual_std?.toFixed(4) ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
