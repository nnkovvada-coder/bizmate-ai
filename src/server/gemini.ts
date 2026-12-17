import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  LANGUAGE_MAP,
  TONE_MAP,
  type ContentCalendarPayload,
  type InstagramCaptionsPayload,
  type LanguageId,
  type ReelScriptPayload,
  type StructuredOutput,
  type ToneId,
  type ToolId,
  type WhatsappPromoPayload,
} from '../shared/catalog.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

export class GeminiServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiServiceError(
      'AI content generation is unavailable because the server GEMINI_API_KEY secret is not configured yet.',
      503,
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export interface GenerateMarketingInput {
  tool: ToolId;
  businessName: string;
  businessCategory: string;
  productOrService: string;
  targetAudience: string;
  language: LanguageId;
  tone: ToneId;
  extraContext?: string;
}

export interface GenerateMarketingResult {
  outputText: string;
  structuredOutput: StructuredOutput | null;
}

export interface LivePreviewInput {
  tool: 'instagram_caption' | 'whatsapp_promo' | 'reel_script';
  language: LanguageId;
  businessCategory: string;
  tone: ToneId;
  topic: string;
}

export interface LivePreviewResult {
  tool: LivePreviewInput['tool'];
  language: LanguageId;
  businessCategory: string;
  tone: ToneId;
  topic: string;
  headline: string;
  content: string;
  generatedAt: string;
}

const captionResponseSchema = z.object({
  variations: z
    .array(
      z.object({
        style: z.string().min(1),
        caption: z.string().min(1),
        hashtags: z.string().min(1),
      }),
    )
    .min(2)
    .max(4),
});

const whatsappResponseSchema = z.object({
  messages: z
    .array(
      z.object({
        label: z.string().min(1),
        message: z.string().min(1),
      }),
    )
    .min(2)
    .max(4),
});

const calendarResponseSchema = z.object({
  summary: z.string().min(1),
  days: z
    .array(
      z.object({
        day: z.string().min(1),
        platform: z.string().min(1),
        format: z.string().min(1),
        topic: z.string().min(1),
        captionHook: z.string().min(1),
        bestTime: z.string().min(1),
        callToAction: z.string().min(1),
      }),
    )
    .min(5)
    .max(7),
});

const reelResponseSchema = z.object({
  title: z.string().min(1),
  duration: z.string().min(1),
  hook: z.string().min(1),
  audioSuggestion: z.string().min(1),
  scenes: z
    .array(
      z.object({
        timestamp: z.string().min(1),
        visual: z.string().min(1),
        spokenAudio: z.string().min(1),
        onScreenText: z.string().min(1),
      }),
    )
    .min(3)
    .max(8),
  caption: z.string().min(1),
});

const previewResponseSchema = z.object({
  headline: z.string().min(1),
  content: z.string().min(1),
});

function stripMarkdownNoise(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function parseJsonSafely(rawText: string): unknown {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function buildLanguageDirective(language: LanguageId): string {
  if (language === 'hindi') {
    return 'Write ALL marketing copy, labels, and headings in natural, everyday Hindi using Devanagari script (हिन्दी). Keep brand names clear and allow familiar everyday retail words where natural so it sounds authentic to Indian customers, never robotic.';
  }
  if (language === 'telugu') {
    return 'Write ALL marketing copy, labels, and headings in natural, everyday Telugu using Telugu script (తెలుగు). Keep brand names clear and write warmly like a real Telugu-speaking small business owner talking to customers, never stiff literal translation.';
  }
  return 'Write ALL marketing copy in crisp, natural, contemporary English suitable for small business customers.';
}

function buildSystemInstruction(language: LanguageId): string {
  return [
    'You are a practical, experienced marketing copywriter who works directly with independent shops, small businesses, local cafés, home brands, and freelancers.',
    'Produce concrete, ready-to-publish copy grounded strictly in the user brief.',
    'Do not use clichés like "supercharge", "unlock", "elevate", "game-changer", or "delve".',
    'Never invent fake discounts, fake phone numbers, fake customer counts, or fake addresses unless supplied in the brief.',
    'Do not wrap the response in conversational preamble like "Sure! Here are...". Start directly with the deliverable.',
    'Do not use markdown syntax such as **bold**, __underline__, or ## headings; write clean plain text that can be pasted straight into Instagram or WhatsApp.',
    buildLanguageDirective(language),
  ].join(' ');
}

function buildBriefBlock(input: GenerateMarketingInput): string {
  const tone = TONE_MAP[input.tone];
  const lang = LANGUAGE_MAP[input.language];
  const lines = [
    `Business name: ${input.businessName}`,
    `Business category: ${input.businessCategory}`,
    `Product or service: ${input.productOrService}`,
    `Target audience: ${input.targetAudience}`,
    `Output language: ${lang.label} (${lang.nativeLabel})`,
    `Tone of voice: ${tone.label} — ${tone.hint}`,
  ];
  if (input.extraContext && input.extraContext.trim().length > 0) {
    lines.push(`Additional context / offer details: ${input.extraContext.trim()}`);
  }
  return lines.join('\n');
}

function buildToolTask(tool: ToolId): string {
  switch (tool) {
    case 'instagram_caption':
      return [
        'Create 3 distinct, ready-to-post Instagram caption variations:',
        '1. Short & punchy (2–3 concise lines)',
        '2. Story-led & engaging (4–6 lines with clean paragraph breaks)',
        '3. Offer / action-focused (3–5 lines with a clear call to action)',
        'Provide 5–6 relevant hashtags per variation in the hashtags field. Keep the caption text itself clean plain text.',
      ].join('\n');
    case 'hashtag_generator':
      return [
        'Create 28–32 well-researched hashtags neatly grouped into 4 plain-text sections:',
        '1. Broad discovery (6–8 tags)',
        '2. Niche & product-specific (8–10 tags)',
        '3. Local & community (6–8 tags)',
        '4. Branded & campaign tags (4–6 tags)',
        'Finish with one single-line copy-ready pack combining the strongest 15 hashtags.',
      ].join('\n');
    case 'whatsapp_promo':
      return [
        'Write 3 practical WhatsApp Business broadcast messages ready to send directly to customers:',
        '1. New arrival / spotlight message',
        '2. Weekend or limited-time offer message',
        '3. Warm repeat-customer check-in & quick-order reminder',
        'Keep each message concise (under 90 words), polite, scannable with clean line breaks, and free of spammy exaggeration. Use at most 1–2 tasteful emojis only where helpful. No markdown asterisks.',
      ].join('\n');
    case 'product_description':
      return [
        'Write a complete, clear product or service listing containing:',
        '1. Headline (1 crisp line)',
        '2. Short summary (25–40 words for WhatsApp Catalog or Instagram Shop)',
        '3. Full description (90–130 words explaining real buyer value and quality)',
        '4. Key highlights (5 concise bullet points)',
        '5. Closing call to action (1 line)',
      ].join('\n');
    case 'campaign_ideas':
      return [
        'Propose 4 practical, low-budget marketing campaign ideas suited to a small business.',
        'For each idea provide:',
        '- Campaign name',
        '- Core concept (2 sentences)',
        '- Best channels (e.g., Instagram Reels, WhatsApp Status, in-store)',
        '- 3 concrete execution steps',
        '- Simple success metric to track (e.g., replies, walk-ins, redeemed codes)',
      ].join('\n');
    case 'business_bio':
      return [
        'Write 3 platform-ready business bios strictly respecting real character limits:',
        '1. Instagram Bio (under 150 characters, clean line breaks, plus suggested 1-line link CTA)',
        '2. WhatsApp Business About & Description (short 1-line status + 200-character profile description)',
        '3. Google Business Profile Summary (300–450 characters covering what you offer, who you serve, and why customers visit)',
      ].join('\n');
    case 'content_calendar':
      return 'Build a realistic, varied 7-day social media content calendar (Day 1 through Day 7) tailored to this business. Mix Instagram posts, Reels, Stories, and WhatsApp Status/Broadcast updates across education, behind-the-scenes, product spotlight, customer trust, and a clear offer.';
    case 'reel_script':
      return 'Write a practical, easy-to-film 35-to-45 second Instagram Reel script that a solo business owner can shoot on a smartphone with natural light. Include a scroll-stopping opening 3-second hook, 5–6 timed scenes, spoken audio lines, crisp short on-screen text, a fitting background audio mood suggestion, and a ready-to-paste companion caption.';
  }
}

function formatCaptionsAsText(payload: InstagramCaptionsPayload): string {
  return payload.variations
    .map((item, idx) => `${idx + 1}. ${item.style}\n\n${item.caption}\n\n${item.hashtags}`)
    .join('\n\n---\n\n')
    .trim();
}

function formatWhatsappAsText(payload: WhatsappPromoPayload): string {
  return payload.messages
    .map((item, idx) => `${idx + 1}. ${item.label}\n\n${item.message}`)
    .join('\n\n---\n\n')
    .trim();
}

function formatCalendarAsText(payload: ContentCalendarPayload): string {
  const blocks = [payload.summary, ''];
  for (const item of payload.days) {
    blocks.push(
      `${item.day} — ${item.platform} (${item.format})`,
      `Topic: ${item.topic}`,
      `Hook: ${item.captionHook}`,
      `Best time: ${item.bestTime}`,
      `Call to action: ${item.callToAction}`,
      '',
    );
  }
  return blocks.join('\n').trim();
}

function formatReelAsText(payload: ReelScriptPayload): string {
  const lines = [
    `${payload.title} (${payload.duration})`,
    `Opening hook: ${payload.hook}`,
    `Audio mood: ${payload.audioSuggestion}`,
    '',
    'Scene-by-scene shot list:',
  ];
  for (const scene of payload.scenes) {
    lines.push(
      `[${scene.timestamp}]`,
      `  Visual: ${scene.visual}`,
      `  Spoken: ${scene.spokenAudio}`,
      `  On-screen text: ${scene.onScreenText}`,
      '',
    );
  }
  lines.push('Companion caption:', payload.caption);
  return lines.join('\n').trim();
}

function mapGeminiError(error: unknown, mentionCreditRefund: boolean): GeminiServiceError {
  if (error instanceof GeminiServiceError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  const suffix = mentionCreditRefund ? ' Your monthly credit was not deducted.' : '';

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return new GeminiServiceError(
      `The AI service rejected the server credentials. Please verify GEMINI_API_KEY in Settings > Secrets.${suffix}`,
      502,
    );
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return new GeminiServiceError(
      `The AI service rate limit was reached temporarily.${suffix} Please wait a moment and try again.`,
      429,
    );
  }
  if (lower.includes('timeout') || lower.includes('aborted') || lower.includes('etimedout')) {
    return new GeminiServiceError(
      `The AI service timed out while drafting your response.${suffix} Please try again.`,
      504,
    );
  }
  if (lower.includes('invalid_argument') || lower.includes('400')) {
    return new GeminiServiceError(
      `The AI request could not be processed with the supplied text.${suffix} Try shortening or rephrasing your brief.`,
      400,
    );
  }
  return new GeminiServiceError(
    `Unable to generate content from the AI service right now.${suffix} Please try again in a moment.`,
    502,
  );
}

export async function generateMarketingContent(
  input: GenerateMarketingInput,
): Promise<GenerateMarketingResult> {
  const ai = getGeminiClient();
  const systemInstruction = buildSystemInstruction(input.language);
  const prompt = `Business brief:\n${buildBriefBlock(input)}\n\nTask:\n${buildToolTask(input.tool)}`;

  try {
    if (input.tool === 'instagram_caption') {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              variations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    style: { type: 'string', description: 'Short label for the variation angle.' },
                    caption: { type: 'string', description: 'Plain-text Instagram caption with line breaks.' },
                    hashtags: { type: 'string', description: '5 to 6 space-separated hashtags.' },
                  },
                  required: ['style', 'caption', 'hashtags'],
                },
              },
            },
            required: ['variations'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new GeminiServiceError('The AI service returned an empty caption response.', 502);
      }
      const validated = captionResponseSchema.parse(parseJsonSafely(rawText));
      const structured: InstagramCaptionsPayload = {
        kind: 'instagram_caption',
        variations: validated.variations.map((v) => ({
          style: stripMarkdownNoise(v.style),
          caption: stripMarkdownNoise(v.caption),
          hashtags: stripMarkdownNoise(v.hashtags),
        })),
      };
      return {
        outputText: formatCaptionsAsText(structured),
        structuredOutput: structured,
      };
    }

    if (input.tool === 'whatsapp_promo') {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              messages: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string', description: 'Short purpose label for this WhatsApp message.' },
                    message: { type: 'string', description: 'Plain-text WhatsApp broadcast message under 90 words.' },
                  },
                  required: ['label', 'message'],
                },
              },
            },
            required: ['messages'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new GeminiServiceError('The AI service returned an empty WhatsApp message response.', 502);
      }
      const validated = whatsappResponseSchema.parse(parseJsonSafely(rawText));
      const structured: WhatsappPromoPayload = {
        kind: 'whatsapp_promo',
        messages: validated.messages.map((m) => ({
          label: stripMarkdownNoise(m.label),
          message: stripMarkdownNoise(m.message),
        })),
      };
      return {
        outputText: formatWhatsappAsText(structured),
        structuredOutput: structured,
      };
    }

    if (input.tool === 'content_calendar') {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string', description: 'Short 1–2 sentence overview of the weekly plan.' },
              days: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    day: { type: 'string', description: 'Day label such as Day 1 (Monday).' },
                    platform: { type: 'string', description: 'Channel such as Instagram or WhatsApp.' },
                    format: { type: 'string', description: 'Format such as Reel, Carousel, Single Post, or Status.' },
                    topic: { type: 'string', description: 'Focused post subject.' },
                    captionHook: { type: 'string', description: 'Opening line written in the target language.' },
                    bestTime: { type: 'string', description: 'Suggested posting window.' },
                    callToAction: { type: 'string', description: 'Concrete customer action.' },
                  },
                  required: ['day', 'platform', 'format', 'topic', 'captionHook', 'bestTime', 'callToAction'],
                },
              },
            },
            required: ['summary', 'days'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new GeminiServiceError('The AI service returned an empty calendar response.', 502);
      }
      const validated = calendarResponseSchema.parse(parseJsonSafely(rawText));
      const structured: ContentCalendarPayload = {
        kind: 'content_calendar',
        summary: stripMarkdownNoise(validated.summary),
        days: validated.days.map((d) => ({
          day: stripMarkdownNoise(d.day),
          platform: stripMarkdownNoise(d.platform),
          format: stripMarkdownNoise(d.format),
          topic: stripMarkdownNoise(d.topic),
          captionHook: stripMarkdownNoise(d.captionHook),
          bestTime: stripMarkdownNoise(d.bestTime),
          callToAction: stripMarkdownNoise(d.callToAction),
        })),
      };
      return {
        outputText: formatCalendarAsText(structured),
        structuredOutput: structured,
      };
    }

    if (input.tool === 'reel_script') {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short working title for the Reel.' },
              duration: { type: 'string', description: 'Estimated runtime such as 40 seconds.' },
              hook: { type: 'string', description: 'Opening 3-second hook.' },
              audioSuggestion: { type: 'string', description: 'Practical background music mood or sound style.' },
              scenes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    timestamp: { type: 'string', description: 'Time window such as 0–3s.' },
                    visual: { type: 'string', description: 'What to film on screen.' },
                    spokenAudio: { type: 'string', description: 'Exact voiceover or dialogue line.' },
                    onScreenText: { type: 'string', description: 'Short text overlay.' },
                  },
                  required: ['timestamp', 'visual', 'spokenAudio', 'onScreenText'],
                },
              },
              caption: { type: 'string', description: 'Ready-to-post Instagram caption with 5 hashtags.' },
            },
            required: ['title', 'duration', 'hook', 'audioSuggestion', 'scenes', 'caption'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new GeminiServiceError('The AI service returned an empty script response.', 502);
      }
      const validated = reelResponseSchema.parse(parseJsonSafely(rawText));
      const structured: ReelScriptPayload = {
        kind: 'reel_script',
        title: stripMarkdownNoise(validated.title),
        duration: stripMarkdownNoise(validated.duration),
        hook: stripMarkdownNoise(validated.hook),
        audioSuggestion: stripMarkdownNoise(validated.audioSuggestion),
        scenes: validated.scenes.map((s) => ({
          timestamp: stripMarkdownNoise(s.timestamp),
          visual: stripMarkdownNoise(s.visual),
          spokenAudio: stripMarkdownNoise(s.spokenAudio),
          onScreenText: stripMarkdownNoise(s.onScreenText),
        })),
        caption: stripMarkdownNoise(validated.caption),
      };
      return {
        outputText: formatReelAsText(structured),
        structuredOutput: structured,
      };
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new GeminiServiceError('The AI service returned an empty response. Please try again.', 502);
    }

    return {
      outputText: stripMarkdownNoise(text),
      structuredOutput: null,
    };
  } catch (error) {
    console.error('Gemini generation error:', error);
    throw mapGeminiError(error, true);
  }
}

export async function generateLivePreview(input: LivePreviewInput): Promise<LivePreviewResult> {
  const ai = getGeminiClient();
  const lang = LANGUAGE_MAP[input.language];
  const tone = TONE_MAP[input.tone];
  const toolInstruction =
    input.tool === 'instagram_caption'
      ? 'Write 1 crisp, ready-to-post Instagram caption (3–4 short lines plus 4 relevant hashtags).'
      : input.tool === 'whatsapp_promo'
        ? 'Write 1 warm, concise WhatsApp Business promotional message (under 75 words, clean line breaks).'
        : 'Write 1 short 30-second Instagram Reel outline with an opening hook, 3 quick timed scenes, and a closing call to action (under 110 words).';

  const prompt = [
    `Business category: ${input.businessCategory}`,
    `Product or topic: ${input.topic}`,
    `Language: ${lang.label} (${lang.nativeLabel})`,
    `Tone: ${tone.label} — ${tone.hint}`,
    `Task: ${toolInstruction}`,
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      system_instruction: buildSystemInstruction(input.language),
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Short 4–7 word title describing this draft.' },
            content: { type: 'string', description: 'The complete plain-text preview draft with clean line breaks.' },
          },
          required: ['headline', 'content'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new GeminiServiceError('The AI service returned an empty preview.', 502);
    }
    const validated = previewResponseSchema.parse(parseJsonSafely(rawText));

    return {
      tool: input.tool,
      language: input.language,
      businessCategory: input.businessCategory,
      tone: input.tone,
      topic: input.topic,
      headline: stripMarkdownNoise(validated.headline),
      content: stripMarkdownNoise(validated.content),
      generatedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error('Gemini preview error:', error);
    throw mapGeminiError(error, false);
  }
}
