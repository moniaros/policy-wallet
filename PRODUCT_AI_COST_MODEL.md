# Model spend and safety

## What runs
Date checks, household and benefit calculations, the prevention agenda, score explanation, price differences, reports, contact lookup, claims, notification generation and scenario matching use stored structured evidence. Reuse the current extraction cache. Never send journal files to a model. Repeated visits and delayed reminder checks add no model calls. The reminder worker reads the current use when a period exists. Monitor database latency separately from AI spend. Scenario matching checks coverage descriptions and exclusions locally. Missing evidence stays unconfirmed. A grounded follow-up is optional and user initiated.

| Plan | Incremental calls | Budget control |
|---|---|---|
| Free | Zero | Existing initial parsing rules continue. No model on preview or refresh. |
| Plus | One owner scenario follow-up per Athens day by default | PLUS_SCENARIO_DAILY_LIMIT accepts 0 to 3, 0 disables. 700 output-token ceiling on the special path. |
| Family | Existing interactive questions | Existing configured daily limit and token controls. No extra allowance. |

The Plus allowance applies to an owner with a reading and a current validated document or accepted legacy equivalent. It does not open general wallet Q&A. A plan already entitled to general Q&A uses its configured allowance. Concurrent requests compete for one unique pending slot. Failed requests can release the slot. Investigate stale SCENARIO_PENDING events if calls fail abruptly. Do not retry a billable request blindly.

The shared wallet action checks access to the exact policy, owner AI consent, input safety, abuse limits and 15,000 tokens of headroom before calling the gateway. This headroom is a budget check, not an actual cost measurement. The baseline monthly pools in plan-defaults are 600,000 for Plus and 8,700,000 for Family. The effective catalogue, gateway settings, existing purchased credits and monthly token meter apply. Never reuse a generated answer across accounts or document versions. The existing gateway controls provider and prompt handling. Review prompt injection and citation accuracy against adversarial fixtures before allowing a new model.

## Economics to validate
Use per-model billed input, cached input and output tokens multiplied by the applicable price per million, divided by one million. Add verification calls, embeddings, retries and conversion to EUR at the billing rate. Group by locked monthly tier and operation. Count denied requests separately. No inferred savings from a cache hit without usage data.

At 31 Plus questions, 15,000 tokens of headroom per call totals 465,000. Three per day could require 1,395,000 over the month. That exceeds the base pool even before document analysis. Keep the default until actual peak consumption is known. At the proposed annual prices gross monthly equivalents are €3.25 and approximately €6.58 before taxes, fees, support and refunds. For a hypothetical 70% contribution target the maximum model budget is 30% of net revenue less other variable costs. Pause expansion if nonpositive. Inspect cost, latency, refusals and ungrounded responses by plan. No vendor rate, margin or paid conversion has been assumed as a result.

## Candidate after 8a7089cc
The shared agenda, schedule identity comparison, eligibility qualifiers, value comparisons, communication log and topic-specific advisor drafts add zero model calls. The default advisor text is deterministic and is shown to the sender before any sharing. Scenario checks reuse the current structured reading and withhold stale source citations. No cross-user answer cache was added. Changes to documents, consent or plan must precede any reuse.

Local checks used synthetic readings and disabled external model keys. They test refusal paths, scope and arithmetic. They cannot establish production grounding quality, latency, measured unit cost or a future margin. Validate the existing provider budget and stop conditions before raising limits.
