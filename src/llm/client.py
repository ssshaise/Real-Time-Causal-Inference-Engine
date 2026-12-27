import json
import logging
import os
from typing import Dict, List, Tuple

import networkx as nx
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)


class CausalLLM:
    """Optional Gemini-powered domain prior extraction & narrative explanation."""

    def __init__(self, model_name: str = None):
        self.api_key = os.getenv("GEMINI_API_KEY")
        self.model_name = model_name or os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
        self._backend = None
        self._client = None

        if not self.api_key:
            logger.info("GEMINI_API_KEY not set. Using deterministic structural fallback.")
            return

        # Prefer modern google-genai SDK if available, else fall back to google-generativeai
        try:
            from google import genai

            self._client = genai.Client(api_key=self.api_key)
            self._backend = "google-genai"
            logger.info("Initialized google-genai client (%s)", self.model_name)
            return
        except ImportError:
            pass
        except Exception as exc:
            logger.warning("Failed to initialize google-genai: %s", exc)

        try:
            import google.generativeai as genai

            genai.configure(api_key=self.api_key)
            self._client = genai.GenerativeModel(self.model_name)
            self._backend = "google-generativeai"
            logger.info("Initialized legacy google-generativeai client (%s)", self.model_name)
        except ImportError:
            logger.info("No Gemini SDK installed. Using deterministic structural fallback.")
        except Exception as exc:
            logger.warning("Failed to initialize Gemini SDK: %s", exc)

    @property
    def is_live(self) -> bool:
        return self._backend is not None

    def _generate(self, prompt: str) -> str:
        if self._backend == "google-genai":
            response = self._client.models.generate_content(
                model=self.model_name, contents=prompt
            )
            return response.text or ""
        if self._backend == "google-generativeai":
            response = self._client.generate_content(prompt)
            return response.text or ""
        raise RuntimeError("No live Gemini backend configured.")

    def _structural_fallback_explanation(self, graph: nx.DiGraph, context: str) -> str:
        """Deterministic graph-theory summary when no LLM API key is configured."""
        roots = sorted([n for n in graph.nodes() if graph.in_degree(n) == 0 and graph.out_degree(n) > 0])
        sinks = sorted([n for n in graph.nodes() if graph.out_degree(n) == 0 and graph.in_degree(n) > 0])
        mediators = sorted([n for n in graph.nodes() if graph.in_degree(n) > 0 and graph.out_degree(n) > 0])
        isolated = sorted([n for n in graph.nodes() if graph.degree(n) == 0])

        lines = [
            f"Structural summary for {context} ({graph.number_of_nodes()} variables, {graph.number_of_edges()} directed edges)."
        ]
        if roots:
            lines.append(f"Primary root levers: {', '.join(roots)}.")
        if mediators:
            lines.append(f"Key mediating mechanisms: {', '.join(mediators)}.")
        if sinks:
            lines.append(f"Downstream outcome nodes: {', '.join(sinks)}.")
        if isolated:
            lines.append(f"Disconnected variables (no detected edges): {', '.join(isolated)}.")

        # Mention up to 5 direct causal chains
        sample_edges = [f"{u} → {v}" for u, v in list(graph.edges())[:6]]
        if sample_edges:
            lines.append(f"Sample causal links: {'; '.join(sample_edges)}.")

        lines.append(
            "Tip: configure GEMINI_API_KEY in the backend environment to unlock LLM-generated domain narratives and prior extraction."
        )
        return " ".join(lines)

    def explain_graph_structured(self, graph: nx.DiGraph, context: str = "system") -> Dict:
        """Return both narrative explanation and structured node roles."""
        roots = sorted([n for n in graph.nodes() if graph.in_degree(n) == 0 and graph.out_degree(n) > 0])
        sinks = sorted([n for n in graph.nodes() if graph.out_degree(n) == 0 and graph.in_degree(n) > 0])
        mediators = sorted([n for n in graph.nodes() if graph.in_degree(n) > 0 and graph.out_degree(n) > 0])
        source = "fallback"

        if graph.number_of_edges() == 0:
            narrative = "The causal graph currently has no directed edges. Try lowering the PC alpha threshold, switching algorithms, or adding domain constraints."
        elif self.is_live:
            edges = list(graph.edges())
            prompt = (
                f"You are a principal causal inference scientist. "
                f"Analyze this directed acyclic graph (DAG) for '{context}': {edges}. "
                f"Explain the root drivers, mediating mechanisms, and actionable levers in under 150 words. "
                f"Be direct, avoid hype, and note if any relationships may be confounded."
            )
            try:
                narrative = self._generate(prompt).strip()
                source = f"gemini:{self.model_name}"
            except Exception as exc:
                logger.warning("Gemini explain call failed: %s", exc)
                narrative = self._structural_fallback_explanation(graph, context)
        else:
            narrative = self._structural_fallback_explanation(graph, context)

        return {
            "narrative": narrative,
            "source": source,
            "root_causes": roots,
            "mediators": mediators,
            "outcomes": sinks,
        }

    def explain_graph(self, graph: nx.DiGraph, context: str = "generic system") -> str:
        return self.explain_graph_structured(graph, context=context)["narrative"]

    def suggest_priors(
        self, domain_description: str, variables: List[str]
    ) -> List[Tuple[str, str]]:
        """Suggest likely causal edges from domain knowledge when Gemini is configured."""
        if not self.is_live or len(variables) < 2:
            return []

        prompt = (
            f"Domain: {domain_description}\n"
            f"Variables: {variables}\n\n"
            f"List only high-confidence directed causal relationships [Cause, Effect] "
            f"strictly using variable names from the list above. Do not create cycles.\n"
            f'Return ONLY raw JSON like: [["VarA", "VarB"], ["VarB", "VarC"]]'
        )
        try:
            content = self._generate(prompt).strip()
            if content.startswith("```"):
                content = content.split("\n", 1)[1]
                if "```" in content:
                    content = content.rsplit("```", 1)[0]
            edges_list = json.loads(content.strip())
            valid = set(variables)
            return [
                (e[0], e[1])
                for e in edges_list
                if isinstance(e, list) and len(e) == 2 and e[0] in valid and e[1] in valid and e[0] != e[1]
            ]
        except Exception as exc:
            logger.warning("Gemini prior extraction failed: %s", exc)
            return []
