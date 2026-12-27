import { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';

// Interactive preview DAG illustrating AI Eval & Latency causal propagation
const NODES = [
  { id: 'Model_Tier', label: 'Model Tier', role: 'root', x: 18, y: 20, delta: '+0.11 Acc' },
  { id: 'Retrieval_TopK', label: 'RAG Top-K', role: 'root', x: 18, y: 52, delta: '+220 tok' },
  { id: 'Context_Cache_Hit', label: 'Cache Hit', role: 'root', x: 18, y: 82, delta: '-260 ms' },
  { id: 'Prompt_Tokens', label: 'Prompt Tokens', role: 'mediator', x: 50, y: 48, delta: '+0.22 ms/tok' },
  { id: 'Eval_Accuracy', label: 'Eval Accuracy', role: 'mediator', x: 50, y: 20, delta: '+0.72 Sat' },
  { id: 'Latency_MS', label: 'Latency (ms)', role: 'mediator', x: 54, y: 78, delta: '-0.18 Sat' },
  { id: 'Token_Cost_USD', label: 'Token Cost', role: 'sink', x: 84, y: 66, delta: '-55% cached' },
  { id: 'User_Thumbs_Up', label: 'Thumbs Up', role: 'sink', x: 84, y: 30, delta: 'Outcome' },
];

const EDGES = [
  ['Model_Tier', 'Eval_Accuracy'],
  ['Model_Tier', 'Latency_MS'],
  ['Model_Tier', 'Token_Cost_USD'],
  ['Retrieval_TopK', 'Prompt_Tokens'],
  ['Retrieval_TopK', 'Eval_Accuracy'],
  ['Context_Cache_Hit', 'Latency_MS'],
  ['Context_Cache_Hit', 'Token_Cost_USD'],
  ['Prompt_Tokens', 'Latency_MS'],
  ['Prompt_Tokens', 'Token_Cost_USD'],
  ['Eval_Accuracy', 'User_Thumbs_Up'],
  ['Latency_MS', 'User_Thumbs_Up'],
];

function getDescendants(startId) {
  const visited = new Set();
  const stack = [startId];
  while (stack.length > 0) {
    const curr = stack.pop();
    for (const [u, v] of EDGES) {
      if (u === curr && !visited.has(v)) {
        visited.add(v);
        stack.push(v);
      }
    }
  }
  return visited;
}

const roleStyles = {
  root: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
  mediator: 'bg-indigo-500/15 border-indigo-400/40 text-indigo-200',
  sink: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
};

export default function InteractiveHeroDag() {
  const [selected, setSelected] = useState('Context_Cache_Hit');

  const { downstream, activeEdges } = useMemo(() => {
    const ds = getDescendants(selected);
    const ae = new Set();
    for (const [u, v] of EDGES) {
      if (u === selected || (ds.has(u) && ds.has(v))) {
        ae.add(`${u}->${v}`);
      }
    }
    return { downstream: ds, activeEdges: ae };
  }, [selected]);

  const nodeMap = useMemo(() => {
    const m = {};
    NODES.forEach((n) => { m[n.id] = n; });
    return m;
  }, []);

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#111114] overflow-hidden shadow-2xl shadow-black/50">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.07] bg-white/[0.02]">
        <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
          <span>ai_eval_telemetry.csv</span>
          <span className="text-zinc-600">·</span>
          <span className="text-zinc-500">Click any node to trace do({selected})</span>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-400" /> Root
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-indigo-400" /> Mediator
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" /> Outcome
          </span>
        </div>
      </div>

      <div className="relative h-[300px] sm:h-[330px] w-full bg-grid-subtle">
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <marker id="arrow-dim" markerWidth="4" markerHeight="4" refX="3.5" refY="2" orient="auto">
              <path d="M0,0 L4,2 L0,4 Z" fill="rgba(255,255,255,0.18)" />
            </marker>
            <marker id="arrow-active" markerWidth="4" markerHeight="4" refX="3.5" refY="2" orient="auto">
              <path d="M0,0 L4,2 L0,4 Z" fill="#818cf8" />
            </marker>
          </defs>
          {EDGES.map(([u, v]) => {
            const a = nodeMap[u];
            const b = nodeMap[v];
            const key = `${u}->${v}`;
            const isActive = activeEdges.has(key);
            return (
              <line
                key={key}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={isActive ? '#818cf8' : 'rgba(255,255,255,0.12)'}
                strokeWidth={isActive ? '0.6' : '0.32'}
                strokeDasharray={isActive ? '1.8 1.2' : 'none'}
                className={isActive ? 'animate-dash-flow' : ''}
                markerEnd={isActive ? 'url(#arrow-active)' : 'url(#arrow-dim)'}
              />
            );
          })}
        </svg>

        {NODES.map((node) => {
          const isSelected = node.id === selected;
          const isDownstream = downstream.has(node.id);
          const dimmed = !isSelected && !isDownstream;

          return (
            <button
              key={node.id}
              onClick={() => setSelected(node.id)}
              style={{ left: `${node.x}%`, top: `${node.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-lg border text-left transition-all duration-200 backdrop-blur-md ${
                isSelected
                  ? 'bg-indigo-600/30 border-indigo-400 text-white shadow-lg shadow-indigo-500/20 scale-105 z-20'
                  : isDownstream
                  ? `${roleStyles[node.role]} scale-[1.02] z-10`
                  : 'bg-zinc-900/90 border-white/[0.08] text-zinc-500 hover:text-zinc-300 z-0'
              } ${dimmed ? 'opacity-55 hover:opacity-90' : 'opacity-100'}`}
            >
              <div className="text-[10px] sm:text-[11px] font-semibold whitespace-nowrap leading-none">
                {node.label}
              </div>
              <div className="font-mono text-[9px] mt-1 opacity-75 whitespace-nowrap">
                {isSelected ? `do(${node.label})` : node.delta}
              </div>
            </button>
          );
        })}
      </div>

      <div className="px-4 py-2.5 border-t border-white/[0.07] bg-white/[0.015] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="text-zinc-400">
          Intervening on <span className="font-mono text-indigo-300">{selected}</span> causally propagates to{' '}
          <span className="text-zinc-200 font-medium">{downstream.size}</span> downstream node{downstream.size === 1 ? '' : 's'}:{' '}
          <span className="font-mono text-zinc-300">
            {downstream.size > 0 ? Array.from(downstream).join(', ') : 'none (outcome leaf)'}
          </span>
        </div>
        <span className="font-mono text-[10px] text-emerald-400">DAG valid · acyclic</span>
      </div>
    </div>
  );
}
