import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeClientRequest,
  classifyGeminiError,
  clearAiStatusCacheForTests,
  DEFAULT_FALLBACK_MODELS,
  DEFAULT_GEMINI_MODEL,
  extractRetryAfterSeconds,
  getConfiguredFallbackModels,
  getConfiguredModel,
  isGeminiConfigured,
  resolveGeminiApiKey,
} from './geminiService';
import {
  analyzeRequestRuleBased,
  RULE_BASED_FALLBACK_LABEL,
} from '../src/shared/ruleBasedFallback';
import { runDeterministicGates, runDeterministicSemanticGate } from '../src/shared/verification';

test('resolveGeminiApiKey prioritizes GEMINI_API over GEMINI_API_KEY', () => {
  const key = resolveGeminiApiKey({
    GEMINI_API: 'primary-manual-key',
    GEMINI_API_KEY: 'fallback-reserved-key',
  });
  assert.equal(key, 'primary-manual-key');
});

test('resolveGeminiApiKey falls back to GEMINI_API_KEY when GEMINI_API is absent or blank', () => {
  assert.equal(
    resolveGeminiApiKey({
      GEMINI_API: '   ',
      GEMINI_API_KEY: 'fallback-key-value',
    }),
    'fallback-key-value'
  );
  assert.equal(
    resolveGeminiApiKey({
      GEMINI_API_KEY: 'fallback-only-key',
    }),
    'fallback-only-key'
  );
});

test('resolveGeminiApiKey ignores placeholder template values and falls back cleanly', () => {
  assert.equal(
    resolveGeminiApiKey({
      GEMINI_API: 'YOUR_GEMINI_API_KEY',
      GEMINI_API_KEY: 'real-fallback-key',
    }),
    'real-fallback-key'
  );
  assert.equal(
    resolveGeminiApiKey({
      GEMINI_API: 'MY_GEMINI_API_KEY',
      GEMINI_API_KEY: 'YOUR_GEMINI_API_KEY',
    }),
    null
  );
});

test('isGeminiConfigured returns false when neither key is configured', () => {
  assert.equal(isGeminiConfigured({}), false);
  assert.equal(isGeminiConfigured({ GEMINI_API: '   ' }), false);
  assert.equal(isGeminiConfigured({ GEMINI_API: 'valid-key' }), true);
  assert.equal(isGeminiConfigured({ GEMINI_API_KEY: 'valid-fallback' }), true);
});

test('getConfiguredModel and fallback chain default to quota-efficient Flash-Lite with deduplication', () => {
  assert.equal(getConfiguredModel({}), DEFAULT_GEMINI_MODEL);
  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-3.1-flash-lite');
  assert.deepEqual(getConfiguredFallbackModels({}), [
    DEFAULT_GEMINI_MODEL,
    ...DEFAULT_FALLBACK_MODELS,
  ]);
  assert.deepEqual(
    getConfiguredFallbackModels({
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      GEMINI_FALLBACK_MODELS: 'gemini-3.1-flash-lite, gemini-3.5-flash-lite, gemini-4-hydrogen',
    }),
    ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen']
  );
});

test('classifyGeminiError distinguishes daily quota, temporary rate limit, invalid key, and unavailable model', () => {
  const dailyQuota = classifyGeminiError(
    Object.assign(
      new Error(
        '429 RESOURCE_EXHAUSTED: Quota exceeded for metric generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, Generate content requests per day limit exceeded on Free Tier.'
      ),
      { status: 429 }
    ),
    'gemini-4-hydrogen'
  );
  assert.equal(dailyQuota.payload.code, 'AI_DAILY_QUOTA_EXCEEDED');
  assert.equal(dailyQuota.payload.retryable, false);

  const tempRateLimit = classifyGeminiError(
    Object.assign(
      new Error('429 RESOURCE_EXHAUSTED: Rate limit per minute exceeded. Please retry in 4s.'),
      { status: 429 }
    ),
    'gemini-3.1-flash-lite'
  );
  assert.equal(tempRateLimit.payload.code, 'AI_RATE_LIMITED');
  assert.equal(tempRateLimit.payload.retryable, true);
  assert.equal(tempRateLimit.payload.retryAfterSeconds, 4);

  const invalidKey = classifyGeminiError(
    Object.assign(new Error('403 PERMISSION_DENIED: API_KEY_INVALID'), { status: 403 }),
    'gemini-3.1-flash-lite'
  );
  assert.equal(invalidKey.payload.code, 'AI_AUTH_ERROR');
  assert.equal(invalidKey.payload.retryable, false);

  const missingModel = classifyGeminiError(
    Object.assign(new Error('404 NOT_FOUND: models/gemini-2.5-flash is no longer available'), {
      status: 404,
    }),
    'gemini-2.5-flash'
  );
  assert.equal(missingModel.payload.code, 'AI_MODEL_UNAVAILABLE');
  assert.equal(missingModel.payload.retryable, false);
});

test('extractRetryAfterSeconds parses Retry-After header and retryDelay message', () => {
  const withHeader = {
    response: {
      headers: {
        get: (name: string) => (name === 'retry-after' ? '5' : null),
      },
    },
  };
  assert.equal(extractRetryAfterSeconds(withHeader), 5);
  assert.equal(extractRetryAfterSeconds(new Error('Quota hit, retryDelay: "8s"')), 8);
});

test('analyzeRequestRuleBased dynamically analyzes custom text with verified quotes and clear fallback label', () => {
  const input =
    'We need a booking website for our dental clinic with appointment slots and SMS reminders. We do not need online payment, just a confirmation form. Maybe add a patient blog later if the budget allows. Need it live before Diwali.';
  const result = analyzeRequestRuleBased(input, 'Daily quota exhausted.');

  assert.equal(result.analysisMode, 'rule-based-fallback');
  assert.equal(result.fallbackLabel, RULE_BASED_FALLBACK_LABEL);
  assert.equal(result.trustGateSummary.modelCallsUsed, 0);
  assert.equal(result.trustGateSummary.gate2UnverifiedCount, 0);

  // Every Confirmed and Unclear quote MUST be genuinely verified against input (never fabricated)
  for (const c of result.confirmedRequirements) {
    assert.notEqual(c.quoteVerification.matchType, 'unverified');
    assert.ok(input.includes(c.supportingQuote), `Expected exact substring: ${c.supportingQuote}`);
  }
  for (const u of result.unclearRequirements) {
    assert.notEqual(u.quoteVerification.matchType, 'unverified');
    assert.ok(input.includes(u.supportingQuote), `Expected exact substring: ${u.supportingQuote}`);
  }

  // Must preserve explicit exclusion ("do not need online payment") and NOT mark online payment positive
  assert.ok(result.confirmedRequirements.some((c) => c.isExclusion && /online payment/i.test(c.supportingQuote)));
  assert.ok(
    !result.confirmedRequirements.some((c) => !c.isExclusion && /payment/i.test(c.title))
  );

  // Must flag optional/conditional ("Maybe add a patient blog...") and vague deadline ("before Diwali") as Unclear
  assert.ok(result.unclearRequirements.some((u) => /maybe/i.test(u.supportingQuote)));
  assert.ok(result.unclearRequirements.some((u) => /diwali/i.test(u.supportingQuote)));

  // Must dynamically respect provided concrete budget/deadline on a different request
  const detailed =
    'Build a web portal with user login. Budget is $12,000 and launch deadline is 2026-09-15. Target audience is 500 active users hosted on AWS.';
  const detailedResult = analyzeRequestRuleBased(detailed, 'Temporarily unavailable.');
  assert.ok(!detailedResult.missingInformation.some((m) => /budget/i.test(m.title)));
  assert.ok(!detailedResult.missingInformation.some((m) => /launch date/i.test(m.title)));
});

test('runDeterministicSemanticGate validates alignment with zero extra AI calls', () => {
  const req = 'We need a restaurant website with online ordering and menu display.';
  const gate23 = runDeterministicGates(req, {
    projectTitle: 'Restaurant Website',
    projectOverview: 'A restaurant website.',
    objectives: ['Launch website'],
    confirmedRequirements: [
      {
        title: 'Online ordering capability',
        description: 'Customers can place online orders on the website.',
        category: 'Features & Functionality',
        supportingQuote: 'online ordering',
        isExclusion: false,
      },
      {
        title: 'Blockchain loyalty tokens',
        description: 'Crypto smart contracts for rewards.',
        category: 'Features & Functionality',
        supportingQuote: 'menu display',
        isExclusion: false,
      },
    ],
    unclearRequirements: [],
    missingInformation: [],
    clientQuestions: [],
    deliverables: [],
    constraints: [],
    pendingDecisions: [],
    recommendedNextSteps: ['Confirm scope'],
  });

  const gate4 = runDeterministicSemanticGate(gate23);
  assert.equal(gate4.gate4Ran, true);
  assert.equal(gate4.confirmedRequirements.length, 1);
  assert.equal(gate4.confirmedRequirements[0].title, 'Online ordering capability');
  assert.equal(gate4.gate4DowngradedCount, 1);
  assert.ok(gate4.unclearRequirements.some((u) => u.title === 'Blockchain loyalty tokens'));
});

test('Controlled simulated Gemini API failure triggers honest Rule-Based Fallback without fabricated quotes (TEST 9)', async () => {
  const input =
    'Build a fitness app with daily workout tracking and reminders. Do not collect location or contacts.';
  const simulatedErr = Object.assign(new Error('503 Service Unavailable: upstream maintenance'), {
    status: 503,
  });

  try {
    const result = await analyzeClientRequest(input, undefined, {
      _forceFailureForTest: simulatedErr,
    });

    assert.equal(result.analysisMode, 'rule-based-fallback');
    assert.equal(result.fallbackLabel, RULE_BASED_FALLBACK_LABEL);
    assert.equal(result.trustGateSummary.modelCallsUsed, 0);
    assert.equal(result.trustGateSummary.gate2UnverifiedCount, 0);

    for (const c of result.confirmedRequirements) {
      assert.notEqual(c.quoteVerification.matchType, 'unverified');
      assert.ok(input.includes(c.supportingQuote), `Expected exact substring: ${c.supportingQuote}`);
    }
    for (const u of result.unclearRequirements) {
      assert.notEqual(u.quoteVerification.matchType, 'unverified');
      assert.ok(input.includes(u.supportingQuote), `Expected exact substring: ${u.supportingQuote}`);
    }

    const privacy = result.confirmedRequirements.find((c) => c.isExclusion);
    assert.ok(privacy, 'Expected privacy constraint recognized in fallback');
    assert.equal(privacy.constraintKind, 'constraint');
    assert.equal(privacy.supportingQuote, 'Do not collect location or contacts');
  } finally {
    clearAiStatusCacheForTests();
  }
});

