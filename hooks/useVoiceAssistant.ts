import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import { getSpeechRecognition, speak } from "@/lib/speech";
import { rankSkills } from "@/lib/matching";
import { ConversationTurn, Skill } from "@/types/assistant";

export interface VoiceAssistantOptions {
  skills: Skill[];
  wakeWord?: string;
  autoRestart?: boolean;
  onSkillMatch?: (skill: Skill, transcript: string) => Promise<{
    success: boolean;
    assistantResponse: string;
    debugDetails?: string;
  }>;
}

export function useVoiceAssistant(options: VoiceAssistantOptions) {
  const { skills, wakeWord = "jarvis", autoRestart = true, onSkillMatch } = options;
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [conversation, setConversation] = useState<ConversationTurn[]>([]);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const wakeWordActiveRef = useRef<boolean>(true);
  const shouldRestartRef = useRef<boolean>(autoRestart);

  useEffect(() => {
    const recognition = getSpeechRecognition();
    if (!recognition) {
      setSupported(false);
      return;
    }

    setSupported(true);
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      let interimTranscript = "";
      let finalTranscript = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalTranscript += result[0].transcript;
        } else {
          interimTranscript += result[0].transcript;
        }
      }

      setTranscript(interimTranscript || finalTranscript);

      if (finalTranscript.trim().length > 0) {
        handleTranscript(finalTranscript.trim());
      }
    };

    recognition.onerror = (event) => {
      console.error("Speech recognition error:", event.error);
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        shouldRestartRef.current = false;
      }
    };

    recognition.onend = () => {
      setListening(false);
      if (shouldRestartRef.current) {
        recognition.start();
        setListening(true);
      }
    };

    recognition.onstart = () => setListening(true);

    return () => {
      shouldRestartRef.current = false;
      recognition.stop();
      recognitionRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addConversationTurn = useCallback((turn: ConversationTurn) => {
    setConversation((prev) => [...prev, turn]);
  }, []);

  const handleTranscript = useCallback(
    async (rawTranscript: string) => {
      const id = uuid();
      const timestamp = Date.now();
      const transcriptLower = rawTranscript.toLowerCase();

      if (wakeWordActiveRef.current) {
        if (!transcriptLower.includes(wakeWord.toLowerCase())) {
          addConversationTurn({
            id,
            role: "system",
            content: `Ignored phrase (wake word "${wakeWord}" missing): ${rawTranscript}`,
            timestamp,
            status: "completed"
          });
          return;
        }
        wakeWordActiveRef.current = false;
        addConversationTurn({
          id: uuid(),
          role: "assistant",
          content: "Yes, I'm here. How can I assist you?",
          timestamp: Date.now(),
          status: "completed"
        });
        speak("Yes, I'm here. How can I assist you?");
        return;
      }

      addConversationTurn({
        id,
        role: "user",
        content: rawTranscript,
        timestamp,
        status: "completed"
      });

      const { skill, score } = rankSkills(skills, rawTranscript)[0] ?? { skill: null, score: 0 };

      if (!skill || score < 0.42) {
        const response =
          "I heard you, but I don't have an automation configured for that. Please teach me this command first.";
        addConversationTurn({
          id: uuid(),
          role: "assistant",
          content: response,
          timestamp: Date.now(),
          status: "completed"
        });
        speak(response);
        wakeWordActiveRef.current = true;
        return;
      }

      const pendingId = uuid();
      addConversationTurn({
        id: pendingId,
        role: "assistant",
        content: `Executing "${skill.name}"...`,
        timestamp: Date.now(),
        status: "pending"
      });

      let resultMessage =
        "Command dispatched. Please make sure your device automation service is connected.";
      let finalStatus: ConversationTurn["status"] = "completed";

      if (onSkillMatch) {
        try {
          const result = await onSkillMatch(skill, rawTranscript);
          finalStatus = result.success ? "completed" : "failed";
          resultMessage = result.assistantResponse;
        } catch (error) {
          console.error("Skill execution failed", error);
          resultMessage =
            "I couldn't reach your device automation endpoint. Check your connectivity and try again.";
          finalStatus = "failed";
        }
      }

      setConversation((prev) =>
        prev.map((turn) =>
          turn.id === pendingId
            ? {
                ...turn,
                content: resultMessage,
                status: finalStatus
              }
            : turn
        )
      );

      speak(resultMessage);
      wakeWordActiveRef.current = true;
    },
    [addConversationTurn, onSkillMatch, skills, wakeWord]
  );

  const start = useCallback(() => {
    if (!recognitionRef.current) return;
    shouldRestartRef.current = true;
    wakeWordActiveRef.current = true;
    recognitionRef.current.start();
    setListening(true);
  }, []);

  const stop = useCallback(() => {
    if (!recognitionRef.current) return;
    shouldRestartRef.current = false;
    recognitionRef.current.stop();
    setListening(false);
    wakeWordActiveRef.current = true;
  }, []);

  const resetConversation = useCallback(() => {
    setConversation([]);
    wakeWordActiveRef.current = true;
  }, []);

  return {
    supported,
    listening,
    transcript,
    conversation,
    start,
    stop,
    resetConversation
  };
}
