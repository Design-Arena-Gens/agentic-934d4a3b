"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import { loadProfile, loadSkills, saveProfile, saveSkills } from "@/lib/storage";
import { speak } from "@/lib/speech";
import { Skill, PhoneProfile } from "@/types/assistant";
import { useVoiceAssistant } from "@/hooks/useVoiceAssistant";

const DEFAULT_PROFILE: PhoneProfile = {
  deviceName: "My Phone",
  deviceType: "Android",
  automationEndpoint: "",
  notes: ""
};

const HTTP_METHODS = ["GET", "POST", "PUT", "DELETE"] as const;

interface SkillDraft extends Omit<Skill, "id"> {
  id?: string;
}

const initialSkillDraft: SkillDraft = {
  name: "",
  description: "",
  triggerPhrase: "",
  webhookUrl: "",
  method: "POST",
  bodyTemplate: `{
  "command": "{{command}}"
}`,
  includeTranscription: true,
  enabled: true
};

function parseTemplate(template: string, command: string) {
  return template.replace(/{{\s*command\s*}}/gi, command);
}

export default function AssistantDashboard() {
  const [profile, setProfile] = useState<PhoneProfile>(DEFAULT_PROFILE);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [skillDraft, setSkillDraft] = useState<SkillDraft>(initialSkillDraft);
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deploymentLog, setDeploymentLog] = useState<string[]>([]);
  const [isVerifying, setIsVerifying] = useState(false);
  const transcriptRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const storedSkills = loadSkills();
    if (storedSkills.length) {
      setSkills(storedSkills);
    }
    const storedProfile = loadProfile();
    if (storedProfile) {
      setProfile(storedProfile);
    }
  }, []);

  const assistant = useVoiceAssistant({
    skills,
    wakeWord: "jarvis",
    autoRestart: false,
    onSkillMatch: async (skill, transcript) => {

  useEffect(() => {
    if (!transcriptRef.current) return;
    transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
  }, [assistant.conversation]);

      if (!skill.webhookUrl) {
        return {
          success: false,
          assistantResponse:
            "This command is not connected to an automation endpoint yet. Please configure the webhook URL.",
          debugDetails: "Webhook URL missing"
        };
      }

      try {
        const payload =
          skill.method === "GET"
            ? undefined
            : skill.bodyTemplate
              ? parseTemplate(skill.bodyTemplate, transcript)
              : JSON.stringify({ command: transcript });

        const headers: HeadersInit = {};
        if (payload) {
          headers["Content-Type"] = "application/json";
        }

        const response = await fetch("/api/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUrl: skill.webhookUrl,
            method: skill.method,
            payload,
            includeTranscription: skill.includeTranscription,
            transcript,
            skillName: skill.name
          })
        });

        if (!response.ok) {
          throw new Error(`Device endpoint responded with ${response.status}`);
        }

        const data = (await response.json()) as { success: boolean; message: string };

        return {
          success: data.success,
          assistantResponse: data.message
        };
      } catch (error) {
        console.error("Dispatch error", error);
        return {
          success: false,
          assistantResponse:
            "I could not reach your device automation endpoint. Make sure the phone agent is online.",
          debugDetails: (error as Error).message
        };
      }
    }
  });

  const handleSkillSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!skillDraft.name || !skillDraft.triggerPhrase) {
      speak("Please provide a skill name and trigger phrase before saving.");
      return;
    }

    const newSkill: Skill = {
      id: editingSkillId ?? uuid(),
      ...skillDraft,
      enabled: skillDraft.enabled
    };

    setSkills((prev) => {
      const updated = editingSkillId ? prev.map((skill) => (skill.id === editingSkillId ? newSkill : skill)) : [...prev, newSkill];
      saveSkills(updated);
      return updated;
    });

    setSkillDraft(initialSkillDraft);
    setEditingSkillId(null);
    speak("Skill saved. Jarvis can respond to this command now.");
  };

  const handleSkillEdit = (skill: Skill) => {
    setSkillDraft(skill);
    setEditingSkillId(skill.id);
  };

  const handleSkillToggle = (skill: Skill) => {
    setSkills((prev) => {
      const updated = prev.map((item) =>
        item.id === skill.id
          ? {
              ...item,
              enabled: !item.enabled
            }
          : item
      );
      saveSkills(updated);
      return updated;
    });
  };

  const handleSkillDelete = (skill: Skill) => {
    setSkills((prev) => {
      const updated = prev.filter((item) => item.id !== skill.id);
      saveSkills(updated);
      return updated;
    });
    speak(`Removed skill ${skill.name}.`);
    if (editingSkillId === skill.id) {
      setSkillDraft(initialSkillDraft);
      setEditingSkillId(null);
    }
  };

  const handleProfileSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    saveProfile(profile);
    speak("Device profile updated.");
  };

  const listeningIndicator = useMemo(
    () =>
      assistant.listening ? (
        <span className="ml-2 inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-3 py-1 text-xs text-emerald-300">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400"></span>
          </span>
          Listening
        </span>
      ) : (
        <span className="ml-2 inline-flex items-center gap-2 rounded-full bg-slate-500/20 px-3 py-1 text-xs text-slate-300">
          Idle
        </span>
      ),
    [assistant.listening]
  );

  const handleDeploy = async () => {
    setIsDeploying(true);
    setDeploymentLog((prev) => [
      ...prev,
      "Run `vercel deploy --prod --yes --token $VERCEL_TOKEN --name agentic-934d4a3b` from the project root."
    ]);
    setTimeout(() => setIsDeploying(false), 600);
  };

  const handleVerify = async () => {
    setIsVerifying(true);
    setDeploymentLog((prev) => [
      ...prev,
      "Verify with `curl https://agentic-934d4a3b.vercel.app` after deployment completes."
    ]);
    setTimeout(() => setIsVerifying(false), 600);
  };

  return (
    <div className="space-y-10">
      <header className="rounded-3xl border border-slate-800/60 bg-slate-900/70 p-10 shadow-xl shadow-cyan-500/5 backdrop-blur">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.35em] text-cyan-300/70">Jarvis Alpha</p>
            <h1 className="mt-3 text-4xl font-semibold leading-tight text-white md:text-5xl">
              Personal Voice Automation Console
            </h1>
            <p className="mt-4 max-w-2xl text-sm text-slate-300 md:text-base">
              Teach Jarvis custom skills that relay commands to your phone. Define webhook automations, then control
              everything hands-free using the wake phrase&nbsp;
              <span className="font-semibold text-cyan-200">“Jarvis”</span>.
            </p>
          </div>
          <div className="flex w-full flex-col gap-3 rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-slate-900/90 to-slate-950/70 p-6 text-sm text-slate-200 md:w-[280px]">
            <div className="text-2xl font-semibold text-cyan-200">Status</div>
            <div className="flex items-center justify-between">
              <span>Voice Engine</span>
              <span className={`font-medium ${assistant.supported ? "text-emerald-400" : "text-rose-400"}`}>
                {assistant.supported ? "Ready" : "Unavailable"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Wake Word</span>
              <span className="font-medium text-cyan-300">Jarvis</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Skills</span>
              <span className="font-medium text-emerald-300">{skills.length}</span>
            </div>
            <div className="mt-2 flex gap-2">
              <button
                onClick={assistant.listening ? assistant.stop : assistant.start}
                className="flex-1 rounded-full bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
              >
                {assistant.listening ? "Stop" : "Wake"}
              </button>
              <button
                onClick={assistant.resetConversation}
                className="rounded-full border border-cyan-400/40 px-4 py-2 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-400/20"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="space-y-6">
          <div className="rounded-3xl border border-slate-800/50 bg-slate-900/60 backdrop-blur">
            <div className="border-b border-slate-800/50 px-6 py-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-white">Live Console</h2>
                  <p className="text-sm text-slate-300">
                    Speak the wake word, then issue your command. Jarvis will relay it to linked automations.
                  </p>
                </div>
                {listeningIndicator}
              </div>
            </div>
            <div className="flex flex-col gap-6 px-6 pb-6 pt-4">
              <div className="rounded-2xl border border-slate-800/60 bg-slate-900/70 p-5">
                <div className="flex items-center justify-between text-xs uppercase tracking-widest text-slate-400">
                  <span>Transcription</span>
                  <span>{new Date().toLocaleTimeString()}</span>
                </div>
                <p className="mt-4 min-h-[72px] text-lg font-medium text-cyan-100">
                  {assistant.transcript || (assistant.listening ? "..." : "Waiting for wake word")}
                </p>
              </div>
              <div
                ref={transcriptRef}
                className="max-h-[420px] space-y-4 overflow-y-auto pr-2 text-sm"
              >
                {assistant.conversation.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-2xl border px-4 py-3 ${
                      turn.role === "user"
                        ? "border-cyan-400/40 bg-cyan-500/10 text-cyan-100"
                        : turn.role === "assistant"
                          ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-100"
                          : "border-slate-700/60 bg-slate-800/60 text-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs uppercase tracking-widest text-slate-300/70">
                      <span>{turn.role}</span>
                      <span>{new Date(turn.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-100">
                      {turn.content}
                    </div>
                    {turn.status && (
                      <div className="mt-2 flex items-center gap-2 text-xs text-slate-300">
                        <span>Status:</span>
                        <span
                          className={
                            turn.status === "completed"
                              ? "text-emerald-300"
                              : turn.status === "pending"
                                ? "text-cyan-200"
                                : "text-rose-300"
                          }
                        >
                          {turn.status}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
                {!assistant.conversation.length && (
                  <p className="text-sm text-slate-400">
                    No activity yet. Trigger Jarvis with &ldquo;Jarvis&rdquo;, then say something like &ldquo;Jarvis,
                    send the latest news to my phone&rdquo;.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-3xl border border-slate-800/60 bg-slate-900/70 p-6">
              <h2 className="text-xl font-semibold text-white">Teach Jarvis a Skill</h2>
              <p className="mt-2 text-sm text-slate-300">
                Map a voice phrase to an automation webhook. Jarvis will call this endpoint every time it detects a
                matching command.
              </p>
              <form onSubmit={handleSkillSubmit} className="mt-5 space-y-4 text-sm">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">Skill Name</label>
                  <input
                    value={skillDraft.name}
                    onChange={(event) => setSkillDraft((prev) => ({ ...prev, name: event.target.value }))}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    placeholder="Lights Control"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">
                    Trigger Phrase
                  </label>
                  <input
                    value={skillDraft.triggerPhrase}
                    onChange={(event) => setSkillDraft((prev) => ({ ...prev, triggerPhrase: event.target.value }))}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    placeholder="Turn on the living room lights"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">
                    Description
                  </label>
                  <textarea
                    value={skillDraft.description}
                    onChange={(event) => setSkillDraft((prev) => ({ ...prev, description: event.target.value }))}
                    className="mt-2 h-20 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    placeholder="Triggers the smart home hub to toggle living room lights."
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-[1.2fr_0.8fr]">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">
                      Automation Endpoint
                    </label>
                    <input
                      value={skillDraft.webhookUrl}
                      onChange={(event) => setSkillDraft((prev) => ({ ...prev, webhookUrl: event.target.value }))}
                      className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                      placeholder="https://my-phone-agent.ngrok.app/execute"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">
                      HTTP Method
                    </label>
                    <select
                      value={skillDraft.method}
                      onChange={(event) =>
                        setSkillDraft((prev) => ({ ...prev, method: event.target.value as Skill["method"] }))
                      }
                      className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    >
                      {HTTP_METHODS.map((method) => (
                        <option key={method} value={method}>
                          {method}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">
                    Request Payload Template
                  </label>
                  <textarea
                    value={skillDraft.bodyTemplate}
                    onChange={(event) => setSkillDraft((prev) => ({ ...prev, bodyTemplate: event.target.value }))}
                    className="mt-2 h-32 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 font-mono text-xs text-cyan-100 focus:border-cyan-400 focus:outline-none"
                    placeholder='{"command":"{{command}}"}'
                  />
                  <p className="mt-2 text-xs text-slate-400">
                    Use <span className="text-cyan-300 font-mono">{`{{command}}`}</span> to inject what you said. Leave
                    empty when using GET.
                  </p>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-slate-800/60 bg-slate-900/80 px-4 py-3">
                  <label className="flex items-center gap-3 text-sm text-slate-200">
                    <input
                      type="checkbox"
                      checked={skillDraft.includeTranscription}
                      onChange={(event) =>
                        setSkillDraft((prev) => ({ ...prev, includeTranscription: event.target.checked }))
                      }
                      className="h-4 w-4 rounded border border-cyan-400 bg-slate-900 accent-cyan-400"
                    />
                    Attach full transcription
                  </label>
                  <label className="flex items-center gap-3 text-sm text-slate-200">
                    <input
                      type="checkbox"
                      checked={skillDraft.enabled}
                      onChange={(event) => setSkillDraft((prev) => ({ ...prev, enabled: event.target.checked }))}
                      className="h-4 w-4 rounded border border-emerald-400 bg-slate-900 accent-emerald-400"
                    />
                    Enabled
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    className="flex-1 rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
                  >
                    {editingSkillId ? "Update Skill" : "Save Skill"}
                  </button>
                  {editingSkillId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSkillDraft(initialSkillDraft);
                        setEditingSkillId(null);
                      }}
                      className="rounded-full border border-slate-600 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="rounded-3xl border border-slate-800/60 bg-slate-900/70 p-6">
              <h2 className="text-xl font-semibold text-white">Device Bridge</h2>
              <p className="mt-2 text-sm text-slate-300">
                Configure the agent that runs on your phone. Jarvis sends every action to this bridge.
              </p>
              <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4 text-sm">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">
                    Device Name
                  </label>
                  <input
                    value={profile.deviceName}
                    onChange={(event) => setProfile((prev) => ({ ...prev, deviceName: event.target.value }))}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    placeholder="Pixel 8 Pro"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">
                    Device Type
                  </label>
                  <input
                    value={profile.deviceType}
                    onChange={(event) => setProfile((prev) => ({ ...prev, deviceType: event.target.value }))}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    placeholder="Android / iOS"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">
                    Automation Endpoint
                  </label>
                  <input
                    value={profile.automationEndpoint ?? ""}
                    onChange={(event) => setProfile((prev) => ({ ...prev, automationEndpoint: event.target.value }))}
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    placeholder="https://my-phone-agent.ngrok.app"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-widest text-slate-300">Notes</label>
                  <textarea
                    value={profile.notes ?? ""}
                    onChange={(event) => setProfile((prev) => ({ ...prev, notes: event.target.value }))}
                    className="mt-2 h-24 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    placeholder="API key, automation scripts, shortcuts to run..."
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-full border border-cyan-400/60 bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20"
                >
                  Save Device Profile
                </button>
              </form>
              <div className="mt-6 rounded-2xl border border-cyan-400/40 bg-cyan-500/10 p-4 text-xs text-cyan-100">
                <div className="font-semibold uppercase tracking-[0.3em] text-cyan-200">Setup Tips</div>
                <ul className="mt-3 space-y-2 list-disc pl-5 text-cyan-100/90">
                  <li>Run a phone automation bridge (e.g. Tasker, Shortcuts, Home Assistant) exposed via HTTPS.</li>
                  <li>Protect the endpoint with a shared secret header or token if exposed publicly.</li>
                  <li>Each skill can use a different webhook to trigger complex routines on your phone.</li>
                  <li>Combine with push notifications or device automation apps for full hands-free control.</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <aside className="space-y-6">
          <div className="rounded-3xl border border-slate-800/60 bg-slate-900/70 p-6">
            <h2 className="text-xl font-semibold text-white">Skill Library</h2>
            <p className="mt-2 text-sm text-slate-300">
              Toggle, edit, or remove automations. The confidence score updates based on your spoken commands.
            </p>
            <div className="mt-5 space-y-4">
              {skills.length ? (
                skills.map((skill) => (
                  <div
                    key={skill.id}
                    className="rounded-2xl border border-slate-800/60 bg-slate-950/60 p-4 text-sm"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-base font-semibold text-white">{skill.name}</h3>
                        <p className="text-xs uppercase tracking-widest text-cyan-300/70">
                          “{skill.triggerPhrase}”
                        </p>
                      </div>
                      <button
                        onClick={() => handleSkillToggle(skill)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          skill.enabled ? "bg-emerald-500/20 text-emerald-200" : "bg-slate-700 text-slate-200"
                        }`}
                      >
                        {skill.enabled ? "Enabled" : "Disabled"}
                      </button>
                    </div>
                    {skill.description && <p className="mt-3 text-slate-300">{skill.description}</p>}
                    <div className="mt-3 grid gap-3 text-xs text-slate-400 md:grid-cols-2">
                      <div>
                        <p className="font-semibold text-slate-300/90">Automation</p>
                        <p className="break-all">{skill.webhookUrl || "Not linked"}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-300/90">Method</p>
                        <p>{skill.method}</p>
                      </div>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button
                        onClick={() => handleSkillEdit(skill)}
                        className="flex-1 rounded-full border border-cyan-400/40 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-400/20"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleSkillDelete(skill)}
                        className="rounded-full border border-rose-400/40 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="rounded-2xl border border-slate-800/60 bg-slate-950/60 p-4 text-sm text-slate-300">
                  No skills yet. Add your first automation to begin controlling your device.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-slate-800/60 bg-slate-900/70 p-6 text-sm text-slate-200">
            <h2 className="text-xl font-semibold text-white">Deployment Control</h2>
            <p className="mt-2 text-sm text-slate-300">
              When you are ready, deploy Jarvis to Vercel and verify the production endpoint.
            </p>
            <div className="mt-4 flex gap-3">
              <button
                onClick={handleDeploy}
                disabled={isDeploying}
                className="flex-1 rounded-full bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isDeploying ? "Deploying…" : "Deploy"}
              </button>
              <button
                onClick={handleVerify}
                disabled={isVerifying}
                className="rounded-full border border-cyan-400/40 px-4 py-2 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isVerifying ? "Verifying…" : "Verify"}
              </button>
            </div>
            <div className="mt-4 max-h-40 overflow-y-auto rounded-2xl border border-slate-800/60 bg-slate-950/60 p-3 font-mono text-xs text-slate-300">
              {deploymentLog.length ? (
                deploymentLog.map((line, index) => <div key={`${line}-${index}`}>• {line}</div>)
              ) : (
                <p>No deployment actions yet.</p>
              )}
            </div>
            <p className="mt-4 text-xs text-slate-400">
              Deploy uses the production alias <span className="font-semibold text-cyan-200">agentic-934d4a3b</span>.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
