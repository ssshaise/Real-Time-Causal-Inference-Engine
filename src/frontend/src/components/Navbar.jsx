import { useNavigate, useLocation } from 'react-router-dom';
import { GitBranch, Github, ArrowUpRight } from 'lucide-react';

export default function Navbar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-[#09090b]/80 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-5 h-16 flex items-center justify-between">
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-2.5 text-left group"
        >
          <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center group-hover:bg-indigo-500/25 transition">
            <GitBranch className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-semibold tracking-tight text-white text-sm">RCIE</span>
            <span className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/[0.05] text-zinc-400 border border-white/[0.07]">
              v2.0
            </span>
          </div>
        </button>

        <nav className="hidden md:flex items-center gap-1 text-xs font-medium">
          <button
            onClick={() => navigate('/')}
            className={`px-3 py-1.5 rounded-lg transition ${
              pathname === '/' ? 'text-white bg-white/[0.06]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => navigate('/architecture')}
            className={`px-3 py-1.5 rounded-lg transition ${
              pathname === '/architecture' ? 'text-white bg-white/[0.06]' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Architecture &amp; Diff
          </button>
          <a
            href="https://github.com/ssshaise/Real-Time-Causal-Inference-Engine"
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-white transition inline-flex items-center gap-1.5"
          >
            <Github className="w-3.5 h-3.5" />
            GitHub
          </a>
        </nav>

        <button
          onClick={() => navigate('/dashboard')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition shadow-sm shadow-indigo-950"
        >
          Open Studio
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
