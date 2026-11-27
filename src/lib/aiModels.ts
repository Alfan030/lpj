export interface AiModelOption {
  id: string;
  label: string;
}

export const AI_MODELS: AiModelOption[] = [
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
];

export const DEFAULT_AI_MODEL = 'gemini-3.5-flash';
export const FALLBACK_AI_MODEL = 'gemini-3.5-flash-lite';

export function aiModelLabel(id: string | null | undefined): string {
  return AI_MODELS.find((m) => m.id === id)?.label || id || '-';
}

export function isValidAiModel(id: string): boolean {
  return AI_MODELS.some((m) => m.id === id);
}
