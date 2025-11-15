export type SkillExecutionMethod = "GET" | "POST" | "PUT" | "DELETE";

export interface Skill {
  id: string;
  name: string;
  description: string;
  triggerPhrase: string;
  webhookUrl: string;
  method: SkillExecutionMethod;
  bodyTemplate?: string;
  includeTranscription: boolean;
  enabled: boolean;
}

export interface ConversationTurn {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;
  status?: "pending" | "completed" | "failed";
}

export interface PhoneProfile {
  deviceName: string;
  deviceType: string;
  automationEndpoint?: string;
  notes?: string;
}
