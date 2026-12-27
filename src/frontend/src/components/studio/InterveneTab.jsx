import { useEffect, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  ErrorBar,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, LineChart as LineChartIcon, Scale, Target } from 'lucide-react';

export default function InterveneTab({
  allNodes,
  dataStats,
  modelFitted,
  recommendedControl,
  recommendedTarget,
  onSimulate,
  onComputeATE,
  onOptimize,
  simResult,
  ateResult,
  optResult,
  loading,
}) {
  const [mode, setMode] = useState('ate'); // 'ate' | 'sim' | 'opt'

  const [lever, setLever] = useState('');
  const [simVal, setSimVal] = useState(0);

  const [ctrlVal, setCtrlVal] = useState(0);
  const [trtVal, setTrtVal] = useState(1);
  const [target, setTarget] = useState('');

  const [goalVal, setGoalVal] = useState(0);

  useEffect(() => {
    if (!allNodes.length) return;
    const defaultCtrl =
      recommendedControl && allNodes.includes(recommendedControl)
        ? recommendedControl
        : allNodes[0];
    const defaultTgt =
      recommendedTarget && allNodes.includes(recommendedTarget)
        ? recommendedTarget
        : allNodes[allNodes.length - 1];

    if (!lever || !allNodes.includes(lever)) setLever(defaultCtrl);
    if (!target || !allNodes.includes(target)) setTarget(defaultTgt);
  }, [allNodes, recommendedControl, recommendedTarget]);

  useEffect(() => {
    const s = dataStats?.[lever];
    if (!s) return;
    const lo = s.min ?? 0;
    const hi = s.max ?? 1;
    const mid = s.mean ?? (lo + hi) / 2;
    setSimVal(Number(mid.toFixed(3)));
    setCtrlVal(Number(lo.toFixed(3)));
    setTrtVal(Number(hi.toFixed(3)));
  }, [lever, dataStats]);

  useEffect(() => {
    const s = dataStats?.[target];
    if (!s) return;
    setGoalVal(Number((s.mean ?? 0).toFixed(3)));
  }, [target, dataStats]);

  const leverStats = dataStats?.[lever] || { min: 0, max: 100, mean: 50 };
  const step = Math.max(0.001, (leverStats.max - leverStats.min) / 100 || 0.1);

  const simChartData = simResult
    ? Object.keys(simResult.mean_outcomes || {}).map((k) => {
        const mean = simResult.mean_outcomes[k] ?? 0;
        const lo = simResult.lower_ci?.[k] ?? mean;
        const hi = simResult.upper_ci?.[k] ?? mean;
        return { name: k, value: Number(mean.toFixed(3)), error: [Number((mean - lo).toFixed(3)), Number((hi - mean).toFixed(3))] };
      })
    : [];

  return (
    <div className="space-y-4">
      {!modelFitted && (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          Train a Neural SCM first (or run an action below to auto-fit on the active DAG).
        </div>
      )}

      {/* Mode Switcher */}
      <div className="inline-flex p-1 rounded-xl bg-[#111114] border border-white/[0.08] gap-1">
        {[
          { id: 'ate', label: 'ATE Uplift (A vs B)', icon: Scale },
          { id: 'sim', label: 'do(X) Simulator', icon: LineChartIcon },
          { id: 'opt', label: 'Goal Seeker Curve', icon: Target },
        ].map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                active ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Controls */}
        <section className="lg:col-span-4 rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <div className="space-y-3">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                Intervention Lever (X)
              </label>
              <select
                value={lever}
                onChange={(e) => setLever(e.target.value)}
                className="w-full bg-zinc-900 border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-zinc-100"
              >
                {allNodes.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>

            {mode !== 'sim' && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Target Outcome (Y)
                </label>
                <select
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="w-full bg-zinc-900 border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-zinc-100"
                >
                  {allNodes.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            )}

            {mode === 'ate' && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Control X₀</label>
                  <input
                    type="number"
                    step={step}
                    value={ctrlVal}
                    onChange={(e) => setCtrlVal(Number(e.target.value))}
                    className="w-full bg-zinc-900 border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs font-mono text-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Treatment X₁</label>
                  <input
                    type="number"
                    step={step}
                    value={trtVal}
                    onChange={(e) => setTrtVal(Number(e.target.value))}
                    className="w-full bg-zinc-900 border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs font-mono text-zinc-100"
                  />
                </div>
              </div>
            )}

            {mode === 'sim' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Set do({lever})</span>
                  <span className="font-mono font-semibold text-indigo-300 tabular-nums">{simVal}</span>
                </div>
                <input
                  type="range"
                  min={leverStats.min ?? 0}
                  max={leverStats.max ?? 1}
                  step={step}
                  value={simVal}
                  onChange={(e) => setSimVal(Number(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
                <div className="flex justify-between font-mono text-[10px] text-zinc-500">
                  <span>{Number(leverStats.min ?? 0).toFixed(2)}</span>
                  <span>{Number(leverStats.max ?? 1).toFixed(2)}</span>
                </div>
              </div>
            )}

            {mode === 'opt' && (
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1">
                  Desired {target} Value
                </label>
                <input
                  type="number"
                  step="any"
                  value={goalVal}
                  onChange={(e) => setGoalVal(Number(e.target.value))}
                  className="w-full bg-zinc-900 border border-white/[0.1] rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
                />
              </div>
            )}
          </div>

          <button
            disabled={loading || !lever}
            onClick={() => {
              if (mode === 'ate') onComputeATE({ [lever]: Number(ctrlVal) }, { [lever]: Number(trtVal) }, target);
              else if (mode === 'sim') onSimulate({ [lever]: Number(simVal) });
              else onOptimize(target, Number(goalVal), lever);
            }}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold transition"
          >
            {loading
              ? 'Running Monte Carlo...'
              : mode === 'ate'
              ? 'Estimate Paired ATE'
              : mode === 'sim'
              ? 'Simulate 1,000 Samples'
              : 'Find Optimal Lever'}
          </button>

          <p className="text-[11px] text-zinc-500 leading-relaxed">
            {mode === 'ate'
              ? 'Uses paired Common Random Numbers (CRN) across 2,000 samples for low-variance uplift estimates and 90% confidence intervals.'
              : mode === 'sim'
              ? 'Samples noise from each node’s calibrated empirical residual σᵢ — not arbitrary unit Gaussian noise.'
              : 'Sweeps the full observational support of X to map E[Y | do(X)] and verify causal reachability.'}
          </p>
        </section>

        {/* Results */}
        <section className="lg:col-span-8 rounded-2xl border border-white/[0.08] bg-[#111114] p-5 min-h-[380px] flex flex-col">
          {mode === 'ate' && (
            ateResult ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                    <div className="text-[10px] uppercase text-zinc-500">Control E[Y]</div>
                    <div className="font-mono text-lg font-semibold text-zinc-200 tabular-nums mt-0.5">
                      {ateResult.control_mean?.toFixed(3) ?? '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                    <div className="text-[10px] uppercase text-zinc-500">Treated E[Y]</div>
                    <div className="font-mono text-lg font-semibold text-zinc-200 tabular-nums mt-0.5">
                      {ateResult.treatment_mean?.toFixed(3) ?? '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/30 p-3">
                    <div className="text-[10px] uppercase text-indigo-300">Causal ATE (Δ)</div>
                    <div className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${ateResult.ate >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {ateResult.ate >= 0 ? '+' : ''}{ateResult.ate?.toFixed(3)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
                    <div className="text-[10px] uppercase text-zinc-500">Relative Change</div>
                    <div className="font-mono text-lg font-semibold text-zinc-200 tabular-nums mt-0.5">
                      {ateResult.pct_change !== null && ateResult.pct_change !== undefined
                        ? `${ateResult.pct_change >= 0 ? '+' : ''}${ateResult.pct_change.toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                </div>

                {!ateResult.is_causal_path && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                    No directed path from <span className="font-mono">{lever}</span> to <span className="font-mono">{target}</span> in the active DAG — causal effect is expected to be zero.
                  </div>
                )}

                <div className="text-[11px] font-mono text-zinc-400">
                  90% Paired CI for {ateResult.target}: [{ateResult.lower_ci?.toFixed(3)}, {ateResult.upper_ci?.toFixed(3)}] ({ateResult.n_samples} samples)
                </div>

                <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
                  <table className="w-full text-xs text-left font-mono tabular-nums">
                    <thead className="bg-white/[0.03] text-zinc-400 text-[10px] uppercase">
                      <tr>
                        <th className="px-3 py-2">Variable</th>
                        <th className="px-3 py-2 text-right">Control</th>
                        <th className="px-3 py-2 text-right">Treatment</th>
                        <th className="px-3 py-2 text-right">Δ</th>
                        <th className="px-3 py-2 text-right">90% CI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      {Object.entries(ateResult.breakdown || {}).map(([node, b]) => (
                        <tr key={node} className={node === ateResult.target ? 'bg-indigo-500/[0.07]' : ''}>
                          <td className="px-3 py-2 text-zinc-100 font-semibold">{node}</td>
                          <td className="px-3 py-2 text-right text-zinc-400">{b.control_mean?.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right text-zinc-200">{b.treatment_mean?.toFixed(3)}</td>
                          <td className={`px-3 py-2 text-right font-semibold ${b.delta > 0.001 ? 'text-emerald-400' : b.delta < -0.001 ? 'text-rose-400' : 'text-zinc-500'}`}>
                            {b.delta >= 0 ? '+' : ''}{b.delta?.toFixed(3)}
                          </td>
                          <td className="px-3 py-2 text-right text-zinc-500">
                            [{b.lower_ci?.toFixed(2)}, {b.upper_ci?.toFixed(2)}]
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 text-xs">
                <Scale className="w-8 h-8 mb-2 opacity-30" />
                Select Control vs Treatment values and run Paired ATE.
              </div>
            )
          )}

          {mode === 'sim' && (
            simChartData.length > 0 ? (
              <div className="space-y-3 flex-1 flex flex-col">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Simulated Post-Intervention Means (with 90% Interval)
                  </h3>
                  <span className="font-mono text-[10px] text-zinc-500">n = {simResult.n_samples}</span>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={simChartData} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis dataKey="name" stroke="#71717a" fontSize={10} tickLine={false} axisLine={false} />
                      <YAxis stroke="#71717a" fontSize={10} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#18181b',
                          border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="value" fill="#6366f1" radius={[5, 5, 0, 0]} maxBarSize={44}>
                        <ErrorBar dataKey="error" width={4} strokeWidth={1.8} stroke="#e4e4e7" direction="y" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 text-xs">
                <LineChartIcon className="w-8 h-8 mb-2 opacity-30" />
                Set an intervention lever value and run the simulator.
              </div>
            )
          )}

          {mode === 'opt' && (
            optResult ? (
              <div className="space-y-4">
                <div className={`rounded-xl border p-3.5 text-xs ${optResult.has_causal_path ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100' : 'border-amber-500/30 bg-amber-500/10 text-amber-100'}`}>
                  <div className="font-semibold mb-0.5">
                    {optResult.has_causal_path ? 'Optimal Strategy Found' : 'No Direct Causal Path'}
                  </div>
                  <p className="opacity-90">{optResult.message}</p>
                </div>

                {optResult.curve?.length > 0 && (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={optResult.curve} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis dataKey="x" stroke="#71717a" fontSize={10} tickLine={false} axisLine={false} />
                        <YAxis stroke="#71717a" fontSize={10} tickLine={false} axisLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#18181b',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '10px',
                            fontSize: '12px',
                          }}
                        />
                        <Area type="monotone" dataKey="upper" stroke="none" fill="#6366f1" fillOpacity={0.14} />
                        <Area type="monotone" dataKey="lower" stroke="none" fill="#111114" fillOpacity={1} />
                        <Line type="monotone" dataKey="y" stroke="#818cf8" strokeWidth={2.2} dot={false} name={`E[${target}]`} />
                        <ReferenceLine y={goalVal} stroke="#34d399" strokeDasharray="4 4" label={{ value: 'Goal', fill: '#34d399', fontSize: 10 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 text-xs">
                <Target className="w-8 h-8 mb-2 opacity-30" />
                Enter a desired target value to sweep the causal response curve.
              </div>
            )
          )}
        </section>
      </div>
    </div>
  );
}
