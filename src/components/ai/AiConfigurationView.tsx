import React, { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { DISABLED_UNVERIFIED_MODELS, FREE_GEMINI_MODEL_OPTIONS } from '../../ai/data/defaultAiState';
import {
  AiConfiguration,
  AiConnectionStatus,
  AiProviderKind,
  AiThinkingLevel,
  FreeGeminiModelId,
} from '../../ai/types';
import { formatTimeShort } from './AiStatusBadge';

interface AiConfigurationViewProps {
  config: AiConfiguration;
  connectionStatus: AiConnectionStatus;
  isCheckingConnection: boolean;
  onUpdateConfig: (patch: Partial<AiConfiguration>) => void;
  onCheckConnection: () => void;
  onPauseAi: (reason: string) => void;
  onResumeAi: () => void;
}

export const AiConfigurationView: React.FC<AiConfigurationViewProps> = ({
  config,
  connectionStatus,
  isCheckingConnection,
  onUpdateConfig,
  onCheckConnection,
  onPauseAi,
  onResumeAi,
}) => {
  const [pauseNote, setPauseNote] = useState(config.pauseReason ?? 'Paused manually by Owner.');

  return (
    <div className="space-y-5">
      {/* Connection Status Card */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              {connectionStatus.connected ? (
                <CheckCircle2 className="h-4 w-4 text-[#3d7a52] shrink-0" />
              ) : (
                <WifiOff className="h-4 w-4 text-[#b35c3b] shrink-0" />
              )}
              <h3 className="text-sm font-bold text-[#3b332b]">
                AI Connection Status — {connectionStatus.connected ? 'Connected' : 'Not Connected / Unverified'}
              </h3>
            </div>
            <p className="text-xs text-[#4f453b]">{connectionStatus.message}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[#6e6357] tabular-nums">
              <span>
                Server Key Detected:{' '}
                <strong className="text-[#3b332b]">{connectionStatus.hasApiKey ? 'Yes' : 'No'}</strong>
              </span>
              <span>·</span>
              <span>
                Last Checked: <strong className="text-[#3b332b]">{formatTimeShort(connectionStatus.checkedAt)}</strong>
              </span>
              {connectionStatus.latencyMs !== undefined && (
                <>
                  <span>·</span>
                  <span>
                    Latency: <strong className="text-[#3b332b]">{connectionStatus.latencyMs} ms</strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isCheckingConnection}
            onClick={onCheckConnection}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isCheckingConnection ? 'animate-spin' : ''}`} />
            <span>{isCheckingConnection ? 'Checking…' : 'Check Connection'}</span>
          </button>
        </div>

        <div className="mt-3 rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-[11px] text-[#5c5146]">
          <strong className="text-[#3b332b]">Security &amp; Rp0 Mandate:</strong>{' '}
          <code>GEMINI_API_KEY</code> is managed strictly server-side via environment / Secrets configuration and never enters browser UI or client storage. Only verified Rp0 Free-Tier Gemini (<code>gemini-3.1-flash-lite</code>) or offline Local Mock execution are permitted.
        </div>
      </div>

      {/* Provider & Shared Model Config */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-[#ece3d2] pb-2.5">
            <Cpu className="h-4 w-4 text-[#5c8d6d]" />
            <h3 className="text-sm font-bold text-[#3b332b]">Shared Company AI Model &amp; Provider</h3>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-[#3b332b]">Execution Provider</div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(
                [
                  {
                    id: 'gemini_free' as AiProviderKind,
                    title: 'Google Gemini Free Tier',
                    desc: 'Server-proxied @google/genai Free Tier (Rp0, requires GEMINI_API_KEY on server).',
                  },
                  {
                    id: 'mock_local' as AiProviderKind,
                    title: 'Local Mock Provider',
                    desc: 'Offline deterministic Rp0 persona simulation (works without API key).',
                  },
                ] as const
              ).map((opt) => {
                const selected = config.providerKind === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateConfig({ providerKind: opt.id })}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      selected
                        ? 'border-[#5c8d6d] bg-[#eef7f0]'
                        : 'border-[#dfd4c0] bg-[#faf4e8] hover:bg-[#f2e8d5]'
                    }`}
                  >
                    <div className="text-xs font-bold text-[#3b332b]">{opt.title}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#5c5146]">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3b332b]">
              Shared Free-Tier Model (Applied to All AI Employees)
              <select
                value={config.modelId}
                onChange={(e) => onUpdateConfig({ modelId: e.target.value as FreeGeminiModelId })}
                className="mt-1.5 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-semibold text-[#3b332b]"
              >
                {FREE_GEMINI_MODEL_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
                {DISABLED_UNVERIFIED_MODELS.map((m) => (
                  <option key={m.id} value={m.id} disabled>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-[11px] text-[#6e6357]">
              {FREE_GEMINI_MODEL_OPTIONS.find((m) => m.id === config.modelId)?.description} Paid and unverified models (including <code>gemini-4-hydrogen</code>) are strictly blocked to guarantee Rp0 cost.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Reasoning Thinking Level</span>
              <select
                value={config.thinkingLevel}
                onChange={(e) => onUpdateConfig({ thinkingLevel: e.target.value as AiThinkingLevel })}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
              >
                <option value="MINIMAL">MINIMAL (Lowest Latency)</option>
                <option value="LOW">LOW (Fast &amp; Low Quota Cost)</option>
                <option value="MEDIUM">MEDIUM (Balanced)</option>
                <option value="HIGH">HIGH (Deep Reasoning)</option>
              </select>
            </label>

            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Request Timeout (ms)</span>
              <input
                type="number"
                min={3000}
                max={60000}
                step={1000}
                value={config.timeoutMs}
                onChange={(e) => onUpdateConfig({ timeoutMs: Number(e.target.value) || 25000 })}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
              />
            </label>
          </div>
        </div>

        {/* Quota Caps & Manual Pause/Resume */}
        <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-[#ece3d2] pb-2.5">
            <ShieldAlert className="h-4 w-4 text-[#c87653]" />
            <h3 className="text-sm font-bold text-[#3b332b]">Free Tier Quota Guardrails</h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Company Daily Request Cap</span>
              <input
                type="number"
                min={1}
                max={1500}
                value={config.maxRequestsPerDay}
                onChange={(e) => onUpdateConfig({ maxRequestsPerDay: Number(e.target.value) || 200 })}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
              />
            </label>

            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Per-Employee Daily Cap</span>
              <input
                type="number"
                min={1}
                max={500}
                value={config.maxRequestsPerEmployeePerDay}
                onChange={(e) =>
                  onUpdateConfig({ maxRequestsPerEmployeePerDay: Number(e.target.value) || 30 })
                }
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
              />
            </label>

            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Per-Minute Rate Cap (RPM)</span>
              <input
                type="number"
                min={1}
                max={30}
                value={config.maxRequestsPerMinute}
                onChange={(e) => onUpdateConfig({ maxRequestsPerMinute: Number(e.target.value) || 10 })}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
              />
            </label>
          </div>

          <div
            className={`rounded-xl border p-3.5 text-xs ${
              config.isPaused
                ? 'border-[#e6c299] bg-[#fdf1e3] text-[#874813]'
                : 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]'
            }`}
          >
            <div className="font-bold">
              Processing State: {config.isPaused ? 'PAUSED (Requests Queued)' : 'ACTIVE (Ready)'}
            </div>
            {config.isPaused && config.pauseReason && (
              <p className="mt-1 text-[11px]">{config.pauseReason}</p>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {config.isPaused ? (
                <button
                  type="button"
                  onClick={onResumeAi}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  <span>Resume AI Processing</span>
                </button>
              ) : (
                <>
                  <input
                    type="text"
                    value={pauseNote}
                    onChange={(e) => setPauseNote(e.target.value)}
                    placeholder="Pause reason…"
                    className="flex-1 rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1 text-xs text-[#3b332b]"
                  />
                  <button
                    type="button"
                    onClick={() => onPauseAi(pauseNote)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#c87653] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b26241]"
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    <span>Pause AI</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
