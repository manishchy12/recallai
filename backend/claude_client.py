import asyncio
import os
import json
import re
from typing import List, Dict

import anthropic

MODEL = "claude-sonnet-4-6"


def _client() -> anthropic.Anthropic:
    key = os.getenv("ANTHROPIC_API_KEY")
    if not key:
        raise ValueError("ANTHROPIC_API_KEY not set in environment")
    return anthropic.Anthropic(api_key=key)


async def chat_with_claude(
    system_prompt: str,
    conversation_history: List[Dict[str, str]],
    user_query: str,
    search_context: str,
) -> str:
    client = _client()

    full_user_msg = (
        f"{user_query}\n\n"
        f"[Relevant moments from your video]\n{search_context}"
    )

    # Keep last 18 messages, strip any extra fields (timestamps etc.) the frontend adds
    history = [{"role": m["role"], "content": m["content"]} for m in conversation_history[-18:]]
    messages = history + [{"role": "user", "content": full_user_msg}]

    resp = client.messages.create(
        model=MODEL,
        max_tokens=800,
        system=system_prompt,
        messages=messages,
    )
    return resp.content[0].text


async def generate_dashboard_json(
    search_results: List[dict],
    use_case_config: dict,
) -> dict:
    client = _client()

    # Build context from all search results
    lines = []
    for r in search_results:
        shots = r.get("shots", [])
        if shots:
            from videodb_client import format_time
            lines.append(f"[Search: {r['query']}]")
            for s in shots:
                ts = format_time(s.get("start", 0))
                lines.append(f"  [{ts}] {s.get('text', '').strip()}")
    context = "\n".join(lines) if lines else "No spoken word data found in the video."

    ctx_label = use_case_config.get("dashboard_context", "recording session")

    prompt = f"""You are analyzing a {ctx_label}. Generate a JSON dashboard from the video analysis below.

VIDEO CONTENT:
{context}

Return ONLY valid JSON — no markdown, no extra text. Use this exact structure:
{{
  "metrics": [
    {{"label": "Metric Name", "value": "Formatted Value", "sub": "Short context"}},
    {{"label": "Metric Name", "value": "Formatted Value", "sub": "Short context"}},
    {{"label": "Metric Name", "value": "Formatted Value", "sub": "Short context"}},
    {{"label": "Metric Name", "value": "Formatted Value", "sub": "Short context"}}
  ],
  "moments": [
    {{"time": "MM:SS", "text": "Concise description of this moment", "tag": "Category"}},
    {{"time": "MM:SS", "text": "Concise description of this moment", "tag": "Category"}},
    {{"time": "MM:SS", "text": "Concise description of this moment", "tag": "Category"}}
  ],
  "activityLevels": [50, 60, 45, 70, 80, 65, 55, 90, 75, 85, 60, 70, 55, 65, 80, 75]
}}

Rules:
- metrics: 4 items, relevant to {ctx_label}
- moments: 3 most important moments with real timestamps from the content
- activityLevels: exactly 16 integers 0-100 representing activity intensity across the session timeline"""

    resp = client.messages.create(
        model=MODEL,
        max_tokens=1000,
        messages=[{"role": "user", "content": prompt}],
    )

    text = resp.content[0].text.strip()

    # Strip markdown code fences if present
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)

    return json.loads(text.strip())


async def assess_focus_from_search(
    goal: str,
    goal_shots: List[Dict],
    distract_shots: List[Dict],
    transcript: str,
    chunk_num: int,
) -> dict:
    """Assess focus using VideoDB semantic search results — no screenshots needed."""
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(
        None, _assess_focus_sync, goal, goal_shots, distract_shots, transcript, chunk_num
    )


def _assess_focus_sync(
    goal: str,
    goal_shots: List[Dict],
    distract_shots: List[Dict],
    transcript: str,
    chunk_num: int,
) -> dict:
    client = _client()

    def _fmt_shots(shots, n=5):
        lines = []
        for s in shots[:n]:
            m, sec = divmod(int(s.get("start", 0)), 60)
            lines.append(f"  [{m:02d}:{sec:02d}] {s.get('text', '').strip()}")
        return "\n".join(lines) if lines else "  (none found)"

    goal_ctx = _fmt_shots(goal_shots)
    distract_ctx = _fmt_shots(distract_shots, 3)
    excerpt = (transcript[:500] + "...") if len(transcript) > 500 else transcript

    prompt = f"""You are a focus coach analyzing screen recording segment #{chunk_num + 1}.
User's goal: "{goal}"

CONTENT MATCHING THE GOAL:
{goal_ctx}

POTENTIALLY DISTRACTING CONTENT:
{distract_ctx}

TRANSCRIPT:
{excerpt or "(no speech detected)"}

Is the user ON-TASK or DISTRACTED? Be lenient — give benefit of the doubt when unclear.
Only flag distraction when there is clear evidence of off-task behavior unrelated to the goal.

Reply ONLY with valid JSON:
{{"on_task": true, "confidence": 80, "summary": "Brief description of what they were doing", "suggestion": ""}}

If distracted, set on_task=false and add a short, friendly suggestion."""

    resp = client.messages.create(
        model=MODEL,
        max_tokens=200,
        messages=[{"role": "user", "content": prompt}],
    )

    text = resp.content[0].text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)

    try:
        return json.loads(text.strip())
    except json.JSONDecodeError:
        return {"on_task": True, "confidence": 50, "summary": "Analysis complete", "suggestion": ""}
