import { NextResponse } from "next/server";

const ALLOWED_PROTOCOLS = new Set(["https:", "http:"]);
const DEFAULT_TIMEOUT = 8000;

interface DispatchPayload {
  targetUrl: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  payload?: string;
  includeTranscription?: boolean;
  transcript?: string;
  skillName?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as DispatchPayload;
    const { targetUrl, method, payload, includeTranscription, transcript, skillName } = body;

    if (!targetUrl) {
      return NextResponse.json({ success: false, message: "Missing target URL" }, { status: 400 });
    }

    let url: URL;
    try {
      url = new URL(targetUrl);
    } catch {
      return NextResponse.json({ success: false, message: "Invalid target URL" }, { status: 400 });
    }

    if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
      return NextResponse.json({ success: false, message: "Unsupported protocol" }, { status: 400 });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);

    let finalBody: string | undefined;
    const headers: HeadersInit = {
      "User-Agent": "Jarvis-Automation/1.0",
      "X-Jarvis-Agent": "voice-assistant"
    };

    let structuredPayload: unknown = undefined;

    if (payload) {
      try {
        structuredPayload = JSON.parse(payload);
      } catch {
        structuredPayload = payload;
      }
    }

    if (includeTranscription) {
      if (structuredPayload && typeof structuredPayload === "object" && !Array.isArray(structuredPayload)) {
        (structuredPayload as Record<string, unknown>).transcript = transcript;
        (structuredPayload as Record<string, unknown>).skill = skillName;
      } else {
        structuredPayload = {
          transcript,
          skill: skillName,
          payload: structuredPayload
        };
      }
    }

    if (structuredPayload !== undefined && method !== "GET") {
      if (typeof structuredPayload === "string") {
        finalBody = structuredPayload;
      } else {
        finalBody = JSON.stringify(structuredPayload);
        headers["Content-Type"] = "application/json";
      }
    }

    const response = await fetch(url, {
      method,
      body: finalBody,
      headers,
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return NextResponse.json(
        {
          success: false,
          message: `Device responded with status ${response.status}`
        },
        { status: 502 }
      );
    }

    let message = "Command executed on your device.";
    try {
      const data = (await response.clone().json()) as { message?: string };
      if (data?.message) {
        message = data.message;
      }
    } catch {
      const text = await response.text();
      if (text) {
        message = text.substring(0, 280);
      }
    }

    return NextResponse.json({
      success: true,
      message
    });
  } catch (error) {
    const isAbortError = (error as Error)?.name === "AbortError";
    return NextResponse.json(
      {
        success: false,
        message: isAbortError ? "Timed out contacting the device endpoint." : "Unexpected error triggering automation."
      },
      { status: 500 }
    );
  }
}
