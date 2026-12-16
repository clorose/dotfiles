#!/bin/sh
# Block long-running commands unless run_in_background is true.
input=$(cat)
bg=$(printf '%s' "$input" | jq -r '.tool_input.run_in_background // false')
[ "$bg" = "true" ] && exit 0
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')
# Check only what runs: drop heredoc bodies, then quoted strings
cmd=$(printf '%s\n' "$cmd" | perl -0pe 's/(<<-?\s*([\x27"]?)(\w+)\2[^\n]*\n).*?^\s*\3\s*$/$1/gms; s/\x27[^\x27]*\x27//g; s/"[^"]*"//g')
# Quick lookups that only print a list
cmd=$(printf '%s\n' "$cmd" | sed -E 's/(^|[;&|(` ])(agy|codex)( +[a-z][a-z-]*)? +--help/\1/g; s/(^|[;&|(` ])agy +conversations list/\1/g; s/playwright test +--help//g')
if printf '%s' "$cmd" | grep -Eq '(^|[;&|(` ])(agy|codex)( |$)|pnpm (run )?(test:e2e|build)|playwright test'; then
  jq -n '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"오래 걸리는 명령이야. run_in_background: true로 다시 실행해."}}'
fi
exit 0
