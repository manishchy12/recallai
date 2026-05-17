#!/bin/bash
echo "Starting RecallAI..."
cd "$(dirname "$0")/backend"
pip install -r requirements.txt -q
uvicorn main:app --host 0.0.0.0 --port 8002 --reload
