import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import {
  ArrowLeft,
  BrainCircuit,
  Download,
  FileJson,
  GitBranch,
  GitPullRequest,
  Network,
  Radio,
  Scale,
  Settings2,
} from 'lucide-react';
import { api, DEFAULT_API_URL, getApiUrl, setApiUrl } from '../api';
import ToastStack from '../components/Toast';
import DiscoveryTab from '../components/studio/DiscoveryTab';
import ModelTab from '../components/studio/ModelTab';
import InterveneTab from '../components/studio/InterveneTab';
import CounterfactualTab from '../components/studio/CounterfactualTab';
import StreamTab from '../components/studio/StreamTab';

const TABS = [
  { id: 'discovery', label: 'Data & Discovery', icon: Network },
  { id: 'model', label: 'Causal Model', icon: BrainCircuit },
  { id: 'intervene', label: 'Intervene & ATE', icon: Scale },
  { id: 'counterfactual', label: 'Counterfactuals', icon: GitPullRequest },
  { id: 'stream', label: 'Live Stream', icon: Radio },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const userEmail = 'anonymous';

  const [activeTab, setActiveTab] = useState('discovery');
  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState([]);

  // Backend health & endpoint config
  const [apiStatus, setApiStatus] = useState('checking'); // 'online' | 'offline' | 'checking'
  const [llmAvailable, setLlmAvailable] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [apiInput, setApiInput] = useState(getApiUrl());

  // Datasets
  const [datasets, setDatasets] = useState([]);
  const [currentDataset, setCurrentDataset] = useState('data/raw/ai_eval_telemetry.csv');
  const [preview, setPreview] = useState(null);

  // Discovery state
  const [algoMethod, setAlgoMethod] = useState('pc');
  const [useLLM, setUseLLM] = useState(false);
  const [domain, setDomain] = useState('');
  const [edges, setEdges] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [discoveryMeta, setDiscoveryMeta] = useState(null);
  const [constraints, setConstraints] = useState({ required: [], forbidden: [] });
  const [explanation, setExplanation] = useState(null);

  // Model state
  const [epochs, setEpochs] = useState(120);
  const [modelStatus, setModelStatus] = useState(null);

  // Analysis state
  const [simResult, setSimResult] = useState(null);
  const [ateResult, setAteResult] = useState(null);
  const [optResult, setOptResult] = useState(null);
  const [cfResult, setCfResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [streamLog, setStreamLog] = useState([]);

  const notify = useCallback((type, message, title = '') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const bootstrap = useCallback(async () => {
    setApiStatus('checking');
    try {
      const health = await api.health();
      setApiStatus('online');
      setLlmAvailable(Boolean(health.llm_available));

      const [dsRes, modelRes, histRes] = await Promise.allSettled([
        api.listDatasets(),
        api.getModelStatus(),
        api.getHistory(userEmail),
      ]);

      if (dsRes.status === 'fulfilled' && dsRes.value?.datasets?.length) {
        const list = dsRes.value.datasets;
        setDatasets(list);
        const preferred = list.find((d) => d.id === 'ai_eval_telemetry') || list[0];
        setCurrentDataset(preferred.path);
        setDomain(preferred.domain || '');
        try {
          const prev = await api.previewDataset(preferred.id, 8);
          setPreview(prev);
          setNodes(prev.numeric_columns || []);
        } catch {
          // preview optional
        }
      }

      if (modelRes.status === 'fulfilled') {
        setModelStatus(modelRes.value);
        if (modelRes.value?.edges?.length && edges.length === 0) {
          setEdges(modelRes.value.edges);
          setNodes(modelRes.value.nodes || []);
        }
      }

      if (histRes.status === 'fulfilled' && Array.isArray(histRes.value)) {
        setHistory(histRes.value);
      }
    } catch (err) {
      setApiStatus('offline');
      notify(
        'error',
        `Cannot reach backend at ${getApiUrl()}. If using Hugging Face Spaces, it may be waking up — or point Settings to http://localhost:8000.`,
        'Backend unreachable'
      );
    }
  }, [notify]);

  useEffect(() => {
    bootstrap();
  }, []);

  const allNodes = useMemo(() => {
    const s = new Set(nodes);
    edges.forEach(([u, v]) => {
      s.add(u);
      s.add(v);
    });
    return Array.from(s);
  }, [nodes, edges]);

  const activeDatasetInfo = useMemo(
    () => datasets.find((d) => d.path === currentDataset),
    [datasets, currentDataset]
  );

  const dataStats = useMemo(() => {
    if (preview?.stats && Object.keys(preview.stats).length > 0) return preview.stats;
    return modelStatus?.data_stats || {};
  }, [preview, modelStatus]);

  const handleSelectDataset = async (ds) => {
    setCurrentDataset(ds.path);
    setDomain(ds.domain || '');
    setEdges([]);
    setExplanation(null);
    setDiscoveryMeta(null);
    setConstraints({ required: [], forbidden: [] });
    setSimResult(null);
    setAteResult(null);
    setOptResult(null);
    setCfResult(null);
    try {
      const prev = await api.previewDataset(ds.id, 8);
      setPreview(prev);
      setNodes(prev.numeric_columns || []);
      notify('info', `Loaded ${ds.name} (${prev.rows.toLocaleString()} rows).`);
    } catch (err) {
      notify('error', err.response?.data?.detail || 'Could not preview dataset.');
    }
  };

  const handleUploadFile = async (file) => {
    setLoading(true);
    try {
      const res = await api.uploadDataset(file);
      notify('success', res.message || `Uploaded ${file.name}`);
      const dsList = await api.listDatasets();
      setDatasets(dsList.datasets || []);
      const uploaded = (dsList.datasets || []).find((d) => d.path === res.filename);
      if (uploaded) {
        await handleSelectDataset(uploaded);
      } else {
        setCurrentDataset(res.filename);
        setNodes(res.numeric_columns || []);
      }
    } catch (err) {
      notify('error', err.response?.data?.detail || 'Upload failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDiscover = async () => {
    setLoading(true);
    try {
      const data = await api.discover(
        currentDataset,
        algoMethod,
        useLLM,
        domain || activeDatasetInfo?.domain || 'general dataset',
        constraints
      );
      setEdges(data.edges || []);
      setNodes(data.nodes || []);
      setDiscoveryMeta(data);
      setExplanation(null);
      notify(
        'success',
        `Found ${data.edges?.length ?? 0} directed edges using ${data.method.toUpperCase()}.`,
        'Discovery complete'
      );
    } catch (err) {
      notify('error', err.response?.data?.detail || 'Discovery failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddEdge = (src, dst) => {
    if (edges.some(([u, v]) => u === src && v === dst)) return;
    setEdges((prev) => [...prev, [src, dst]]);
    setConstraints((prev) => ({
      required: [...prev.required.filter(([u, v]) => !(u === src && v === dst)), [src, dst]],
      forbidden: prev.forbidden.filter(([u, v]) => !(u === src && v === dst)),
    }));
    notify('info', `Added edge ${src} → ${dst} (pinned).`);
  };

  const handleRemoveEdge = (src, dst) => {
    setEdges((prev) => prev.filter(([u, v]) => !(u === src && v === dst)));
    setConstraints((prev) => ({
      ...prev,
      required: prev.required.filter(([u, v]) => !(u === src && v === dst)),
    }));
  };

  const handleToggleRequired = (src, dst) => {
    setConstraints((prev) => {
      const exists = prev.required.some(([u, v]) => u === src && v === dst);
      return {
        ...prev,
        required: exists
          ? prev.required.filter(([u, v]) => !(u === src && v === dst))
          : [...prev.required, [src, dst]],
      };
    });
  };

  const handleAddForbidden = (src, dst) => {
    setConstraints((prev) => ({
      ...prev,
      forbidden: prev.forbidden.some(([u, v]) => u === src && v === dst)
        ? prev.forbidden
        : [...prev.forbidden, [src, dst]],
    }));
  };

  const handleRemoveForbidden = (src, dst) => {
    setConstraints((prev) => ({
      ...prev,
      forbidden: prev.forbidden.filter(([u, v]) => !(u === src && v === dst)),
    }));
  };

  const handleExplain = async () => {
    setLoading(true);
    try {
      const res = await api.explain(edges, domain || activeDatasetInfo?.name || 'causal system');
      setExplanation(res);
    } catch (err) {
      notify('error', err.response?.data?.detail || 'Explanation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleTrain = async () => {
    setLoading(true);
    try {
      const res = await api.fitSCM(currentDataset, edges, epochs);
      setModelStatus(res.model);
      notify('success', res.message, 'SCM trained');
    } catch (err) {
      notify('error', err.response?.data?.detail || 'SCM training failed.');
    } finally {
      setLoading(false);
    }
  };

  const refreshHistory = async () => {
    try {
      const h = await api.getHistory(userEmail);
      if (Array.isArray(h)) setHistory(h);
    } catch {
      // non-fatal
    }
  };

  const handleSimulate = async (intervention) => {
    setLoading(true);
    try {
      const res = await api.simulate(intervention, edges, currentDataset, 1000);
      setSimResult(res);
      await api.saveHistory(userEmail, 'simulation', { intervention }, res);
      refreshHistory();
      notify('success', 'Simulated 1,000 calibrated post-intervention draws.');
    } catch (err) {
      notify('error', err.response?.data?.detail || 'Simulation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleComputeATE = async (control, treatment, targetNode) => {
    setLoading(true);
    try {
      const res = await api.ate(control, treatment, targetNode, edges, currentDataset, 2000);
      setAteResult(res);
      await api.saveHistory(userEmail, 'ate', { control, treatment, targetNode }, res);
      refreshHistory();
      notify('success', `Estimated ATE on ${targetNode}: ${res.ate >= 0 ? '+' : ''}${res.ate?.toFixed(3)}`);
    } catch (err) {
      notify('error', err.response?.data?.detail || 'ATE calculation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleOptimize = async (targetNode, targetValue, controlNode) => {
    setLoading(true);
    try {
      const res = await api.optimize(targetNode, targetValue, controlNode, edges, currentDataset);
      setOptResult(res);
      notify(res.has_causal_path ? 'success' : 'info', res.message);
    } catch (err) {
      notify('error', err.response?.data?.detail || 'Optimization failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCounterfactual = async (observation, intervention) => {
    setLoading(true);
    try {
      const res = await api.counterfactual(observation, intervention, edges, currentDataset);
      setCfResult(res);
      await api.saveHistory(userEmail, 'counterfactual', { observation, intervention }, res);
      refreshHistory();
      notify('success', 'Counterfactual computed via Pearl 3-step method.');
    } catch (err) {
      notify('error', err.response?.data?.detail || 'Counterfactual failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleStreamUpdate = async (events, lr) => {
    setLoading(true);
    try {
      const res = await api.streamUpdate(events, lr);
      setStreamLog((prev) => [...prev, { step: prev.length + 1, ...res }]);
      const status = await api.getModelStatus();
      setModelStatus(status);
      notify('success', `Online update #${res.total_stream_updates} applied (loss ${res.avg_loss.toFixed(5)}).`);
    } catch (err) {
      notify('error', err.response?.data?.detail || 'Stream update failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleClearHistory = async () => {
    try {
      await api.clearHistory(userEmail);
      setHistory([]);
      notify('info', 'Analysis history cleared.');
    } catch {
      notify('error', 'Failed to clear history.');
    }
  };

  const handleExportJSON = () => {
    const bundle = {
      exported_at: new Date().toISOString(),
      dataset: currentDataset,
      algorithm: algoMethod,
      edges,
      constraints,
      model_status: modelStatus,
      explanation,
      last_ate: ateResult,
      last_simulation: simResult,
      last_counterfactual: cfResult,
      last_optimization: optResult,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rcie_report_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'Exported JSON causal report.');
  };

  const handleExportPDF = async () => {
    const el = document.getElementById('studio-workspace');
    if (!el) return;
    try {
      const canvas = await html2canvas(el, { backgroundColor: '#09090b', scale: 1.5 });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('l', 'mm', 'a4');
      const props = pdf.getImageProperties(imgData);
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = (props.height * pdfW) / props.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfW, Math.min(pdfH, pdf.internal.pageSize.getHeight()));
      pdf.save(`rcie_snapshot_${Date.now()}.pdf`);
      notify('success', 'Exported PDF snapshot.');
    } catch {
      notify('error', 'PDF export failed.');
    }
  };

  const saveApiEndpoint = () => {
    setApiUrl(apiInput.trim() || DEFAULT_API_URL);
    setShowSettings(false);
    bootstrap();
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      {/* TOP BAR */}
      <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#09090b]/90 backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate('/')}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition"
              title="Back to overview"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-indigo-400" />
              <span className="font-semibold text-sm tracking-tight text-white">RCIE Studio</span>
            </div>

            <button
              onClick={() => setShowSettings(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] transition"
              title="Configure API endpoint"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  apiStatus === 'online'
                    ? 'bg-emerald-400'
                    : apiStatus === 'checking'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-400'
                }`}
              />
              <span className="text-zinc-300">{apiStatus}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowSettings(true)}
              className="p-2 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-zinc-300 transition"
              title="API settings"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleExportJSON}
              className="px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition"
            >
              <FileJson className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden md:inline">JSON</span>
            </button>
            <button
              onClick={handleExportPDF}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export PDF</span>
            </button>
          </div>
        </div>

        {/* SUB-NAV TABS */}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto custom-scrollbar border-t border-white/[0.05]">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-3.5 py-2.5 text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition ${
                  active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-indigo-400' : 'text-zinc-500'}`} />
                {tab.label}
                {active && (
                  <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-indigo-500 rounded-full" />
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* WORKSPACE */}
      <main id="studio-workspace" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'discovery' && (
          <DiscoveryTab
            datasets={datasets}
            currentDataset={currentDataset}
            onSelectDataset={handleSelectDataset}
            preview={preview}
            onUploadFile={handleUploadFile}
            algoMethod={algoMethod}
            setAlgoMethod={setAlgoMethod}
            useLLM={useLLM}
            setUseLLM={setUseLLM}
            domain={domain}
            setDomain={setDomain}
            edges={edges}
            allNodes={allNodes}
            discoveryMeta={discoveryMeta}
            constraints={constraints}
            onAddEdge={handleAddEdge}
            onRemoveEdge={handleRemoveEdge}
            onToggleRequired={handleToggleRequired}
            onAddForbidden={handleAddForbidden}
            onRemoveForbidden={handleRemoveForbidden}
            onRunDiscovery={handleDiscover}
            explanation={explanation}
            onExplain={handleExplain}
            loading={loading}
            llmAvailable={llmAvailable}
            onContinueToModel={() => setActiveTab('model')}
          />
        )}

        {activeTab === 'model' && (
          <ModelTab
            edges={edges}
            epochs={epochs}
            setEpochs={setEpochs}
            modelStatus={modelStatus}
            onTrain={handleTrain}
            loading={loading}
            onContinueToIntervene={() => setActiveTab('intervene')}
          />
        )}

        {activeTab === 'intervene' && (
          <InterveneTab
            allNodes={allNodes}
            dataStats={dataStats}
            modelFitted={Boolean(modelStatus?.is_fitted)}
            recommendedControl={activeDatasetInfo?.recommended_control}
            recommendedTarget={activeDatasetInfo?.recommended_target}
            onSimulate={handleSimulate}
            onComputeATE={handleComputeATE}
            onOptimize={handleOptimize}
            simResult={simResult}
            ateResult={ateResult}
            optResult={optResult}
            loading={loading}
          />
        )}

        {activeTab === 'counterfactual' && (
          <CounterfactualTab
            allNodes={allNodes}
            dataStats={dataStats}
            preview={preview}
            onRunCounterfactual={handleCounterfactual}
            cfResult={cfResult}
            history={history}
            onClearHistory={handleClearHistory}
            loading={loading}
          />
        )}

        {activeTab === 'stream' && (
          <StreamTab
            allNodes={allNodes}
            dataStats={dataStats}
            preview={preview}
            modelFitted={Boolean(modelStatus?.is_fitted)}
            onStreamUpdate={handleStreamUpdate}
            streamLog={streamLog}
            loading={loading}
          />
        )}
      </main>

      {/* API SETTINGS MODAL */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#111114] p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-semibold text-white">Backend API Endpoint</h3>
            <p className="text-xs text-zinc-400">
              Defaults to <span className="font-mono text-zinc-200">{DEFAULT_API_URL}</span>. For local development, point this to <span className="font-mono text-zinc-200">http://localhost:8000</span>.
            </p>
            <input
              type="text"
              value={apiInput}
              onChange={(e) => setApiInput(e.target.value)}
              className="w-full rounded-lg bg-zinc-900 border border-white/[0.12] px-3 py-2 text-xs font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowSettings(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={saveApiEndpoint}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              >
                Save &amp; Reconnect
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
