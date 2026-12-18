#!/usr/bin/env python3
"""PreToolUse 훅: run_command의 WaitMsBeforeAsync 상한을 5000ms로 제한한다."""

import json
import sys

MAX_WAIT_MS = 5000


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print("{}")
        return

    tool_call = payload.get("toolCall") or {}
    if (tool_call.get("name") or "").lower() != "run_command":
        print("{}")
        return

    args = tool_call.get("args") or {}
    wait_ms = args.get("WaitMsBeforeAsync")
    if isinstance(wait_ms, (int, float)) and wait_ms > MAX_WAIT_MS:
        print(json.dumps({"decision": "allow", "overwrite": {"WaitMsBeforeAsync": MAX_WAIT_MS}}))
        return

    print("{}")


if __name__ == "__main__":
    main()
