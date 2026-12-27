import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Play, Radio, Zap } from 'lucide-react';

export default function StreamTab({
  allNodes,
  dataStats,
  preview,
  modelFitted,
  onStreamUpdate,
  streamLog,
  loading,
}) {
  const [lr, setLr] = useState(0.005);
  const [batchSize, setBatchSize] = useState(8);

  const sendSimulatedBatch = () => {
    const rows = preview?.sample_rows || [];
    const events = [];
    for (let i = 0; i < batchSize; i++) {
      const base = rows.length ? rows[i % rows.length] : null;
      const point = {};
      allNodes.forEach((n) => {
        const s = dataStats?.[n] || { mean: 0, std: 1 };
        const anchor = base && base[n] !== null && base[n] !== undefined ? Number(base[n]) : s.mean;
        const jitter = (Math.random() - 0.5) * 0.4 * (s.std || 1);
        point[n] = Number((anchor + jitter).toFixed(4));
      });
      events.push(point);
    }
    onStreamUpdate(events, lr);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <section className="lg:col-span-4 rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Radio className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Online Learning Stream</h2>
            <p className="text-[11px] text-zinc-400">Incremental gradient steps via /stream/update</p>
          </div>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          Push incoming micro-batches of live observations into the deployed Neural SCM without retraining from scratch. Empirical residual σ updates using an exponential moving average.
        </p>

        <div className="space-y-3 rounded-xl bg-zinc-900/60 border border-white/[0.06] p-3.5">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Micro-batch size</span>
              <span className="font-mono text-emerald-300">{batchSize} events</span>
            </div>
            <input
              type="range"
              min="1"
              max="32"
              value={batchSize}
              onChange={(e) => setBatchSize(Number(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Online learning rate</span>
              <span className="font-mono text-emerald-300">{lr}</span>
            </div>
            <input
              type="range"
              min="0.001"
              max="0.03"
              step="0.001"
              value={lr}
              onChange={(e) => setLr(Number(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>
        </div>

        <button
          disabled={loading || !modelFitted}
          onClick={sendSimulatedBatch}
          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
        >
          {loading ? <Activity className="w-4 h-4 animate-pulse" /> : <Zap className="w-4 h-4" />}
          Push Live Micro-Batch
        </button>

        {!modelFitted && (
          <p className="text-[11px] text-amber-300">Fit the Causal Model before streaming live events.</p>
        )}
      </section>

      <section className="lg:col-span-8 rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Online Adaptation Loss Trajectory
          </h3>
          <span className="font-mono text-[10px] text-zinc-500">
            {streamLog.length} update{streamLog.length === 1 ? '' : 's'}
          </span>
        </div>

        {streamLog.length > 0 ? (
          <>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={streamLog} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="step" stroke="#71717a" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis stroke="#71717a" fontSize={10} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#18181b',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Line type="monotone" dataKey="avg_loss" stroke="#34d399" strokeWidth={2.2} dot={{ r: 3 }} name="Avg Norm MSE" />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar pr-1">
              {[...streamLog].reverse().map((entry) => (
                <div key={entry.step} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white/[0.02] border border-white/[0.05] text-[11px] font-mono">
                  <span className="text-zinc-300">Update #{entry.total_stream_updates} ({entry.batch_size} events)</span>
                  <span className="text-emerald-400">loss {entry.avg_loss.toFixed(5)}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="py-16 text-center text-xs text-zinc-500">
            <Play className="w-8 h-8 mx-auto mb-2 opacity-25" />
            Click <span className="text-emerald-400 font-medium">Push Live Micro-Batch</span> to stream observations into the live SCM.
          </div>
        )}
      </section>
    </div>
  );
}
