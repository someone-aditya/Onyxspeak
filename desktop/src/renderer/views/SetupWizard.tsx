import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Brain,
  CheckCircle2,
  Cpu,
  ExternalLink,
  HardDrive,
  Mic,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  normalizeDesktopAppState,
  normalizeLocalRuntimes,
} from "../../../../shared/state-normalizer";
import type {
  AppSettings,
  LocalRuntimeDiagnostic,
  OperatingMode,
  ProviderId,
} from "../../../../shared/types";
import { LazyDesktopFace } from "../components/LazyDesktopFace";
import { OnyxLogo } from "../components/ui/OnyxLogo";
import { Button, Card, InlineAlert, Input, StatusTag } from "../components/ui/Primitives";
import type { DesktopAppState } from "../types";

interface SetupWizardProps {
  state: DesktopAppState;
  localRuntimes: { ollama: LocalRuntimeDiagnostic; lmstudio: LocalRuntimeDiagnostic } | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onSaveApiKey: (
    providerId: ProviderId,
    apiKey: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onTestProvider: (
    providerId: ProviderId,
  ) => Promise<{ ok: boolean; message: string; latencyMs: number }>;
  onProbeLocalRuntimes: () => Promise<void>;
  onOpenExternalUrl: (url: string) => Promise<void>;
  onComplete: () => Promise<void>;
  onSkip: () => Promise<void>;
}

const STEPS = [
  "Welcome",
  "Capabilities",
  "AI Mode",
  "Provider",
  "Model",
  "Voice",
  "Memory",
  "Review",
  "Launch",
] as const;

export function SetupWizard({
  state: rawState,
  localRuntimes: rawLocalRuntimes,
  onUpdateSettings,
  onSaveApiKey,
  onTestProvider,
  onProbeLocalRuntimes,
  onOpenExternalUrl,
  onComplete,
  onSkip,
}: SetupWizardProps) {
  const safeState = normalizeDesktopAppState(rawState);
  const safeRuntimes = rawLocalRuntimes ? normalizeLocalRuntimes(rawLocalRuntimes) : null;

  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<OperatingMode>(safeState.settings.operatingMode);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>(
    safeState.settings.activeProviderId,
  );
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [testFeedback, setTestFeedback] = useState<string | null>(null);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [testingKey, setTestingKey] = useState(false);
  const [probing, setProbing] = useState(false);
  const [savingStep, setSavingStep] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [modelDraft, setModelDraft] = useState(safeState.settings.activeModelId);
  const [ttsEnabled, setTtsEnabled] = useState(safeState.settings.voice.ttsEnabled);
  const [bargeIn, setBargeIn] = useState(safeState.settings.voice.bargeInEnabled);
  const [memoryEnabled, setMemoryEnabled] = useState(safeState.settings.memoryEnabled);

  const activeProvider = safeState.providers[selectedProvider] ?? safeState.providers.ollama;
  const cachedModels = safeState.cachedModels[selectedProvider] ?? [];

  const handleModeSelect = async (nextMode: OperatingMode) => {
    setWizardError(null);
    setMode(nextMode);
    const nextProvider: ProviderId =
      nextMode === "offline" && activeProvider.kind === "cloud" ? "ollama" : selectedProvider;
    setSelectedProvider(nextProvider);
    const nextProviderConfig = safeState.providers[nextProvider] ?? safeState.providers.ollama;
    if (nextMode === "offline" && activeProvider.kind === "cloud") {
      setModelDraft(nextProviderConfig.defaultModel);
    }
    try {
      await onUpdateSettings({
        operatingMode: nextMode,
        activeProviderId: nextProvider,
      });
    } catch (err) {
      setWizardError(
        err instanceof Error ? err.message : "Could not save operating mode selection.",
      );
    }
  };

  const handleSaveAndTestKey = async () => {
    setTestFeedback(null);
    setWizardError(null);
    setTestingKey(true);
    try {
      if (apiKeyDraft.trim()) {
        const saveRes = await onSaveApiKey(selectedProvider, apiKeyDraft.trim());
        if (!saveRes.ok) {
          setTestFeedback(saveRes.error || "Could not save key.");
          return;
        }
        setApiKeyDraft("");
      }
      const res = await onTestProvider(selectedProvider);
      setTestFeedback(res.message);
    } catch (err) {
      setTestFeedback(err instanceof Error ? err.message : "Connection test failed.");
    } finally {
      setTestingKey(false);
    }
  };

  const handleProbe = async () => {
    setProbing(true);
    setWizardError(null);
    try {
      await onProbeLocalRuntimes();
    } catch (err) {
      setWizardError(
        err instanceof Error
          ? err.message
          : "Local runtime probe failed. Check whether Ollama or LM Studio is running.",
      );
    } finally {
      setProbing(false);
    }
  };

  const handleStepForward = async () => {
    setWizardError(null);
    setSavingStep(true);
    try {
      if (step === 2) {
        await onUpdateSettings({ operatingMode: mode, activeProviderId: selectedProvider });
      } else if (step === 4 && modelDraft.trim()) {
        await onUpdateSettings({
          activeProviderId: selectedProvider,
          activeModelId: modelDraft.trim(),
        });
      } else if (step === 5) {
        await onUpdateSettings({
          voice: { ...safeState.settings.voice, ttsEnabled, bargeInEnabled: bargeIn },
        });
      } else if (step === 6) {
        await onUpdateSettings({ memoryEnabled });
      }
      setStep((s) => Math.min(STEPS.length - 1, s + 1));
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : "Could not save step configuration.");
    } finally {
      setSavingStep(false);
    }
  };

  const handleFinish = async (action: () => Promise<void>) => {
    setWizardError(null);
    setCompleting(true);
    try {
      await action();
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : "Could not complete initial setup.");
    } finally {
      setCompleting(false);
    }
  };

  return (
    <div className="flex min-h-screen w-screen flex-col items-center justify-center bg-[#060709] p-6 text-[#E2E8F0]">
      <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-[#262A33] bg-[#0F1014] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262A33] px-6 py-4">
          <div className="flex items-center gap-3">
            <OnyxLogo size={20} />
            <span className="font-display text-sm font-bold tracking-[0.22em]">ONYX SETUP</span>
            <StatusTag tone="cyan">
              Step {step + 1} / {STEPS.length} · {STEPS[step]}
            </StatusTag>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={completing || savingStep}
            onClick={() => void handleFinish(onSkip)}
          >
            Skip optional setup
          </Button>
        </div>

        <div
          role="progressbar"
          aria-valuenow={step + 1}
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-label="Setup wizard progress"
          className="grid grid-cols-9 gap-1.5 bg-[#060709] px-6 py-2.5"
        >
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => idx <= step && setStep(idx)}
              disabled={idx > step || savingStep || completing}
              title={label}
              className={`h-1.5 rounded-full transition-colors ${
                idx <= step ? "bg-[#38BDF8] cursor-pointer" : "bg-[#262A33] cursor-default"
              }`}
            />
          ))}
        </div>

        <div className="min-h-[390px] p-6 sm:p-8">
          {wizardError && (
            <div className="mb-5">
              <InlineAlert tone="error" onDismiss={() => setWizardError(null)}>
                {wizardError}
              </InlineAlert>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
            >
              {step === 0 && (
                <div className="grid items-center gap-6 md:grid-cols-2">
                  <div className="space-y-4">
                    <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                      1 · Welcome to ONYX
                    </div>
                    <h1 className="font-display text-3xl font-bold tracking-tight text-[#E4E7EC]">
                      Beyond Commands. Beyond Ordinary.
                    </h1>
                    <p className="text-sm leading-relaxed text-[#94A3B8]">
                      ONYX is your installed personal AI desktop assistant. Conversations, memory,
                      API keys, and Creator Studio workspaces remain on your computer. Configure how
                      ONYX thinks and listens in a few focused steps.
                    </p>
                  </div>
                  <div className="h-[290px] overflow-hidden rounded-xl border border-[#262A33] bg-[#060709]">
                    <LazyDesktopFace
                      state="idle"
                      speechAmplitude={0}
                      customization={safeState.settings.faceCustomization}
                      compact
                      interactiveControls={false}
                    />
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-5">
                  <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                    2 · What ONYX Can Do
                  </div>
                  <h2 className="font-display text-2xl font-bold">One local desktop ecosystem</h2>
                  <div className="grid gap-4 sm:grid-cols-3">
                    {[
                      {
                        icon: Bot,
                        title: "Voice & Digital Face",
                        body: "Speak, dictate documents, interrupt mid-reply, and enable local Whisper STT.",
                      },
                      {
                        icon: Rocket,
                        title: "Mission Control & Studio",
                        body: "Run agent queues with approval gates and build real websites, apps, or games.",
                      },
                      {
                        icon: ShieldCheck,
                        title: "Online, Offline & Auto",
                        body: "Connect Gemini, OpenRouter, or local Ollama & LM Studio with OS-encrypted key storage.",
                      },
                    ].map(({ icon: Icon, title, body }) => (
                      <Card key={title} variant="inset" className="p-4 space-y-2.5">
                        <Icon className="size-5 text-[#38BDF8]" />
                        <div className="font-display font-semibold text-sm text-[#E4E7EC]">
                          {title}
                        </div>
                        <p className="text-xs leading-relaxed text-[#94A3B8]">{body}</p>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-5">
                  <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                    3 · Select AI Operating Mode
                  </div>
                  <h2 className="font-display text-2xl font-bold">Choose where inference runs</h2>
                  <div className="grid gap-4 md:grid-cols-3">
                    {(
                      [
                        {
                          id: "online" as const,
                          icon: Wifi,
                          title: "Online Mode",
                          desc: "Uses your configured cloud provider API key (Gemini, OpenRouter, or Custom).",
                        },
                        {
                          id: "offline" as const,
                          icon: WifiOff,
                          title: "Offline Mode",
                          desc: "Strict local-only routing via Ollama or LM Studio on localhost. Cloud calls are blocked.",
                        },
                        {
                          id: "auto" as const,
                          icon: Cpu,
                          title: "Auto Mode",
                          desc: "Uses your preferred provider; local fallback stays off unless you explicitly opt in.",
                        },
                      ] as const
                    ).map(({ id, icon: Icon, title, desc }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => void handleModeSelect(id)}
                        className={`rounded-xl border p-5 text-left transition-colors ${
                          mode === id
                            ? id === "offline"
                              ? "border-[#A78BFA] bg-[#A78BFA]/10"
                              : "border-[#38BDF8] bg-[#38BDF8]/10"
                            : "border-[#262A33] bg-[#060709] hover:border-[#38BDF8]/50"
                        }`}
                      >
                        <Icon
                          className={`size-5 ${id === "offline" ? "text-[#A78BFA]" : "text-[#38BDF8]"}`}
                        />
                        <div className="mt-3 font-display font-semibold text-[#E4E7EC]">
                          {title}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">{desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                    4 · Configure an AI Provider
                  </div>
                  <h2 className="font-display text-2xl font-bold">
                    Connect cloud APIs or local runtimes
                  </h2>

                  <div className="flex flex-wrap gap-2">
                    {Object.values(safeState.providers)
                      .filter((p) => (mode === "offline" ? p.kind === "local" : true))
                      .map((p) => (
                        <Button
                          key={p.id}
                          variant={selectedProvider === p.id ? "accent-outline" : "secondary"}
                          size="sm"
                          onClick={() => {
                            setSelectedProvider(p.id);
                            setModelDraft(p.defaultModel);
                            setTestFeedback(null);
                            setWizardError(null);
                          }}
                        >
                          {p.name}
                        </Button>
                      ))}
                  </div>

                  {activeProvider.kind === "cloud" ? (
                    <Card variant="inset" className="p-5 space-y-3">
                      <div className="text-xs text-[#94A3B8]">
                        API keys are encrypted in your OS credential vault (
                        {safeState.vaultStatus.backendName}).
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          type="password"
                          value={apiKeyDraft}
                          onChange={(e) => setApiKeyDraft(e.target.value)}
                          placeholder={
                            activeProvider.hasApiKey
                              ? "Key stored encrypted (paste to replace)"
                              : `Paste ${activeProvider.name} API key...`
                          }
                          className="flex-1 bg-[#0F1014]"
                        />
                        <Button
                          variant="primary"
                          loading={testingKey}
                          onClick={() => void handleSaveAndTestKey()}
                        >
                          Save &amp; Test
                        </Button>
                      </div>
                      {testFeedback && <InlineAlert tone="info">{testFeedback}</InlineAlert>}
                    </Card>
                  ) : (
                    <Card variant="inset" className="p-5 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-medium text-[#E2E8F0]">
                          Installing ONYX does not bundle local models automatically.
                        </div>
                        <Button size="sm" loading={probing} onClick={() => void handleProbe()}>
                          {!probing && <RefreshCw className="size-3.5" />}
                          Check Runtime
                        </Button>
                      </div>
                      <ol className="list-decimal space-y-1 pl-4 text-[#94A3B8]">
                        <li>Install Ollama or LM Studio on your computer.</li>
                        <li>
                          Download a compatible model inside Ollama, LM Studio, or ONYX AI Models.
                        </li>
                        <li>Start the local runtime and select Offline Mode.</li>
                      </ol>
                      <div className="flex flex-wrap gap-4 pt-1">
                        <button
                          type="button"
                          onClick={() => void onOpenExternalUrl("https://ollama.com/download")}
                          className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                        >
                          Ollama Official Download <ExternalLink className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onOpenExternalUrl("https://lmstudio.ai/")}
                          className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                        >
                          LM Studio Official Website <ExternalLink className="size-3" />
                        </button>
                      </div>
                      {safeRuntimes ? (
                        <div className="rounded border border-[#262A33] bg-[#0F1014] p-2.5 font-mono text-[11px] text-[#94A3B8]">
                          Ollama:{" "}
                          {safeRuntimes.ollama.connected
                            ? `Running (${safeRuntimes.ollama.models.length} models)`
                            : safeRuntimes.ollama.error
                              ? `Offline (${safeRuntimes.ollama.error})`
                              : "Offline"}{" "}
                          · LM Studio:{" "}
                          {safeRuntimes.lmstudio.connected
                            ? `Running (${safeRuntimes.lmstudio.models.length} models)`
                            : safeRuntimes.lmstudio.error
                              ? `Offline (${safeRuntimes.lmstudio.error})`
                              : "Offline"}
                        </div>
                      ) : (
                        <div className="rounded border border-[#262A33] bg-[#0F1014] p-2.5 font-mono text-[11px] text-[#94A3B8]">
                          Local runtime status not checked yet. Click Check Runtime to probe Ollama
                          or LM Studio on localhost.
                        </div>
                      )}
                    </Card>
                  )}
                </div>
              )}

              {step === 4 && (
                <div className="space-y-5">
                  <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                    5 · Choose a Default Model
                  </div>
                  <h2 className="font-display text-2xl font-bold">
                    Select your starting model for {activeProvider.name}
                  </h2>
                  <Card variant="inset" className="p-5 space-y-3 text-xs">
                    <label className="block text-[#94A3B8]">Active Model Identifier</label>
                    <Input
                      value={modelDraft}
                      onChange={(e) => setModelDraft(e.target.value)}
                      placeholder={
                        activeProvider.kind === "local"
                          ? "e.g. llama3.2:3b"
                          : "e.g. gemini-2.5-flash"
                      }
                      className="bg-[#0F1014] font-mono"
                    />
                    {cachedModels.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        {cachedModels.slice(0, 8).map((m) => (
                          <Button
                            key={m.id}
                            size="sm"
                            variant={modelDraft === m.id ? "accent-outline" : "secondary"}
                            onClick={() => setModelDraft(m.id)}
                            className="font-mono"
                          >
                            {m.id}
                          </Button>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              )}

              {step === 5 && (
                <div className="space-y-5">
                  <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                    6 · Configure Voice Permissions
                  </div>
                  <h2 className="font-display text-2xl font-bold">
                    Spoken replies &amp; microphone interruption
                  </h2>
                  <div className="space-y-3 text-xs">
                    <label className="flex items-center justify-between rounded-xl border border-[#262A33] bg-[#060709] p-4 cursor-pointer">
                      <div className="flex items-center gap-3">
                        <Mic className="size-4 text-[#38BDF8]" />
                        <div>
                          <div className="font-medium text-[#E2E8F0]">
                            Speak ONYX responses aloud (OS TTS)
                          </div>
                          <div className="text-[#94A3B8]">
                            Uses your computer&apos;s built-in text-to-speech engine.
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={ttsEnabled}
                        onChange={(e) => setTtsEnabled(e.target.checked)}
                        className="accent-[#38BDF8]"
                      />
                    </label>

                    <label className="flex items-center justify-between rounded-xl border border-[#262A33] bg-[#060709] p-4 cursor-pointer">
                      <div>
                        <div className="font-medium text-[#E2E8F0]">Barge-in interruption</div>
                        <div className="text-[#94A3B8]">
                          Automatically stop ONYX speech when you start speaking into the
                          microphone. Microphone capture runs only when listening is active.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={bargeIn}
                        onChange={(e) => setBargeIn(e.target.checked)}
                        className="accent-[#38BDF8]"
                      />
                    </label>
                  </div>
                </div>
              )}

              {step === 6 && (
                <div className="space-y-5">
                  <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                    7 · Configure Optional Memory
                  </div>
                  <h2 className="font-display text-2xl font-bold">
                    Local memory you inspect and approve
                  </h2>
                  <label className="flex items-center justify-between rounded-xl border border-[#262A33] bg-[#060709] p-5 text-xs cursor-pointer">
                    <div className="flex items-center gap-3">
                      <Brain className="size-5 text-[#38BDF8]" />
                      <div>
                        <div className="font-medium text-[#E2E8F0]">
                          Enable approved personal memory
                        </div>
                        <div className="mt-1 text-[#94A3B8]">
                          Only memories you explicitly add or approve are stored locally and
                          included in prompts (paused automatically in Private Mode).
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={memoryEnabled}
                      onChange={(e) => setMemoryEnabled(e.target.checked)}
                      className="accent-[#38BDF8]"
                    />
                  </label>
                </div>
              )}

              {step === 7 && (
                <div className="space-y-5">
                  <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                    8 · Review Configuration
                  </div>
                  <h2 className="font-display text-2xl font-bold">Your ONYX configuration</h2>
                  <div className="grid gap-3 sm:grid-cols-2 text-xs">
                    <Card variant="inset" className="p-4">
                      <div className="text-[#94A3B8]">Operating Mode</div>
                      <div className="mt-1 font-mono uppercase text-[#38BDF8]">{mode}</div>
                    </Card>
                    <Card variant="inset" className="p-4">
                      <div className="text-[#94A3B8]">Primary Provider &amp; Model</div>
                      <div className="mt-1 font-mono text-[#E2E8F0]">
                        {activeProvider.name} · {modelDraft || "Configure in AI Models"}
                      </div>
                    </Card>
                    <Card variant="inset" className="p-4">
                      <div className="text-[#94A3B8]">Spoken Replies &amp; Barge-in</div>
                      <div className="mt-1 text-[#E2E8F0]">
                        {ttsEnabled ? "Enabled" : "Muted"} ·{" "}
                        {bargeIn ? "Barge-in ready" : "Manual stop"}
                      </div>
                    </Card>
                    <Card variant="inset" className="p-4">
                      <div className="text-[#94A3B8]">Local Memory</div>
                      <div className="mt-1 text-[#E2E8F0]">
                        {memoryEnabled ? "Enabled (Approval gated)" : "Disabled"}
                      </div>
                    </Card>
                  </div>
                </div>
              )}

              {step === 8 && (
                <div className="flex flex-col items-center justify-center space-y-4 py-8 text-center">
                  <CheckCircle2 className="size-12 text-[#38BDF8]" />
                  <div className="font-mono text-xs uppercase tracking-widest text-[#38BDF8]">
                    9 · Ready
                  </div>
                  <h2 className="font-display text-2xl font-bold">ONYX Desktop is ready to open</h2>
                  <p className="max-w-md text-xs leading-relaxed text-[#94A3B8]">
                    You can adjust providers, pull local Ollama models, customize the 3D digital
                    face, or re-run setup anytime in Settings.
                  </p>
                  <Button
                    variant="primary"
                    size="lg"
                    loading={completing}
                    onClick={() => void handleFinish(onComplete)}
                  >
                    <Sparkles className="size-4" />
                    Open ONYX Desktop Dashboard
                  </Button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-between border-t border-[#262A33] bg-[#060709] px-6 py-4">
          <Button
            variant="secondary"
            disabled={step === 0 || savingStep || completing}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ArrowLeft className="size-3.5" /> Back
          </Button>

          {step < STEPS.length - 1 ? (
            <Button
              variant="primary"
              loading={savingStep}
              disabled={completing}
              onClick={() => void handleStepForward()}
            >
              Next <ArrowRight className="size-3.5" />
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={completing}
              onClick={() => void handleFinish(onComplete)}
            >
              <HardDrive className="size-3.5" /> Enter Dashboard
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
