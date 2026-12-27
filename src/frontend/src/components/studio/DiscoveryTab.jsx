import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  Lock,
  Network,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Table2,
  Trash2,
  UploadCloud,
} from 'lucide-react';

const ALGOS = [
  { id: 'pc', label: 'PC', tag: 'Constraint-based', desc: 'Fisher-Z independence tests with background knowledge support.' },
  { id: 'ges', label: 'GES', tag: 'Score-based', desc: 'Greedy Equivalence Search optimizing BIC over DAG classes.' },
  { id: 'grasp', label: 'GRaSP', tag: 'Permutation', desc: 'Sparsest permutation relaxation for denser causal structures.' },
  { id: 'notears', label: 'NOTEARS', tag: 'Continuous', desc: 'Augmented-Lagrangian PyTorch optimization enforcing h(W)=0.' },
];

export default function DiscoveryTab({
  datasets,
  currentDataset,
  onSelectDataset,
  preview,
  onUploadFile,
  algoMethod,
  setAlgoMethod,
  useLLM,
  setUseLLM,
  domain,
  setDomain,
  edges,
  allNodes,
  discoveryMeta,
  constraints,
  onAddEdge,
  onRemoveEdge,
  onToggleRequired,
  onAddForbidden,
  onRemoveForbidden,
  onRunDiscovery,
  explanation,
  onExplain,
  loading,
  llmAvailable,
  onContinueToModel,
}) {
  const [rightView, setRightView] = useState('graph'); // 'graph' | 'data'
  const [selectedNode, setSelectedNode] = useState(null);
  const [newSrc, setNewSrc] = useState('');
  const [newDst, setNewDst] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const graphWrapRef = useRef(null);
  const fgRef = useRef(null);
  const [dims, setDims] = useState({ w: 680, h: 460 });

  useEffect(() => {
    const updateSize = () => {
      if (graphWrapRef.current) {
        setDims({
          w: Math.max(300, graphWrapRef.current.clientWidth),
          h: Math.max(360, graphWrapRef.current.clientHeight),
        });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [rightView, edges]);

  useEffect(() => {
    if (allNodes.length >= 2) {
      if (!newSrc || !allNodes.includes(newSrc)) setNewSrc(allNodes[0]);
      if (!newDst || !allNodes.includes(newDst)) setNewDst(allNodes[1]);
    }
  }, [allNodes]);

  const nodeRoles = useMemo(() => {
    const inDeg = {};
    const outDeg = {};
    allNodes.forEach((n) => {
      inDeg[n] = 0;
      outDeg[n] = 0;
    });
    edges.forEach(([u, v]) => {
      outDeg[u] = (outDeg[u] || 0) + 1;
      inDeg[v] = (inDeg[v] || 0) + 1;
    });
    const roles = {};
    allNodes.forEach((n) => {
      if (inDeg[n] === 0 && outDeg[n] > 0) roles[n] = 'root';
      else if (outDeg[n] === 0 && inDeg[n] > 0) roles[n] = 'sink';
      else if (inDeg[n] > 0 && outDeg[n] > 0) roles[n] = 'mediator';
      else roles[n] = 'isolated';
    });
    return roles;
  }, [allNodes, edges]);

  const graphData = useMemo(() => {
    const reqSet = new Set((constraints.required || []).map(([u, v]) => `${u}->${v}`));
    return {
      nodes: allNodes.map((id) => ({ id, role: nodeRoles[id] || 'isolated' })),
      links: edges.map(([source, target]) => ({
        source,
        target,
        pinned: reqSet.has(`${source}->${target}`),
      })),
    };
  }, [allNodes, edges, nodeRoles, constraints]);

  const roleColor = (role) => {
    if (role === 'root') return '#38bdf8';
    if (role === 'mediator') return '#818cf8';
    if (role === 'sink') return '#34d399';
    return '#71717a';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) onUploadFile(file);
  };

  const selectedDatasetInfo = datasets.find((d) => d.path === currentDataset);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT CONTROL RAIL */}
      <div className="lg:col-span-4 space-y-4">
        {/* 1. Dataset Selection */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
              <Database className="w-3.5 h-3.5 text-indigo-400" />
              1. Dataset Source
            </h2>
            {preview && (
              <span className="font-mono text-[10px] text-zinc-500">
                {preview.rows.toLocaleString()} rows × {preview.columns.length} cols
              </span>
            )}
          </div>

          <div className="space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar pr-1">
            {datasets.map((ds) => {
              const active = ds.path === currentDataset;
              return (
                <button
                  key={ds.id}
                  onClick={() => onSelectDataset(ds)}
                  className={`w-full text-left p-2.5 rounded-xl border transition ${
                    active
                      ? 'border-indigo-500/50 bg-indigo-500/10'
                      : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-100 truncate">{ds.name}</span>
                    <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                      {ds.is_builtin ? 'built-in' : 'uploaded'}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2 leading-snug">
                    {ds.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Drag & drop upload */}
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border border-dashed cursor-pointer transition text-xs ${
              dragOver
                ? 'border-indigo-400 bg-indigo-500/10 text-indigo-200'
                : 'border-white/[0.15] hover:border-white/[0.3] bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <UploadCloud className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Drop a CSV here or click to upload</span>
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && onUploadFile(e.target.files[0])}
            />
          </label>
        </section>

        {/* 2. Algorithm & Discovery */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
            <Network className="w-3.5 h-3.5 text-indigo-400" />
            2. Discovery Algorithm
          </h2>

          <div className="grid grid-cols-2 gap-1.5">
            {ALGOS.map((a) => {
              const active = algoMethod === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => setAlgoMethod(a.id)}
                  className={`text-left p-2 rounded-lg border transition ${
                    active
                      ? 'border-indigo-500/50 bg-indigo-500/10 text-white'
                      : 'border-white/[0.06] bg-white/[0.02] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="text-xs font-semibold">{a.label}</div>
                  <div className="text-[10px] text-zinc-500">{a.tag}</div>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            {ALGOS.find((a) => a.id === algoMethod)?.desc}
          </p>

          {/* Optional LLM Priors */}
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  LLM Domain Priors
                </div>
                <div className="text-[10px] text-zinc-500">
                  {llmAvailable ? 'Gemini key detected' : 'Optional (needs GEMINI_API_KEY)'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUseLLM(!useLLM)}
                className={`relative w-9 h-5 rounded-full transition ${
                  useLLM ? 'bg-indigo-600' : 'bg-zinc-700'
                }`}
                aria-label="Toggle LLM priors"
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full transition-transform ${
                    useLLM ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            {useLLM && (
              <input
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder={selectedDatasetInfo?.domain || 'e.g. SaaS growth & churn'}
                className="w-full rounded-lg bg-zinc-900 border border-white/[0.1] px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            )}
          </div>

          <button
            onClick={onRunDiscovery}
            disabled={loading || !currentDataset}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 transition shadow-sm"
          >
            {loading ? <RotateCcw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            {loading ? 'Discovering structure...' : 'Run Causal Discovery'}
          </button>

          {discoveryMeta?.warnings?.length > 0 && (
            <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2.5 space-y-1">
              {discoveryMeta.warnings.map((w, idx) => (
                <div key={idx} className="text-[11px] text-amber-200 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Human-in-the-Loop Edge Editor */}
        {allNodes.length >= 2 && (
          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              3. Human-in-the-Loop DAG Editor
            </h2>
            <div className="flex items-center gap-1.5">
              <select
                value={newSrc}
                onChange={(e) => setNewSrc(e.target.value)}
                className="flex-1 min-w-0 bg-zinc-900 border border-white/[0.1] rounded-lg px-2 py-1.5 text-[11px] text-zinc-100"
              >
                {allNodes.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
              <span className="text-zinc-500 text-xs">→</span>
              <select
                value={newDst}
                onChange={(e) => setNewDst(e.target.value)}
                className="flex-1 min-w-0 bg-zinc-900 border border-white/[0.1] rounded-lg px-2 py-1.5 text-[11px] text-zinc-100"
              >
                {allNodes.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
              <button
                onClick={() => newSrc && newDst && newSrc !== newDst && onAddEdge(newSrc, newDst)}
                className="p-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-600/30 transition"
                title="Add directed edge"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="max-h-40 overflow-y-auto custom-scrollbar space-y-1 pr-1">
              {edges.length === 0 ? (
                <p className="text-[11px] text-zinc-500 italic py-2">No edges yet. Run discovery or add an edge above.</p>
              ) : (
                edges.map(([u, v]) => {
                  const isPinned = (constraints.required || []).some(([a, b]) => a === u && b === v);
                  return (
                    <div
                      key={`${u}-${v}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.025] border border-white/[0.05] text-[11px]"
                    >
                      <span className="font-mono text-zinc-200 truncate">
                        {u} <span className="text-indigo-400">→</span> {v}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => onToggleRequired(u, v)}
                          className={`p-1 rounded transition ${
                            isPinned ? 'text-amber-400 bg-amber-500/15' : 'text-zinc-500 hover:text-zinc-200'
                          }`}
                          title={isPinned ? 'Unpin required constraint' : 'Pin as required edge'}
                        >
                          <Lock className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => {
                            onRemoveEdge(u, v);
                            onAddForbidden(u, v);
                          }}
                          className="p-1 rounded text-zinc-500 hover:text-rose-400 transition"
                          title="Remove & forbid edge"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {constraints.forbidden?.length > 0 && (
              <div className="pt-2 border-t border-white/[0.06] space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">Forbidden Constraints</div>
                <div className="flex flex-wrap gap-1">
                  {constraints.forbidden.map(([u, v]) => (
                    <button
                      key={`f-${u}-${v}`}
                      onClick={() => onRemoveForbidden(u, v)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-rose-500/10 border border-rose-500/25 text-rose-300 hover:bg-rose-500/20"
                      title="Click to remove forbidden rule"
                    >
                      ✕ {u}→{v}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {/* RIGHT CANVAS: GRAPH OR DATA PREVIEW */}
      <div className="lg:col-span-8 space-y-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111114] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.07] bg-white/[0.02]">
            <div className="inline-flex p-0.5 rounded-lg bg-zinc-900 border border-white/[0.06]">
              <button
                onClick={() => setRightView('graph')}
                className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition ${
                  rightView === 'graph' ? 'bg-white/[0.1] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Network className="w-3.5 h-3.5" />
                Causal Graph ({edges.length})
              </button>
              <button
                onClick={() => setRightView('data')}
                className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition ${
                  rightView === 'data' ? 'bg-white/[0.1] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Data Preview
              </button>
            </div>

            {rightView === 'graph' && (
              <div className="flex items-center gap-3 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-400" /> Root</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-indigo-400" /> Mediator</span>
                <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400" /> Outcome</span>
                <button
                  onClick={() => fgRef.current?.zoomToFit(400, 50)}
                  className="px-2 py-0.5 rounded border border-white/[0.1] hover:bg-white/[0.05] text-zinc-300"
                >
                  Fit
                </button>
              </div>
            )}
          </div>

          {rightView === 'graph' ? (
            <div ref={graphWrapRef} className="relative h-[460px] w-full bg-[#09090b] bg-grid-subtle">
              {graphData.nodes.length > 0 ? (
                <ForceGraph2D
                  ref={fgRef}
                  width={dims.w}
                  height={dims.h}
                  graphData={graphData}
                  backgroundColor="#09090b"
                  linkDirectionalArrowLength={6}
                  linkDirectionalArrowRelPos={0.92}
                  linkColor={(link) => (link.pinned ? '#fbbf24' : 'rgba(148,163,184,0.42)')}
                  linkWidth={(link) => (link.pinned ? 2.2 : 1.4)}
                  linkDirectionalParticles={2}
                  linkDirectionalParticleWidth={1.8}
                  linkDirectionalParticleColor={(link) => (link.pinned ? '#fbbf24' : '#818cf8')}
                  onNodeClick={(node) => setSelectedNode(node.id === selectedNode ? null : node.id)}
                  nodeCanvasObject={(node, ctx, globalScale) => {
                    const label = node.id;
                    const fontSize = Math.max(10, 12 / globalScale);
                    const color = roleColor(node.role);
                    const isSel = selectedNode === node.id;

                    if (isSel) {
                      ctx.beginPath();
                      ctx.arc(node.x, node.y, 11, 0, 2 * Math.PI);
                      ctx.fillStyle = 'rgba(129, 140, 248, 0.25)';
                      ctx.fill();
                    }
                    ctx.beginPath();
                    ctx.arc(node.x, node.y, isSel ? 7 : 5.5, 0, 2 * Math.PI);
                    ctx.fillStyle = color;
                    ctx.fill();
                    ctx.strokeStyle = '#09090b';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();

                    ctx.font = `600 ${fontSize}px Inter, sans-serif`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    ctx.fillStyle = isSel ? '#ffffff' : '#e4e4e7';
                    ctx.fillText(label, node.x, node.y + 9);
                  }}
                />
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 text-zinc-500">
                  <Network className="w-10 h-10 mb-3 opacity-25" />
                  <p className="text-sm font-medium text-zinc-300">Ready to discover causal structure</p>
                  <p className="text-xs mt-1 max-w-md">
                    Pick a dataset on the left and click <span className="text-indigo-400 font-medium">Run Causal Discovery</span> to recover its DAG.
                  </p>
                </div>
              )}

              {selectedNode && (
                <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-sm rounded-xl border border-white/[0.1] bg-zinc-950/90 backdrop-blur-md p-3 text-xs">
                  <div className="flex items-center justify-between gap-4 mb-1">
                    <span className="font-mono font-semibold text-white">{selectedNode}</span>
                    <span className="text-[10px] uppercase tracking-wider text-indigo-300">
                      {nodeRoles[selectedNode]}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400 space-y-0.5">
                    <div>
                      Parents:{' '}
                      <span className="font-mono text-zinc-200">
                        {edges.filter(([, v]) => v === selectedNode).map(([u]) => u).join(', ') || 'none'}
                      </span>
                    </div>
                    <div>
                      Children:{' '}
                      <span className="font-mono text-zinc-200">
                        {edges.filter(([u]) => u === selectedNode).map(([, v]) => v).join(', ') || 'none'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 space-y-4 max-h-[460px] overflow-auto custom-scrollbar">
              {preview ? (
                <>
                  <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
                    <table className="w-full text-[11px] text-left font-mono">
                      <thead className="bg-white/[0.04] text-zinc-400">
                        <tr>
                          {preview.columns.map((c) => (
                            <th key={c} className="px-3 py-2 font-medium whitespace-nowrap">{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {preview.sample_rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-white/[0.02]">
                            {preview.columns.map((c) => (
                              <td key={c} className="px-3 py-1.5 text-zinc-300 whitespace-nowrap tabular-nums">
                                {row[c] === null || row[c] === undefined ? '—' : String(row[c])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div>
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2 flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5" /> Numeric Column Statistics
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {Object.entries(preview.stats || {}).map(([col, s]) => (
                        <div key={col} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-[11px]">
                          <div className="font-mono font-semibold text-zinc-200 truncate mb-1">{col}</div>
                          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-zinc-500 font-mono text-[10px] tabular-nums">
                            <span>mean: <b className="text-zinc-300">{s.mean?.toFixed(2)}</b></span>
                            <span>std: <b className="text-zinc-300">{s.std?.toFixed(2)}</b></span>
                            <span>min: <b className="text-zinc-300">{s.min?.toFixed(2)}</b></span>
                            <span>max: <b className="text-zinc-300">{s.max?.toFixed(2)}</b></span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-zinc-500 py-10 text-center">Loading dataset preview...</p>
              )}
            </div>
          )}
        </div>

        {/* Summary & Explanation Bar */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              {edges.length > 0 ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span className="text-zinc-200 font-medium">
                    DAG ready: <span className="font-mono">{allNodes.length}</span> nodes,{' '}
                    <span className="font-mono">{edges.length}</span> directed edges
                  </span>
                </>
              ) : (
                <span className="text-zinc-400">Run discovery to generate causal graph summary.</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {edges.length > 0 && (
                <>
                  <button
                    onClick={onExplain}
                    disabled={loading}
                    className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    Explain Graph
                  </button>
                  <button
                    onClick={onContinueToModel}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition"
                  >
                    Next: Fit SCM →
                  </button>
                </>
              )}
            </div>
          </div>

          {explanation && (
            <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/[0.06] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-indigo-300">
                <span>Causal Interpretation</span>
                <span className="text-zinc-500">{explanation.source}</span>
              </div>
              <p className="text-xs text-zinc-200 leading-relaxed">{explanation.narrative}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
