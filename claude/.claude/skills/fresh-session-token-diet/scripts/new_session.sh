#!/usr/bin/env bash
# Run one task in a fresh Claude Code session that reads only GUIDE.md.
# Usage: ./new_session.sh GUIDE.md "Make video #12 about penguins" [model=sonnet] [dir=.]
# Output: ./jobs/<time>_job/ brief.md, status.txt, result.md, run.json
set -euo pipefail
GUIDE="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
TASK="$2"
MODEL="${3:-sonnet}"
DIR="$(cd "${4:-.}" && pwd)"
JOB="$DIR/jobs/$(date +%Y%m%d_%H%M%S)_job"
mkdir -p "$JOB"
cat > "$JOB/brief.md" <<EOF
You are a fresh work session. Do not look for earlier conversations.
1. Read this guide first and follow it exactly: $GUIDE
2. Do this one task: $TASK
3. Work in: $DIR
4. Do not publish, delete files or spend money on paid generation unless the guide or the task says so. If you need a decision from the user, stop and write the question in the report.
5. When done, write a short report to $JOB/result.md : what you made (full paths), checks you ran, problems, questions.
EOF
echo running > "$JOB/status.txt"
cd "$DIR"
if claude -p --model "$MODEL" --output-format json --permission-mode acceptEdits < "$JOB/brief.md" > "$JOB/run.json" 2>&1; then
  echo done > "$JOB/status.txt"
else
  echo failed > "$JOB/status.txt"
fi
echo "$JOB"
