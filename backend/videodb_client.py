import httpx

VIDEODB_BASE = "https://api.videodb.io"


def _headers(api_key: str) -> dict:
    return {"x-access-token": api_key}


async def upload_video(file_content: bytes, filename: str, api_key: str) -> dict:
    async with httpx.AsyncClient(timeout=1800.0) as client:
        resp = await client.post(
            f"{VIDEODB_BASE}/video",
            headers=_headers(api_key),
            files={"file": (filename, file_content, "video/mp4")},
            data={"name": filename},
        )
        resp.raise_for_status()
        return resp.json()


async def index_spoken_word(video_id: str, api_key: str) -> dict:
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            f"{VIDEODB_BASE}/video/{video_id}/index",
            headers=_headers(api_key),
            json={"index_type": "spoken_word", "language_code": None, "force": False},
        )
        resp.raise_for_status()
        return resp.json()


async def get_video_status(video_id: str, api_key: str) -> dict:
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.get(
            f"{VIDEODB_BASE}/video/{video_id}",
            headers=_headers(api_key),
        )
        resp.raise_for_status()
        return resp.json()


async def search_video(video_id: str, query: str, api_key: str, result_threshold: int = 5) -> dict:
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            f"{VIDEODB_BASE}/video/{video_id}/search",
            headers=_headers(api_key),
            json={
                "query": query,
                "search_type": "semantic",
                "index_type": "spoken_word",
                "result_threshold": result_threshold,
                "score_threshold": 0.2,
            },
        )
        resp.raise_for_status()
        raw = resp.json()
        print(f"[SEARCH] video={video_id} query={query!r}")
        print(f"[SEARCH] success={raw.get('success')} message={raw.get('message')!r} data={str(raw.get('data'))[:200]}")

    # Normalize to {"data": {"shots": [...]}} regardless of API response shape
    data = raw.get("data", raw)
    shots = data.get("shots", [])
    if not shots:
        # SDK format: data.results[*].docs
        for result in data.get("results", []):
            for doc in result.get("docs", []):
                shots.append({
                    "start": doc.get("start", 0),
                    "end": doc.get("end", 0),
                    "text": doc.get("text", ""),
                })

    return {"data": {"shots": shots}}


def format_time(seconds: float) -> str:
    m = int(seconds // 60)
    s = int(seconds % 60)
    return f"{m:02d}:{s:02d}"
