import axios from 'axios';

// Honors VITE_API_URL for local development, falls back to the deployed HF Space
export const DEFAULT_API_URL = (
  import.meta.env.VITE_API_URL || 'https://ssshaise-rcie.hf.space'
).replace(/\/$/, '');

let currentApiUrl = DEFAULT_API_URL;

export const getApiUrl = () => currentApiUrl;
export const setApiUrl = (url: string) => {
  currentApiUrl = (url || DEFAULT_API_URL).replace(/\/$/, '');
};

export type Edge = [string, string];

export interface Constraints {
  required: Edge[];
  forbidden: Edge[];
}

export interface DatasetInfo {
  id: string;
  name: string;
  domain: string;
  description: string;
  path: string;
  is_builtin: boolean;
  columns: string[];
  row_count: number;
  recommended_control?: string;
  recommended_target?: string;
}

const client = () => axios.create({ baseURL: currentApiUrl, timeout: 120000 });

export const api = {
  health: async () => {
    const res = await client().get('/health', { timeout: 10000 });
    return res.data;
  },

  rootStatus: async () => {
    const res = await client().get('/', { timeout: 10000 });
    return res.data;
  },

  getModelStatus: async () => {
    const res = await client().get('/model/status');
    return res.data;
  },

  listDatasets: async () => {
    const res = await client().get('/datasets');
    return res.data;
  },

  previewDataset: async (datasetId: string, limit = 8) => {
    const res = await client().get(`/datasets/${encodeURIComponent(datasetId)}/preview`, {
      params: { limit },
    });
    return res.data;
  },

  uploadDataset: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await client().post('/upload', formData);
    return res.data;
  },

  discover: async (
    datasetPath: string,
    method: string,
    useLLM: boolean = false,
    domain: string = 'general dataset',
    userConstraints: Constraints = { required: [], forbidden: [] }
  ) => {
    const res = await client().post('/discover', {
      dataset_path: datasetPath,
      method,
      use_llm: useLLM,
      domain,
      user_constraints: userConstraints,
    });
    return res.data;
  },

  explain: async (edges: Edge[], context: string = 'decision system') => {
    const res = await client().post('/explain', { edges, context });
    return res.data;
  },

  fitSCM: async (datasetPath: string, edges: Edge[], epochs: number) => {
    const res = await client().post('/fit_scm', {
      dataset_path: datasetPath,
      dag_edges: edges,
      epochs,
    });
    return res.data;
  },

  counterfactual: async (
    observation: Record<string, number>,
    intervention: Record<string, number>,
    edges: Edge[],
    datasetPath: string
  ) => {
    const res = await client().post('/counterfactual', {
      observation,
      intervention,
      dag_edges: edges,
      dataset_path: datasetPath,
    });
    return res.data;
  },

  simulate: async (
    intervention: Record<string, number>,
    edges: Edge[],
    datasetPath: string,
    nSamples = 1000
  ) => {
    const res = await client().post('/simulate', {
      intervention,
      n_samples: nSamples,
      dag_edges: edges,
      dataset_path: datasetPath,
    });
    return res.data;
  },

  ate: async (
    control: Record<string, number>,
    treatment: Record<string, number>,
    targetNode: string,
    edges: Edge[],
    datasetPath: string,
    nSamples = 2000
  ) => {
    const res = await client().post('/ate', {
      control,
      treatment,
      target_node: targetNode,
      n_samples: nSamples,
      dag_edges: edges,
      dataset_path: datasetPath,
    });
    return res.data;
  },

  optimize: async (
    targetNode: string,
    targetValue: number,
    controlNode: string,
    edges: Edge[],
    datasetPath: string
  ) => {
    const res = await client().post('/optimize', {
      target_node: targetNode,
      target_value: targetValue,
      control_node: controlNode,
      dag_edges: edges,
      dataset_path: datasetPath,
    });
    return res.data;
  },

  streamUpdate: async (events: Record<string, number>[], lr = 0.005) => {
    const res = await client().post('/stream/update', { events, lr });
    return res.data;
  },

  saveHistory: async (email: string, type: string, inputs: any, results: any) => {
    await client().post('/history/save', { email, type, inputs, results });
  },

  getHistory: async (email: string) => {
    const res = await client().get(`/history/${encodeURIComponent(email)}`);
    return res.data;
  },

  clearHistory: async (email: string) => {
    await client().delete(`/history/${encodeURIComponent(email)}`);
  },
};
