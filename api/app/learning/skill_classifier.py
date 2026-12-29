"""
Batched and cached LLM classifier for assigning items.skill_area.
Validates that returned skill areas strictly belong to settings.skill_areas,
falling back to 'other' if invalid or unassigned.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
from typing import Any

import aiosqlite

from app.ai.llm_router import get_providers
from app.config import settings

logger = logging.getLogger(__name__)

# One-line canonical definitions per skill area
AREA_DEFINITIONS: dict[str, str] = {
    "LLM Architecture & Scaling": "Core transformer architectures, attention mechanisms, MoE, SSMs/Mamba, context scaling, and foundation model pre-training.",
    "Fine-Tuning & Adaptation": "Supervised fine-tuning (SFT), LoRA/QLoRA, parameter-efficient tuning, DPO, RLHF, and domain adaptation.",
    "RAG & Information Retrieval": "Retrieval-augmented generation, vector databases, embeddings, indexing, chunking, and semantic search.",
    "Agentic Systems & Tool Use": "Autonomous agents, multi-agent systems, function/tool calling agents, and autonomous workflow execution. (CRITICAL: Do NOT assign general software libraries, CLIs, or developer tools here unless autonomous agent orchestration is the primary subject).",
    "Inference, Serving & Systems": "High-throughput model serving engines (vLLM, TGI, SGLang), KV cache optimization, batching, speculative decoding, and GPU execution runtimes.",
    "Model Evaluation & Benchmarking": "LLM benchmarks, evaluation frameworks, leaderboards, automated judging, arena rankings, and capability assessment.",
    "Reasoning & Planning": "Chain-of-thought, tree-of-thought, mathematical problem-solving, test-time compute scaling, symbolic reasoning, and step-by-step logic.",
    "Vision & Multimodal AI": "Vision-language models (VLMs), image understanding, video analysis, OCR, visual perception, and cross-modal reasoning.",
    "Diffusion & Generative Media": "Image generation, video synthesis, diffusion models (Flux, Stable Diffusion), and generative media pipelines.",
    "Reinforcement Learning & Alignment": "RL from human/AI feedback, GRPO, reward modeling, policy optimization, and behavioral alignment.",
    "Safety, Red Teaming & Security": "Jailbreak defense, prompt injection mitigation, red teaming, guardrails, watermarking, and AI safety risks.",
    "Prompt Engineering": "System prompt design, in-context few-shot learning, prompt optimization, and structured output formatting.",
    "Code Generation & Software Engineering": "Code synthesis models, programming assistants, automated refactoring, bug fixing, test generation, and repository reasoning.",
    "Local Models & Edge AI": "Running LLMs locally (Ollama, llama.cpp), mobile/embedded AI, on-device neural processing, and desktop AI clients.",
    "Data Curation & Synthetic Data": "Dataset creation, synthetic data generation, web scraping/filtering, deduplication, and data quality curation.",
    "Robotics & Embodied AI": "Physical robot manipulation, locomotion, visual motor policies, embodied agents, and sim-to-real transfer.",
    "Audio, Speech & Music": "Automatic speech recognition (Whisper), text-to-speech (TTS), voice cloning, audio understanding, and music generation.",
    "Quantization & Model Compression": "Weight quantization (GGUF, AWQ, GPTQ, FP8/FP4), distillation, pruning, and low-bit model compression.",
    "AI Tooling & Developer Infra": "Developer SDKs, client libraries, REST/GraphQL APIs, CLI utilities, MLOps, CI/CD pipelines, and general AI engineering tooling.",
    "Ethics, Governance & Policy": "AI regulation (EU AI Act, executive orders), copyright, bias mitigation, societal impact, and governance frameworks.",
    "Mathematics & Theory": "Theoretical deep learning, optimization theory, loss landscapes, linear algebra, and mathematical proofs.",
    "other": "General industry news, company announcements, non-technical commentary, or items that do not fit any technical category above.",
}

# Heuristic keyword mapping for offline/test fallback
_KEYWORD_RULES: list[tuple[list[str], str]] = [
    (["fine-tuning", "finetuning", "lora", "qlora", "sft", "dpo", "rlhf", "grpo", "peft", "adapter"], "Fine-Tuning & Adaptation"),
    (["rag", "retrieval", "vector database", "dense retrieval", "embedding", "chunking", "semantic search"], "RAG & Information Retrieval"),
    (["quantization", "quantize", "gguf", "awq", "gptq", "bitsandbytes", "fp8", "int4", "compression"], "Quantization & Model Compression"),
    (["inference", "serving", "vllm", "tgi", "sglang", "latency", "throughput", "kv cache"], "Inference, Serving & Systems"),
    (["multimodal", "vision-language", "vlm", "ocr", "visual perception", "image understanding"], "Vision & Multimodal AI"),
    (["diffusion", "flux", "stable diffusion", "generative media", "image generation", "video generation"], "Diffusion & Generative Media"),
    (["benchmark", "eval", "leaderboard", "testing harness", "arena ranking"], "Model Evaluation & Benchmarking"),
    (["reasoning", "chain of thought", "mathematical reasoning", "proof", "symbolic logic"], "Reasoning & Planning"),
    (["safety", "red team", "jailbreak", "adversarial", "guardrail", "prompt injection"], "Safety, Red Teaming & Security"),
    (["system prompt", "few-shot", "in-context learning", "prompt optimization"], "Prompt Engineering"),
    (["code generation", "coding assistant", "refactoring", "bug fix", "python script", "typescript"], "Code Generation & Software Engineering"),
    (["ollama", "local model", "edge ai", "on-device", "embedded ai", "llama.cpp"], "Local Models & Edge AI"),
    (["synthetic data", "data curation", "corpus", "dataset filtering", "data pipeline"], "Data Curation & Synthetic Data"),
    (["robotics", "robot", "manipulation", "locomotion", "embodied"], "Robotics & Embodied AI"),
    (["whisper", "speech-to-text", "tts", "asr", "voice cloning", "audio model"], "Audio, Speech & Music"),
    (["transformer architecture", "scaling law", "attention mechanism", "mixture of experts", "moe", "mamba", "ssm"], "LLM Architecture & Scaling"),
    (["autonomous agent", "multi-agent", "agentic", "tool calling agent", "function calling agent", "mcp server"], "Agentic Systems & Tool Use"),
    (["sdk", "cli", "library", "client", "framework", "developer tool", "api client", "toolkit", "release"], "AI Tooling & Developer Infra"),
    (["regulation", "governance", "policy", "eu ai act", "copyright", "ethics"], "Ethics, Governance & Policy"),
    (["gradient descent", "loss function", "optimization theory", "linear algebra"], "Mathematics & Theory"),
]


def heuristic_classify_item(title: str, skill_gained: str = "", key_idea: str = "", category: str = "") -> str:
    """Deterministic keyword fallback matching into canonical settings.skill_areas."""
    combined = f"{title} {skill_gained} {key_idea} {category}".lower()
    for keywords, area in _KEYWORD_RULES:
        if any(kw in combined for kw in keywords):
            if area in settings.skill_areas:
                return area
    if category == "tool":
        return "AI Tooling & Developer Infra"
    return "other"


def _content_hash_for_skill(item_id: int, title: str, skill_gained: str, key_idea: str = "") -> str:
    raw = f"skill_area_v2|{item_id}|{title.strip().lower()}|{skill_gained.strip().lower()}|{key_idea.strip().lower()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


async def classify_and_assign_skill_areas(
    items: list[dict[str, Any]],
    db: aiosqlite.Connection,
    batch_size: int = 20,
    force_refresh: bool = False,
    providers_override: list[Any] | None = None,
) -> dict[int, str]:
    """
    Classify a list of items into skill areas using batched, cached LLM calls.
    Batches of ~20 items. Results keyed strictly by item id.
    Rejects and retries batches whose ids do not match expected ids.
    Returns {item_id: validated_skill_area}.
    Updates items.skill_area in the database for assigned items.
    """
    if not items:
        return {}

    valid_areas_set = set(settings.skill_areas)
    assigned_areas: dict[int, str] = {}
    items_to_process: list[dict[str, Any]] = []

    # 1. Check cache and existing skill_area
    for it in items:
        item_id = it["id"]
        current_area = it.get("skill_area")
        if current_area and current_area in valid_areas_set and not force_refresh:
            assigned_areas[item_id] = current_area
            continue

        c_hash = _content_hash_for_skill(
            item_id,
            it.get("title", ""),
            it.get("skill_gained", ""),
            it.get("key_idea", ""),
        )
        async with db.execute("SELECT output_json FROM llm_cache WHERE content_hash = ?", (c_hash,)) as cur:
            row = await cur.fetchone()
        if row and not force_refresh:
            try:
                area = json.loads(row[0]).get("skill_area")
                if area in valid_areas_set:
                    assigned_areas[item_id] = area
                    continue
            except Exception:
                pass

        items_to_process.append(it)

    if not items_to_process:
        return assigned_areas

    # 2. Process misses in batches of ~20
    providers = providers_override if providers_override is not None else get_providers()
    areas_list_str = "\n".join(
        f"- {a}: {AREA_DEFINITIONS.get(a, '')}" for a in settings.skill_areas
    )

    for i in range(0, len(items_to_process), batch_size):
        batch = items_to_process[i : i + batch_size]
        expected_ids = {str(b["id"]) for b in batch}
        batch_prompt_items = [
            {
                "id": b["id"],
                "title": b.get("title", ""),
                "key_idea": b.get("key_idea", ""),
                "skill_gained": b.get("skill_gained", ""),
            }
            for b in batch
        ]

        prompt = (
            f"You are an AI curriculum classifier. Assign each item to exactly ONE canonical skill area "
            f"from the allowed list below.\n\n"
            f"CRITICAL CLASSIFICATION RULES:\n"
            f"1. Every technical paper, algorithm, model, or tool MUST be assigned to one of the 21 technical skill areas. Never use 'other' for technical AI research or tools.\n"
            f"2. Use 'other' ONLY for non-technical corporate PR, community news, event recaps, or non-technical blog posts.\n"
            f"3. Do NOT assign general software libraries, CLIs, or developer tools to 'Agentic Systems & Tool Use'. General software tools belong in 'AI Tooling & Developer Infra'. Reserve 'Agentic Systems & Tool Use' strictly for autonomous agents, multi-agent frameworks, and function calling.\n"
            f"4. Mathematical papers, regret bounds, bandits, or theoretical analysis belong in 'Mathematics & Theory'.\n"
            f"5. Hallucination detection, benchmarks, and probing belong in 'Model Evaluation & Benchmarking'.\n\n"
            f"Allowed skill areas with definitions:\n{areas_list_str}\n\n"
            f"Items to classify (JSON):\n{json.dumps(batch_prompt_items, indent=2)}\n\n"
            f"Respond with ONLY a valid JSON object mapping item ID to the exact skill area name from the list above. "
            f"You MUST include every item ID from the input list.\n"
            f"Example format:\n{{\"101\": \"AI Tooling & Developer Infra\", \"102\": \"RAG & Information Retrieval\"}}"
        )

        llm_classified = False
        parsed_mapping: dict[str, str] = {}

        if providers:
            for prov in providers:
                # Up to 2 attempts per provider
                for attempt in range(2):
                    try:
                        raw_text, p_toks, c_toks = await prov.complete(prompt)
                        raw_text = raw_text.strip()
                        # Strip possible markdown code fences
                        cleaned = re.sub(r"^```(?:json)?|```$", "", raw_text, flags=re.MULTILINE).strip()
                        # Find outermost JSON object
                        m = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
                        if not m:
                            logger.warning("llm_skill_batch_no_json prov=%s attempt=%d", getattr(prov, "name", "unknown"), attempt)
                            continue

                        candidate = json.loads(m.group(0))
                        if not isinstance(candidate, dict):
                            logger.warning("llm_skill_batch_not_dict prov=%s", getattr(prov, "name", "unknown"))
                            continue

                        mapping = {str(k): str(v).strip() for k, v in candidate.items()}
                        returned_ids = set(mapping.keys())

                        # Strict validation: reject batch if returned IDs do not match expected IDs
                        if returned_ids != expected_ids:
                            logger.warning(
                                "llm_skill_batch_id_mismatch prov=%s expected=%s returned=%s; rejecting batch and retrying",
                                getattr(prov, "name", "unknown"),
                                expected_ids,
                                returned_ids,
                            )
                            continue

                        parsed_mapping = mapping
                        llm_classified = True
                        break
                    except Exception as exc:
                        logger.warning("llm_skill_batch_failed prov=%s attempt=%d err=%s", getattr(prov, "name", "unknown"), attempt, exc)
                        continue
                if llm_classified:
                    break

        # 3. Validate results and apply heuristic fallback where needed
        for it in batch:
            item_id = it["id"]
            raw_area = parsed_mapping.get(str(item_id))
            if raw_area and raw_area in valid_areas_set:
                final_area = raw_area
                area_source = "llm"
            else:
                final_area = heuristic_classify_item(
                    it.get("title", ""),
                    it.get("skill_gained", ""),
                    it.get("key_idea", ""),
                    it.get("category", ""),
                )
                if final_area not in valid_areas_set:
                    final_area = "other"
                area_source = "heuristic"
                logger.debug(
                    "skill_heuristic_fallback item_id=%d title=%r area=%s",
                    item_id, it.get("title", "")[:60], final_area,
                )

            assigned_areas[item_id] = final_area

            # Store in cache
            c_hash = _content_hash_for_skill(
                item_id,
                it.get("title", ""),
                it.get("skill_gained", ""),
                it.get("key_idea", ""),
            )
            try:
                await db.execute(
                    """
                    INSERT OR REPLACE INTO llm_cache
                    (content_hash, provider, model, output_json, prompt_tokens, completion_tokens)
                    VALUES (?, 'classifier', 'batched_skill_v2', ?, ?, 20)
                    """,
                    (c_hash, json.dumps({"skill_area": final_area, "source": area_source}), len(prompt) // 4),
                )
            except Exception as exc:
                logger.debug("cache_store_failed hash=%s err=%s", c_hash, exc)

            # Track source per item for bulk DB update
            it["_assigned_area"] = final_area
            it["_area_source"] = area_source

    # 4. Bulk update items in DB (skill_area + skill_area_source)
    for it in items_to_process:
        item_id = it["id"]
        area = it.get("_assigned_area", assigned_areas.get(item_id, "other"))
        source = it.get("_area_source", "heuristic")
        await db.execute(
            "UPDATE items SET skill_area = ?, skill_area_source = ? WHERE id = ?",
            (area, source, item_id),
        )
    await db.commit()

    return assigned_areas
