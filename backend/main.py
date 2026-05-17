import asyncio
import json
import os
import re
import tempfile
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Dict, List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv(dotenv_path=Path(__file__).parent.parent / ".env", override=True)

from use_cases import USE_CASES
from videodb_client import (
    format_time,
    get_video_status,
    index_spoken_word,
    search_video,
    upload_video,
)
from claude_client import chat_with_claude, generate_dashboard_json

app = FastAPI(title="RecallAI", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

FRONTEND_DIR = Path(__file__).parent.parent / "frontend"


# ─── Config & Health ──────────────────────────────────────────────────────────

@app.get("/api/config")
async def get_config():
    return {
        "google_client_id": os.getenv("GOOGLE_CLIENT_ID", ""),
        "has_anthropic_key": bool(os.getenv("ANTHROPIC_API_KEY")),
    }


@app.get("/api/health")
async def health():
    return {"status": "ok", "has_anthropic_key": bool(os.getenv("ANTHROPIC_API_KEY"))}


# ─── VideoDB Proxy Endpoints ──────────────────────────────────────────────────

@app.post("/api/proxy/videodb/upload")
async def proxy_upload(request: Request, videodb_key: str, name: str = "recording"):
    """Receive raw video bytes, write to temp file, upload via VideoDB SDK (handles S3 internally)."""
    import tempfile
    import asyncio
    from concurrent.futures import ThreadPoolExecutor

    if not videodb_key:
        raise HTTPException(status_code=400, detail="videodb_key required")

    # Stream raw body to a temp file — no multipart parsing, no size limits
    content_type = request.headers.get("content-type", "video/mp4")
    ext = ".mp4"
    if "quicktime" in content_type or "mov" in content_type:
        ext = ".mov"
    elif "webm" in content_type:
        ext = ".webm"
    elif "avi" in content_type:
        ext = ".avi"

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            async for chunk in request.stream():
                tmp.write(chunk)
            tmp_path = tmp.name

        file_mb = os.path.getsize(tmp_path) / 1024 / 1024
        print(f"[UPLOAD] received {file_mb:.1f} MB ({ext})")

        # Convert WebM to MP4 so VideoDB processes it synchronously (WebM triggers slow async path)
        upload_path = tmp_path
        converted_path = None
        if ext == ".webm":
            import subprocess
            converted_path = tmp_path.replace(".webm", ".mp4")
            print(f"[UPLOAD] converting WebM → MP4...")
            result = subprocess.run(
                ["ffmpeg", "-y", "-i", tmp_path, "-c:v", "libx264", "-preset", "fast",
                 "-crf", "28", "-c:a", "aac", "-movflags", "+faststart", converted_path],
                capture_output=True, timeout=300,
            )
            if result.returncode == 0:
                upload_path = converted_path
                print(f"[UPLOAD] converted to MP4 ({os.path.getsize(converted_path)/1024/1024:.1f} MB)")
            else:
                print(f"[UPLOAD] ffmpeg failed, uploading original WebM")

        def _sdk_upload():
            import videodb as vdb
            conn = vdb.connect(api_key=videodb_key)
            print(f"[UPLOAD] uploading via SDK...")
            video = conn.upload(file_path=upload_path, name=name)
            print(f"[UPLOAD] done, video_id={video.id}")
            return {"data": {"id": video.id, "name": getattr(video, "name", name)}}

        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor(max_workers=1) as executor:
            result = await loop.run_in_executor(executor, _sdk_upload)

        return result

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        for p in [tmp_path, converted_path]:
            if p:
                try: os.unlink(p)
                except Exception: pass


@app.post("/api/proxy/videodb/index")
async def proxy_index(request: Request):
    """Index spoken words + scenes via SDK."""
    body = await request.json()
    video_id: str = body.get("video_id", "")
    videodb_key: str = body.get("videodb_key", "")
    use_case: str = body.get("use_case", "")
    if not video_id or not videodb_key:
        raise HTTPException(status_code=400, detail="video_id and videodb_key required")

    # Pick scene prompt based on use case
    uc = USE_CASES.get(use_case, {})
    scene_prompt = uc.get("scene_prompt") or "Describe what is happening in this scene in detail."

    def _sdk_index():
        import videodb as vdb
        conn = vdb.connect(api_key=videodb_key)
        coll = conn.get_collection()
        video = coll.get_video(video_id)
        has_speech = True
        try:
            video.index_spoken_words(force=True)
            print(f"[INDEX] spoken word complete for {video_id}")
        except Exception as e:
            has_speech = False
            print(f"[INDEX] spoken word failed (no audio?): {e} — continuing with scene index only")
        try:
            video.index_scenes(prompt=scene_prompt)
            print(f"[INDEX] scene indexing started for {video_id}")
        except Exception as e:
            print(f"[INDEX] scene indexing failed: {e}")
        return {"success": True, "video_id": video_id, "status": "indexed", "has_speech": has_speech}

    try:
        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor(max_workers=1) as executor:
            result = await loop.run_in_executor(executor, _sdk_index)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/proxy/videodb/list")
async def proxy_list(videodb_key: str):
    def _sdk_list():
        import videodb as vdb
        conn = vdb.connect(api_key=videodb_key)
        coll = conn.get_collection()
        videos = coll.get_videos()
        result = []
        for v in videos:
            result.append({
                "id": v.id,
                "name": getattr(v, "name", None) or getattr(v, "title", None) or v.id,
                "created_at": str(getattr(v, "created_at", "") or ""),
            })
        return result

    try:
        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor(max_workers=1) as executor:
            videos = await loop.run_in_executor(executor, _sdk_list)
        return {"videos": videos}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/proxy/videodb/status")
async def proxy_status(video_id: str, videodb_key: str):
    try:
        result = await get_video_status(video_id, videodb_key)
        return result
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail=e.response.text)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/proxy/videodb/search")
async def proxy_search(request: Request):
    body = await request.json()
    video_id: str = body.get("video_id", "")
    query: str = body.get("query", "")
    videodb_key: str = body.get("videodb_key", "")
    result_threshold: int = body.get("result_threshold", 5)
    if not video_id or not query or not videodb_key:
        raise HTTPException(status_code=400, detail="video_id, query, videodb_key required")

    def _sdk_search():
        import videodb as vdb
        conn = vdb.connect(api_key=videodb_key)
        coll = conn.get_collection()
        video = coll.get_video(video_id)

        def _extract(results):
            shots = []
            for shot in (getattr(results, "shots", None) or []):
                shots.append({
                    "start": getattr(shot, "start", 0),
                    "end": getattr(shot, "end", 0),
                    "text": getattr(shot, "text", "") or getattr(shot, "transcript", "") or getattr(shot, "description", "") or "",
                })
            return shots

        shots = _extract(video.search(
            query=query,
            search_type=vdb.SearchType.semantic,
            index_type=vdb.IndexType.spoken_word,
            result_threshold=result_threshold,
        ))
        if not shots:
            try:
                shots = _extract(video.search(
                    query=query,
                    search_type=vdb.SearchType.semantic,
                    index_type=vdb.IndexType.scene,
                    result_threshold=result_threshold,
                ))
            except Exception:
                pass
        print(f"[SEARCH SDK] video={video_id} query={query!r} shots_found={len(shots)}")
        if shots:
            print(f"[SEARCH SDK] sample: {shots[0]}")
        return {"data": {"shots": shots}}

    try:
        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor(max_workers=1) as executor:
            result = await loop.run_in_executor(executor, _sdk_search)
        return result
    except Exception as e:
        print(f"[SEARCH SDK ERROR] {type(e).__name__}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ─── Chat Endpoint ────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    query: str
    video_id: str = ""
    video_ids: List[str] = []   # multi-video support
    use_case: str
    videodb_key: str
    conversation_history: List[Dict] = []


def _sdk_search_video(videodb_key: str, video_id: str, query: str, result_threshold: int = 8) -> List[dict]:
    """Search spoken word + scene indexes, return shots with player URLs."""
    import videodb as vdb
    conn = vdb.connect(api_key=videodb_key)
    coll = conn.get_collection()
    video = coll.get_video(video_id)

    def _extract(results) -> List[dict]:
        shots = []
        for shot in (getattr(results, "shots", None) or []):
            shots.append({
                "start": getattr(shot, "start", 0),
                "end": getattr(shot, "end", 0),
                "text": (getattr(shot, "text", "") or getattr(shot, "transcript", "") or
                         getattr(shot, "description", "") or ""),
                "score": getattr(shot, "search_score", None),
                "stream_url": getattr(shot, "stream_url", None),
                "player_url": getattr(shot, "player_url", None),
            })
        return shots

    # Spoken word search
    shots = []
    try:
        shots = _extract(video.search(
            query=query,
            search_type=vdb.SearchType.semantic,
            index_type=vdb.IndexType.spoken_word,
            result_threshold=result_threshold,
            score_threshold=0.1,
        ))
    except Exception as e:
        if "No results found" not in str(e):
            print(f"[SEARCH] spoken_word error: {e}")

    # Scene search using most recent scene index
    if not shots:
        try:
            scene_indexes = video.list_scene_index()
            scene_index_id = None
            if scene_indexes:
                entry = scene_indexes[-1]
                scene_index_id = (
                    entry.get("scene_index_id")
                    or entry.get("id")
                    or (entry if isinstance(entry, str) else None)
                )
            kwargs = {"scene_index_id": scene_index_id} if scene_index_id else {}
            shots = _extract(video.search(
                query=query,
                search_type=vdb.SearchType.semantic,
                index_type=vdb.IndexType.scene,
                result_threshold=result_threshold,
                score_threshold=0.1,
                **kwargs,
            ))
        except Exception as e:
            if "No results found" not in str(e):
                print(f"[SEARCH] scene error: {e}")

    print(f"[SEARCH] video={video_id} query={query!r} shots={len(shots)}")
    return shots


def _sdk_get_transcript(videodb_key: str, video_id: str) -> str:
    """Return full transcript text, empty string on failure."""
    import videodb as vdb
    conn = vdb.connect(api_key=videodb_key)
    coll = conn.get_collection()
    video = coll.get_video(video_id)
    try:
        text = video.get_transcript_text()
        return text or ""
    except Exception:
        return ""


@app.post("/api/chat")
async def chat(req: ChatRequest):
    uc = USE_CASES.get(req.use_case)
    if not uc:
        raise HTTPException(status_code=400, detail=f"Unknown use case: {req.use_case}")

    # Resolve video IDs: prefer explicit list, fall back to single ID
    video_ids = req.video_ids or ([req.video_id] if req.video_id else [])
    if not video_ids:
        raise HTTPException(status_code=400, detail="video_id or video_ids required")

    search_context = "(No search results — video may not be indexed yet)"
    shots_found = 0
    source_timestamps: List[str] = []
    shot_players: dict = {}  # timestamp -> player_url

    try:
        loop = asyncio.get_event_loop()
        workers = min(len(video_ids) * 2, 8)
        with ThreadPoolExecutor(max_workers=workers) as executor:
            search_futs = [
                loop.run_in_executor(executor, _sdk_search_video, req.videodb_key, vid, req.query)
                for vid in video_ids
            ]
            transcript_futs = [
                loop.run_in_executor(executor, _sdk_get_transcript, req.videodb_key, vid)
                for vid in video_ids
            ]
            all_results = await asyncio.gather(*search_futs, *transcript_futs, return_exceptions=True)

        all_shots_lists = all_results[:len(video_ids)]
        all_transcripts = all_results[len(video_ids):]

        # Merge shots from all videos, sort by score descending
        merged_shots = []
        for shots in all_shots_lists:
            if isinstance(shots, list):
                merged_shots.extend(shots)
        merged_shots.sort(key=lambda x: x.get("score") or 0, reverse=True)
        top_shots = merged_shots[:12]

        if top_shots:
            shots_found = len(top_shots)
            lines = []
            for shot in top_shots:
                ts = format_time(shot["start"])
                text = shot["text"].strip()
                lines.append(f"[{ts}] {text}")
                source_timestamps.append(ts)
                if shot.get("player_url"):
                    shot_players[ts] = shot["player_url"]
            search_context = "\n".join(lines)
        else:
            # Fall back to combined transcripts
            combined = "\n".join(
                t for t in all_transcripts if isinstance(t, str) and t
            )
            if combined:
                words = combined.split()
                excerpt = " ".join(words[:1500])
                search_context = f"(Full transcript excerpt)\n{excerpt}"

    except Exception as e:
        search_context = f"(Search unavailable: {str(e)[:120]})"

    try:
        reply = await chat_with_claude(
            system_prompt=uc["system_prompt"],
            conversation_history=req.conversation_history,
            user_query=req.query,
            search_context=search_context,
        )

        reply_timestamps = re.findall(r"\[(\d{1,2}:\d{2})\]", reply)
        all_timestamps = list(dict.fromkeys(source_timestamps + reply_timestamps))

        return {
            "reply": reply,
            "timestamps": all_timestamps,
            "shots_found": shots_found,
            "shot_players": shot_players,
        }
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI error: {str(e)}")


# ─── Focus Mode ──────────────────────────────────────────────────────────────
#
# Browser records in 30s stop/restart cycles → each cycle produces a complete
# standalone WebM blob → POST /chunk → ffmpeg WebM→MP4 → upload to VideoDB →
# index_spoken_words() → search() goal + distraction queries → Claude assess → SSE

_focus_sessions: dict = {}


class FocusSessionStartRequest(BaseModel):
    goal: str
    use_case: str = "worker"
    videodb_key: str


# ── Session start ─────────────────────────────────────────────────────────────

@app.post("/api/focus/session/start")
async def focus_session_start(req: FocusSessionStartRequest):
    session_id = uuid.uuid4().hex[:8]
    sess: dict = {
        "goal": req.goal,
        "videodb_key": req.videodb_key,
        "use_case": req.use_case,
        "queue": asyncio.Queue(),
        "video_ids": [],
        "chunk_count": 0,
        "mode": "segments",
    }
    _focus_sessions[session_id] = sess
    print(f"[FOCUS] session started id={session_id} goal={req.goal!r}")
    return {"session_id": session_id, "mode": "segments"}


# ── Chunk ingest ──────────────────────────────────────────────────────────────

@app.post("/api/focus/session/{session_id}/chunk")
async def focus_chunk(session_id: str, request: Request, chunk_num: int = 0):
    sess = _focus_sessions.get(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Focus session not found")

    sess["chunk_count"] += 1

    tmp_webm = None
    mp4_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".webm") as tmp:
            async for part in request.stream():
                tmp.write(part)
            tmp_webm = tmp.name

        file_mb = os.path.getsize(tmp_webm) / 1024 / 1024
        print(f"[FOCUS] chunk session={session_id} num={chunk_num} size={file_mb:.1f}MB")

        if file_mb < 0.05:
            os.unlink(tmp_webm); tmp_webm = None
            return {"status": "skipped", "reason": "too small"}

        import subprocess as _sub
        mp4_path = tmp_webm.replace(".webm", ".mp4")
        r = _sub.run(
            ["ffmpeg", "-y", "-i", tmp_webm, "-c:v", "libx264", "-preset", "ultrafast",
             "-crf", "30", "-c:a", "aac", "-movflags", "+faststart", mp4_path],
            capture_output=True, timeout=120,
        )
        os.unlink(tmp_webm); tmp_webm = None

        if r.returncode != 0:
            print(f"[FOCUS] ffmpeg failed: {r.stderr.decode()[:300]}")
            if os.path.exists(mp4_path): os.unlink(mp4_path)
            mp4_path = None
            return {"status": "skipped", "reason": "conversion failed"}

        upload_path, mp4_path = mp4_path, None
        asyncio.create_task(_process_focus_segment(session_id, sess, upload_path, chunk_num))
        return {"status": "processing", "chunk": chunk_num}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        for p in [tmp_webm, mp4_path]:
            if p and os.path.exists(p):
                try: os.unlink(p)
                except Exception: pass


# ── Segment upload + assess ───────────────────────────────────────────────────

async def _process_focus_segment(session_id: str, sess: dict, upload_path: str, chunk_num: int):
    loop = asyncio.get_event_loop()
    goal, videodb_key = sess["goal"], sess["videodb_key"]
    video_id = None
    try:
        def _upload_and_index():
            import videodb as vdb
            conn = vdb.connect(api_key=videodb_key)
            video = conn.upload(file_path=upload_path, name=f"focus-{session_id}-seg{chunk_num}")
            print(f"[FOCUS] uploaded {video.id} seg={chunk_num}")
            try:
                video.index_spoken_words()
            except Exception as e:
                print(f"[FOCUS] index failed: {e}")
            return video.id

        with ThreadPoolExecutor(max_workers=1) as ex:
            video_id = await loop.run_in_executor(ex, _upload_and_index)

        sess["video_ids"].append(video_id)
        goal_shots = _sdk_search_video(videodb_key, video_id, goal, result_threshold=5)
        dist_shots = _sdk_search_video(
            videodb_key, video_id,
            "social media browsing news entertainment YouTube distracted", result_threshold=5,
        )
        transcript = _sdk_get_transcript(videodb_key, video_id)

        from claude_client import assess_focus_from_search
        assessment = await assess_focus_from_search(goal, goal_shots, dist_shots, transcript, chunk_num)

        await sess["queue"].put({
            "type": "focus_check", "chunk": chunk_num, "video_id": video_id,
            "on_task": assessment.get("on_task", True),
            "confidence": assessment.get("confidence", 70),
            "summary": assessment.get("summary", ""),
            "suggestion": assessment.get("suggestion", ""),
        })

    except Exception as e:
        print(f"[FOCUS] segment {chunk_num} error: {e}")
        if video_id and video_id not in sess["video_ids"]:
            sess["video_ids"].append(video_id)
        await sess["queue"].put({"type": "error", "chunk": chunk_num, "message": str(e)[:120]})
    finally:
        if upload_path and os.path.exists(upload_path):
            try: os.unlink(upload_path)
            except Exception: pass


# ── SSE events ────────────────────────────────────────────────────────────────

@app.get("/api/focus/session/{session_id}/events")
async def focus_session_events(session_id: str):
    sess = _focus_sessions.get(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Focus session not found")

    async def _generate():
        yield f"data: {json.dumps({'type': 'connected', 'session_id': session_id, 'mode': sess['mode']})}\n\n"
        while True:
            try:
                event = await asyncio.wait_for(sess["queue"].get(), timeout=25.0)
                yield f"data: {json.dumps(event)}\n\n"
                if event.get("type") == "session_ended":
                    break
            except asyncio.TimeoutError:
                yield f"data: {json.dumps({'type': 'heartbeat'})}\n\n"

    return StreamingResponse(
        _generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ── Session end ───────────────────────────────────────────────────────────────

@app.post("/api/focus/session/{session_id}/end")
async def focus_session_end(session_id: str):
    sess = _focus_sessions.get(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Focus session not found")

    chunks = sess.get("chunk_count", 0)
    video_ids = list(sess.get("video_ids", []))

    await sess["queue"].put({"type": "session_ended", "video_ids": video_ids, "chunks": chunks})

    async def _cleanup():
        await asyncio.sleep(30)
        _focus_sessions.pop(session_id, None)
    asyncio.create_task(_cleanup())

    print(f"[FOCUS] session ended id={session_id} video_ids={video_ids}")
    return {"video_ids": video_ids, "chunk_count": chunks}


# ─── Transcript Endpoint ─────────────────────────────────────────────────────

@app.get("/api/transcript")
async def get_transcript(video_id: str, videodb_key: str):
    loop = asyncio.get_event_loop()
    with ThreadPoolExecutor(max_workers=1) as executor:
        text = await loop.run_in_executor(executor, _sdk_get_transcript, videodb_key, video_id)
    return {"transcript": text, "length": len(text)}


# ─── Highlight Reel Endpoint ──────────────────────────────────────────────────

class CompileRequest(BaseModel):
    video_id: str
    videodb_key: str
    timestamps: List[str]  # ["MM:SS", ...]
    window_secs: float = 15.0  # seconds around each timestamp


def _ts_to_secs(ts: str) -> float:
    parts = ts.split(":")
    return int(parts[0]) * 60 + int(parts[1])


@app.post("/api/compile")
async def compile_highlights(req: CompileRequest):
    def _do_compile():
        import videodb as vdb
        conn = vdb.connect(api_key=req.videodb_key)
        coll = conn.get_collection()
        video = coll.get_video(req.video_id)

        timeline = []
        seen = set()
        for ts in req.timestamps:
            try:
                mid = _ts_to_secs(ts)
                start = max(0, mid - req.window_secs / 2)
                end = mid + req.window_secs / 2
                key = (round(start), round(end))
                if key not in seen:
                    seen.add(key)
                    timeline.append((start, end))
            except Exception:
                continue

        if not timeline:
            return {"stream_url": None, "player_url": None, "clip_count": 0}

        stream_url = video.generate_stream(timeline=timeline)
        player_url = f"https://console.videodb.io/player?url={stream_url}" if stream_url else None
        return {"stream_url": stream_url, "player_url": player_url, "clip_count": len(timeline)}

    try:
        loop = asyncio.get_event_loop()
        with ThreadPoolExecutor(max_workers=1) as executor:
            result = await loop.run_in_executor(executor, _do_compile)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ─── Dashboard Endpoint ───────────────────────────────────────────────────────

class DashboardRequest(BaseModel):
    video_id: str = ""
    video_ids: List[str] = []   # multi-video support
    use_case: str
    videodb_key: str


@app.post("/api/dashboard")
async def dashboard(req: DashboardRequest):
    uc = USE_CASES.get(req.use_case)
    if not uc:
        raise HTTPException(status_code=400, detail=f"Unknown use case: {req.use_case}")

    video_ids = req.video_ids or ([req.video_id] if req.video_id else [])
    if not video_ids:
        raise HTTPException(status_code=400, detail="video_id or video_ids required")

    auto_queries = uc.get("auto_search_queries", [])

    async def run_search(query: str) -> dict:
        loop = asyncio.get_event_loop()
        workers = min(len(video_ids), 4)
        with ThreadPoolExecutor(max_workers=workers) as executor:
            futs = [
                loop.run_in_executor(executor, _sdk_search_video, req.videodb_key, vid, query)
                for vid in video_ids
            ]
            results = await asyncio.gather(*futs, return_exceptions=True)
        merged = []
        for r in results:
            if isinstance(r, list):
                merged.extend(r)
        merged.sort(key=lambda x: x.get("score") or 0, reverse=True)
        return {"query": query, "shots": merged[:10]}

    # Parallel searches across all queries
    search_results = list(await asyncio.gather(*[run_search(q) for q in auto_queries]))

    try:
        data = await generate_dashboard_json(search_results, uc)
        return data
    except Exception as e:
        total_shots = sum(len(r["shots"]) for r in search_results)
        return {
            "metrics": [
                {"label": "Moments Found", "value": str(total_shots), "sub": "From semantic search"},
                {"label": "Searches Run", "value": str(len(auto_queries)), "sub": "Parallel queries"},
                {"label": "Session Type", "value": uc["label"], "sub": "Selected use case"},
                {"label": "Status", "value": "Partial", "sub": "Ask Claude for details"},
            ],
            "moments": [
                {"time": "00:00", "text": "Dashboard generation failed — try refreshing", "tag": "Error"},
                {"time": "00:00", "text": "Use chat to explore your session manually", "tag": "Tip"},
                {"time": "00:00", "text": "Check that your video is fully indexed", "tag": "Tip"},
            ],
            "activityLevels": [50] * 16,
            "_error": str(e),
        }


# ─── Frontend Serving (catch-all, must be last) ───────────────────────────────

@app.get("/style.css")
async def serve_css():
    return FileResponse(FRONTEND_DIR / "style.css", media_type="text/css")


@app.get("/app.js")
async def serve_js():
    return FileResponse(FRONTEND_DIR / "app.js", media_type="application/javascript")


@app.get("/")
async def serve_index():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/{path:path}")
async def serve_frontend(path: str):
    try:
        candidate = (FRONTEND_DIR / path).resolve()
        frontend_resolved = FRONTEND_DIR.resolve()
        # Basic path traversal guard
        if str(candidate).startswith(str(frontend_resolved)) and candidate.is_file():
            return FileResponse(candidate)
    except Exception:
        pass
    return FileResponse(FRONTEND_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", 8002))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
