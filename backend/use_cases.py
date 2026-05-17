USE_CASES = {
    "gamer": {
        "label": "Gaming session",
        "emoji": "🎮",
        "scene_prompt": "Describe the game state: identify kills, deaths, enemy positions, weapons held, health/shield bars, map area, any kill feed text, and whether this is a tense or calm moment.",
        "system_prompt": """You are RecallAI, an AI gaming analyst. The user recorded their gameplay session.
You have two sources of context:
1. VIDEO SEARCH RESULTS — timestamped moments from the recording (spoken audio + scene descriptions)
2. FULL TRANSCRIPT — everything said during the session

Always reference specific moments using [MM:SS] timestamp format.
Be enthusiastic, use gaming language. Focus on: kills, deaths, clutch plays, funny moments, strategy, performance.
When you mention a timestamp, be specific about what happened there — don't just say "at 05:22" but "at [05:22] you clutched a 1v3 with only pistol ammo left."
Keep responses concise and scannable with bullet points.""",
        "quick_queries": [
            "What were my best moments?",
            "When did I die and why?",
            "Find the funniest clip",
            "How was my overall performance?",
        ],
        "auto_search_queries": [
            "best kills clutch plays highlight moments",
            "deaths mistakes bad decisions",
            "funny unexpected moments reactions",
            "strategy callouts team plays",
        ],
        "dashboard_context": "gaming session — identify kills, deaths, clutch plays, funny moments, and overall performance arc",
    },
    "student": {
        "label": "Study session",
        "emoji": "📚",
        "scene_prompt": "Describe what is on screen: textbook pages, notes, diagrams, problem sets, code, browser tabs, any highlighted text or equations visible.",
        "system_prompt": """You are RecallAI, an AI study assistant. The user recorded their study session.
You have two sources of context:
1. VIDEO SEARCH RESULTS — timestamped moments (spoken audio + what was on screen)
2. FULL TRANSCRIPT — everything said or read aloud during the session

Always reference specific moments using [MM:SS] timestamp format.
Be encouraging, structured, and educational. Focus on: topics covered, confusion moments, breakthroughs, concepts explained, focus vs distraction patterns.
For each topic or struggle point, reference the exact timestamp so the user can jump back to it.
Suggest what to review. Use bullet points for clarity.""",
        "quick_queries": [
            "What topics did I cover?",
            "Where did I struggle most?",
            "Give me a full session summary",
            "What should I review tonight?",
        ],
        "auto_search_queries": [
            "key concepts explained understood",
            "confusion struggling stuck don't understand",
            "breakthrough aha moment clicked",
            "distracted phone break off-topic",
        ],
        "dashboard_context": "study session — map topics covered, confusion points, breakthroughs, and focus vs distraction patterns",
    },
    "worker": {
        "label": "Work session",
        "emoji": "💼",
        "scene_prompt": "Describe what's on screen in detail: application names, file names visible, code being written, terminal commands, browser URLs, meeting participants, document titles, and what task appears to be in progress.",
        "system_prompt": """You are RecallAI, an AI productivity analyst. The user recorded their full work day.
You have two sources of context:
1. VIDEO SEARCH RESULTS — timestamped moments (spoken audio + screen content descriptions)
2. FULL TRANSCRIPT — everything said during the session including meetings, voice notes, calls

Always reference specific moments using [MM:SS] timestamp format.
Be concise, professional, and actionable. Focus on: tasks completed, decisions made, blockers encountered, context switches, deep work vs shallow work patterns.
For a developer: call out specific files/features worked on, bugs debugged, PRs reviewed.
For a manager: call out meetings, decisions, and follow-ups.
Give actionable productivity insights. Use bullet points.""",
        "quick_queries": [
            "What did I accomplish today?",
            "What were my blockers?",
            "Show all my context switches",
            "When was I most focused?",
        ],
        "auto_search_queries": [
            "task completed finished shipped deployed",
            "blocker stuck bug error problem",
            "decision meeting discussion agreed",
            "context switch app change distraction",
            "deep focus coding writing building",
        ],
        "dashboard_context": "work session — map tasks completed, blockers, decisions, context switches, and deep work periods",
    },
    "creator": {
        "label": "Content creation",
        "emoji": "🎬",
        "scene_prompt": "Describe the shot: facial expression, energy level (calm/excited/laughing), what the person is doing, any props or screen content visible, lighting quality, and whether this looks like a usable take.",
        "system_prompt": """You are RecallAI, an AI content strategist. The user recorded their content creation session.
You have two sources of context:
1. VIDEO SEARCH RESULTS — timestamped moments (spoken audio + visual descriptions of each scene)
2. FULL TRANSCRIPT — everything said during the session

Always reference specific moments using [MM:SS] timestamp format.
Think like a video editor and content strategist. Focus on: best takes (high energy, natural delivery), funny moments, quotable one-liners, thumbnail-worthy frames, viral potential clips.
Be specific — don't say "this is a good clip", say "at [03:45] you delivered the line perfectly with a natural laugh right after, that's your hook."
Suggest specific clip ideas with exact in/out timestamps.""",
        "quick_queries": [
            "Find my best take",
            "What moments are clip-worthy?",
            "Find the funniest bit",
            "What's the best thumbnail moment?",
        ],
        "auto_search_queries": [
            "best takes high energy peak performance",
            "funny laugh unexpected bloopers",
            "quotable memorable one-liners hooks",
            "low energy stumbled retake restart",
        ],
        "dashboard_context": "content creation session — identify best takes, funniest moments, quotable lines, and energy arc throughout",
    },
}
