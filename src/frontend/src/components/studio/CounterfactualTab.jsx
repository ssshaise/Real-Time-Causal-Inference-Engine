import { useEffect, useState } from 'react';
import { Clock, GitPullRequest, Plus, Shuffle, Trash2 } from 'lucide-react';

export default function CounterfactualTab({
  allNodes,
  dataStats,
  preview,
  onRunCounterfactual,
  cfResult,
  history,
  onClearHistory,
  loading,
}) {
  const [obsRows, setObsRows] = useState([]);
  const [intNode, setIntNode] = useState('');
  const [intVal, setIntVal] = useState(0);

  useEffect(() => {
    if (!allNodes.length) return;
    if (obsRows.length === 0) {
      setObsRows(
        allNodes.slice(0, Math.min(3, allNodes.length)).map((n) => ({
          node: n,
          value: Number((dataStats?.[n]?.mean ?? 0).toFixed(3)),
        }))
      );
    }
    if (!intNode || !allNodes.includes(intNode)) {
      setIntNode(allNodes[0]);
      setIntVal(Number((dataStats?.[allNodes[0]]?.max ?? 1).toFixed(3)));
    }
  }, [allNodes, dataStats]);

  const fillFromRandomSample = () => {
    const rows = preview?.sample_rows;
    if (!rows?.length) return;
    const sample = rows[Math.floor(Math.random() * rows.length)];
    const mapped = allNodes
      .filter((n) => sample[n] !== undefined && sample[n] !== null)
      .map((n) => ({ node: n, value: Number(Number(sample[n]).toFixed(3)) }));
    setObsRows(mapped);
  };

  const handleSubmit = () => {
    const observation = {};
    obsRows.forEach((r) => {
      if (r.node && !Number.isNaN(Number(r.value))) {
        observation[r.node] = Number(r.value);
      }
    });
    onRunCounterfactual(observation, { [intNode]: Number(intVal) });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <section className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <GitPullRequest className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Pearl&apos;s 3-Step Counterfactual</h2>
              <p className="text-[11px] text-zinc-400">Abduction → Action → Prediction</p>
            </div>
          </div>
          <button
            onClick={fillFromRandomSample}
            className="px-2.5 py-1 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] text-[10px] font-medium text-zinc-300 inline-flex items-center gap-1 transition"
          >
            <Shuffle className="w-3 h-3" /> Sample Row
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
              1. Observed World (Factual Evidence)
            </span>
            <button
              onClick={() => {
                const unused = allNodes.find((n) => !obsRows.some((r) => r.node === n)) || allNodes[0];
                if (unused) setObsRows([...obsRows, { node: unused, value: Number((dataStats?.[unused]?.mean ?? 0).toFixed(3)) }]);
              }}
              className="text-[10px] text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-0.5"
            >
              <Plus className="w-3 h-3" /> Add var
            </button>
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
            {obsRows.map((row, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select
                  value={row.node}
                  onChange={(e) => {
                    const next = [...obsRows];
                    next[idx] = { ...row, node: e.target.value };
                    setObsRows(next);
                  }}
                  className="flex-1 bg-zinc-900 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
                >
                  {allNodes.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  value={row.value}
                  onChange={(e) => {
                    const next = [...obsRows];
                    next[idx] = { ...row, value: e.target.value };
                    setObsRows(next);
                  }}
                  className="w-28 bg-zinc-900 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                />
                <button
                  onClick={() => setObsRows(obsRows.filter((_, i) => i !== idx))}
                  className="p-1.5 text-zinc-500 hover:text-rose-400 rounded transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-white/[0.06] space-y-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-400 block">
            2. Counterfactual Action: What if we had set...
          </span>
          <div className="flex items-center gap-2">
            <select
              value={intNode}
              onChange={(e) => setIntNode(e.target.value)}
              className="flex-1 bg-zinc-900 border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs text-zinc-100"
            >
              {allNodes.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
            <input
              type="number"
              step="any"
              value={intVal}
              onChange={(e) => setIntVal(e.target.value)}
              className="w-28 bg-zinc-900 border border-white/[0.1] rounded-lg px-2.5 py-2 text-xs font-mono text-zinc-100"
            />
          </div>
        </div>

        <button
          onClick={handleSubmit}
          disabled={loading || !intNode}
          className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold transition"
        >
          {loading ? 'Computing alternate reality...' : 'Run Counterfactual Query'}
        </button>
      </section>

      <div className="lg:col-span-7 space-y-4">
        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Counterfactual Impact &amp; Abduced Noise (U)
            </h3>
            {cfResult?.affected_nodes?.length > 0 && (
              <span className="font-mono text-[10px] text-purple-300">
                Affected: {cfResult.affected_nodes.join(', ')}
              </span>
            )}
          </div>

          {cfResult ? (
            <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
              <table className="w-full text-xs text-left font-mono tabular-nums">
                <thead className="bg-white/[0.03] text-zinc-400 text-[10px] uppercase">
                  <tr>
                    <th className="px-3 py-2">Variable</th>
                    <th className="px-3 py-2 text-right">Baseline</th>
                    <th className="px-3 py-2 text-right">Counterfactual</th>
                    <th className="px-3 py-2 text-right">Net Δ</th>
                    <th className="px-3 py-2 text-right">Noise U</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {Object.keys(cfResult.delta || {}).map((k) => {
                    const isAffected = cfResult.affected_nodes?.includes(k);
                    const delta = cfResult.delta[k];
                    const baseVal = cfResult.baseline?.[k] ?? cfResult.original?.[k];
                    return (
                      <tr key={k} className={isAffected ? 'bg-purple-500/[0.06]' : ''}>
                        <td className="px-3 py-2 font-semibold text-zinc-100">
                          {k}
                          {k === intNode && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] bg-indigo-500/20 text-indigo-300">
                              do()
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right text-zinc-400">
                          {baseVal !== null && baseVal !== undefined ? Number(baseVal).toFixed(3) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right text-zinc-100">
                          {Number(cfResult.counterfactual[k]).toFixed(3)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            delta > 0.001 ? 'text-emerald-400' : delta < -0.001 ? 'text-rose-400' : 'text-zinc-500'
                          }`}
                        >
                          {delta !== null && delta !== undefined ? `${delta >= 0 ? '+' : ''}${Number(delta).toFixed(3)}` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right text-zinc-500">
                          {cfResult.noise?.[k] !== undefined ? Number(cfResult.noise[k]).toFixed(3) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-zinc-500">
              Load a sample row or enter factual observations, choose a counterfactual intervention, and run the query.
            </div>
          )}
        </section>

        {/* History */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Recent Analyses
            </h3>
            {history.length > 0 && (
              <button
                onClick={onClearHistory}
                className="text-[10px] text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <p className="text-[11px] text-zinc-500 italic">No saved runs yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-44 overflow-y-auto custom-scrollbar pr-1">
              {history.map((h) => (
                <div key={h.id} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-[11px]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="px-1.5 py-0.5 rounded font-mono text-[9px] uppercase bg-indigo-500/15 text-indigo-300">
                      {h.type}
                    </span>
                    <span className="text-[10px] text-zinc-500 inline-flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3" /> {h.timestamp}
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-zinc-400 truncate">
                    {JSON.stringify(h.inputs)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
