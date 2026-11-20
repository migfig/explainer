import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  ExplanationLevel,
  ProviderConfig,
  RepoFileItem,
  Role,
} from '../shared/types.ts';

function getRoleInstructions(role: Role): string {
  switch (role) {
    case 'non-technical':
      return [
        'AUDIENCE: Non-technical stakeholder (product manager, executive, or domain expert with no coding background).',
        'STYLE: Write in clear, concrete everyday English. Avoid programming jargon (do not talk about classes, decorators, tensors, signatures, or syntax mechanics unless translated immediately into plain real-world concepts). Focus on WHY this file exists, what problem it solves in the overall system, and what goes in vs. what comes out.',
      ].join('\n');
    case 'junior-dev':
      return [
        'AUDIENCE: Junior developer who knows basic programming concepts (functions, classes, loops, imports) but is unfamiliar with this repository.',
        'STYLE: Explain what each main piece inside the file does, how the parts are organized, how data flows from inputs to outputs, and how this file fits together with the modules it uses and the modules that use it.',
      ].join('\n');
    case 'senior-eng':
      return [
        'AUDIENCE: Senior software/ML engineer.',
        'STYLE: Skip basic explanations. Focus sharply on design intent, module boundaries, coupling, implicit assumptions and invariants (shapes, mutability, I/O, error handling, statefulness), and architectural trade-offs.',
      ].join('\n');
  }
}

function getLevelInstructions(level: ExplanationLevel): string {
  if (level === 'summary') {
    return [
      'DEPTH: Short Orientation Summary.',
      'FORMAT: Write 1 tight paragraph (2 to 4 sentences, roughly 45 to 80 words). No headings, no bullet lists. Immediately orient the reader on what this file is responsible for and its role in the codebase.',
    ].join('\n');
  }
  return [
    'DEPTH: Full Detailed Explanation.',
    'FORMAT: Write a clear, well-structured explanation (roughly 180 to 320 words) organized with 3 short bold section headers (e.g., **Purpose & Intent**, **How It Works**, **Connections & Assumptions**). Be concrete and specific to the actual code.',
  ].join('\n');
}

function buildPrompt(params: {
  item: RepoFileItem;
  sourceCode: string;
  repoName: string;
  role: Role;
  level: ExplanationLevel;
}): { systemInstruction: string; userPrompt: string } {
  const { item, sourceCode, repoName, role, level } = params;

  const systemInstruction = [
    'You are Explainer, an expert codebase interpreter.',
    'Your job is to reconstruct real intent and behavior from source code and doc comments.',
    'CRITICAL RULES:',
    '1. Base every claim strictly on the provided source code and dependency context. Never invent functions, parameters, or behaviors that are not present.',
    '2. Synthesize doc comments together with the actual implementation — NEVER copy or paraphrase docstrings verbatim without explaining what the code actually executes.',
    '3. Keep the explanation strictly calibrated to the requested audience role and depth level.',
    '',
    getRoleInstructions(role),
    '',
    getLevelInstructions(level),
  ].join('\n');

  // Trim huge files safely while preserving top + bottom
  const maxChars = 18000;
  const trimmedCode =
    sourceCode.length > maxChars
      ? `${sourceCode.slice(0, 12000)}\n\n# ... [middle truncated for length] ...\n\n${sourceCode.slice(-5000)}`
      : sourceCode;

  const userPrompt = [
    `Repository: ${repoName}`,
    `File Path: ${item.path}`,
    `Entry Point: ${item.isEntryPoint ? `Yes (${item.entryReasons.join(', ')})` : 'No'}`,
    `Imports / Uses (internal): ${item.uses.length > 0 ? item.uses.join(', ') : 'None'}`,
    `Used By (internal callers): ${item.usedBy.length > 0 ? item.usedBy.join(', ') : 'None'}`,
    item.outsideSubsetUses.length > 0
      ? `Imports outside active subset: ${item.outsideSubsetUses.join(', ')}`
      : '',
    `External packages: ${item.externalPackages.length > 0 ? item.externalPackages.join(', ') : 'None'}`,
    '',
    'Source Code:',
    '```python',
    trimmedCode,
    '```',
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt };
}

async function generateWithGemini(
  systemInstruction: string,
  userPrompt: string,
  model: string,
  level: ExplanationLevel,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Configure it in Settings > Secrets or switch to a Local LLM endpoint in Provider Settings.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const targetModel = model || 'gemini-4-hydrogen';
  const isGemini4 = targetModel.startsWith('gemini-4');

  const response = await ai.models.generateContent({
    model: targetModel,
    contents: userPrompt,
    config: {
      systemInstruction,
      ...(isGemini4
        ? {
            thinkingConfig: {
              thinkingLevel: level === 'summary' ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
            },
          }
        : {}),
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty explanation.');
  }
  return text;
}

async function generateWithLocalOpenAI(
  systemInstruction: string,
  userPrompt: string,
  providerConfig: ProviderConfig,
): Promise<string> {
  const endpoint = providerConfig.localEndpoint || 'http://localhost:11434/v1/chat/completions';
  const model = providerConfig.model || 'qwen2.5-coder:7b';

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: userPrompt },
        ],
        stream: false,
      }),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Could not reach local LLM endpoint (${endpoint}): ${msg}. Ensure your local model server (e.g. Ollama or LM Studio) is running.`,
    );
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Local LLM error (${res.status}): ${body.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    message?: { content?: string };
    response?: string;
  };

  const text =
    data.choices?.[0]?.message?.content?.trim() ||
    data.message?.content?.trim() ||
    data.response?.trim();

  if (!text) {
    throw new Error('Local LLM returned an empty response.');
  }
  return text;
}

export async function generateFileExplanation(params: {
  item: RepoFileItem;
  sourceCode: string;
  repoName: string;
  role: Role;
  level: ExplanationLevel;
  providerConfig: ProviderConfig;
}): Promise<{ text: string; model: string }> {
  const { systemInstruction, userPrompt } = buildPrompt(params);

  if (params.providerConfig.provider === 'local-openai') {
    const text = await generateWithLocalOpenAI(
      systemInstruction,
      userPrompt,
      params.providerConfig,
    );
    return { text, model: params.providerConfig.model };
  }

  const model = params.providerConfig.model || 'gemini-4-hydrogen';
  const text = await generateWithGemini(
    systemInstruction,
    userPrompt,
    model,
    params.level,
  );
  return { text, model };
}
