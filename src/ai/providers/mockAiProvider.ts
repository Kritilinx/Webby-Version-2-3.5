import {
  AiConfiguration,
  AiConnectionStatus,
  AiProviderErrorCode,
} from '../types';
import {
  AiProvider,
  AiProviderGenerateRequest,
  AiProviderGenerateResponse,
} from './aiProvider';

/**
 * Zero-cost offline mock provider for deterministic unit testing and key-free local simulation.
 * Supports configurable failure simulation to test quota exhaustion, timeouts, and error resilience.
 */
export class MockAiProvider implements AiProvider {
  public readonly id = 'mock_local' as const;
  public readonly label = 'Local Mock Provider (Offline Rp0)';
  public simulateError: AiProviderErrorCode | null = null;
  public lastReceivedSystemInstruction = '';
  public lastReceivedPrompt = '';

  constructor(options?: { simulateError?: AiProviderErrorCode | null }) {
    this.simulateError = options?.simulateError ?? null;
  }

  public async checkConnection(config: AiConfiguration): Promise<AiConnectionStatus> {
    if (this.simulateError) {
      return {
        checkedAt: Date.now(),
        connected: false,
        hasApiKey: false,
        providerKind: 'mock_local',
        modelId: config.modelId,
        message: `Mock simulated connection error (${this.simulateError}).`,
      };
    }

    return {
      checkedAt: Date.now(),
      connected: true,
      hasApiKey: false,
      providerKind: 'mock_local',
      modelId: config.modelId,
      latencyMs: 4,
      message: `Mock Provider ready offline using ${config.modelId} persona simulation (Rp0, no API key needed).`,
    };
  }

  public async generate(request: AiProviderGenerateRequest): Promise<AiProviderGenerateResponse> {
    this.lastReceivedSystemInstruction = request.systemInstruction;
    this.lastReceivedPrompt = request.prompt;
    const started = Date.now();

    if (this.simulateError) {
      return {
        ok: false,
        text: '',
        durationMs: 3,
        tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        errorCode: this.simulateError,
        errorMessage: `Simulated AI provider failure: ${this.simulateError}.`,
      };
    }

    const hint = request.mockHint;
    const empName = hint?.employeeName ?? 'Employee';
    const roleTitle = hint?.roleTitle ?? 'Specialist';
    const taskTitle = hint?.taskTitle ?? 'Assigned Task';
    const promptTokens = Math.max(60, Math.round((request.systemInstruction.length + request.prompt.length) / 4));

    let payload: Record<string, unknown>;
    if (hint?.actionType === 'director_plan') {
      payload = {
        planSummary: `${empName} (${roleTitle}) synthesized Owner directive for "${taskTitle}" into scoped division assignments.`,
        proposedTasks: [
          {
            title: `Research Scope: ${taskTitle}`,
            description: 'Validate feasibility and Rp0 constraints using verified company records.',
            divisionId: 'div_research',
            priority: 'High',
            expectedOutput: 'Verified feasibility memo ready for Director and Owner review.',
          },
          {
            title: `Execution Build: ${taskTitle}`,
            description: 'Implement modular operational deliverables per Director plan.',
            divisionId: 'div_engineering',
            priority: 'Normal',
            expectedOutput: 'Tested deliverable submitted for review.',
          },
        ],
        memoryLesson: 'Keep cross-division plans mapped strictly to Owner approval gates.',
      };
    } else if (hint?.actionType === 'manager_breakdown') {
      payload = {
        planSummary: `${empName} (${roleTitle}) structured "${taskTitle}" into division subtasks.`,
        subtasks: [
          {
            title: `Step 1 — Draft Deliverable for ${taskTitle}`,
            description: 'Prepare primary structured draft aligned with division work instructions.',
            priority: 'Normal',
            expectedOutput: 'Completed draft ready for Manager inspection.',
          },
          {
            title: `Step 2 — Verify Checklist for ${taskTitle}`,
            description: 'Cross-check verified knowledge vs unverified assumptions before review.',
            priority: 'Normal',
            expectedOutput: 'Verification checklist attached to submission.',
          },
        ],
        memoryLesson: 'Break parent goals into verifiable division-scoped subtasks.',
      };
    } else if (hint?.actionType === 'manager_review_draft') {
      payload = {
        planSummary: `Manager pre-review analysis for "${taskTitle}".`,
        recommendation: 'manager_review_ready',
        reviewNotes: `${empName} inspected deliverable alignment with expected output. Ready for formal human/supervisor confirmation (no automatic approval applied).`,
      };
    } else {
      payload = {
        planSummary: `${empName} (${roleTitle}) analyzed "${taskTitle}" following role instructions and scoped context.`,
        progressReport: `Completed structured execution for "${taskTitle}" within role boundaries.`,
        deliverableOutput: [
          `Deliverable prepared by ${empName} (${roleTitle})`,
          `Task: ${taskTitle}`,
          '',
          'Summary of Work:',
          '- Reviewed task expectations, supervisor instructions, and scoped context.',
          '- Applied verified company rules (Rp0 cost limit, Owner-only final product & publication approvals).',
          '- Packaged complete work output for formal Manager / Central Director review.',
        ].join('\n'),
        memoryLesson: `Executed "${taskTitle}" cleanly and routed deliverable to Under Review without self-approval.`,
      };
    }

    const text = JSON.stringify(payload, null, 2);
    const outputTokens = Math.max(40, Math.round(text.length / 4));

    return {
      ok: true,
      text,
      durationMs: Math.max(2, Date.now() - started),
      tokenUsage: {
        promptTokens,
        outputTokens,
        totalTokens: promptTokens + outputTokens,
      },
    };
  }
}
