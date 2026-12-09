#!/usr/bin/env python3
# Stop 훅: 마지막 답이 영어 위주면 한국어로 다시 쓰게 돌려보낸다.
# 코드 블록·인라인 코드·URL·경로는 빼고 센다. 생각(thinking)은 보지 않는다.
import json, re, sys
inp = json.load(sys.stdin)
if inp.get("stop_hook_active"):
    sys.exit(0)  # 이미 한 번 돌려보냈으면 그냥 끝낸다 (무한 반복 방지)
text = inp.get("last_assistant_message")
if not isinstance(text, str):
    text = ""
    try:
        for line in open(inp["transcript_path"], encoding="utf-8"):
            o = json.loads(line)
            if o.get("type") == "user" and isinstance(o.get("message", {}).get("content"), str):
                text = ""  # 사용자가 새로 말하면 그 뒤 답만 본다
            if o.get("type") == "assistant":
                for b in o.get("message", {}).get("content", []):
                    if isinstance(b, dict) and b.get("type") == "text":
                        text += b.get("text", "") + "\n"
    except Exception:
        sys.exit(0)
t = re.sub(r"```.*?```", " ", text, flags=re.S)
t = re.sub(r"`[^`]*`", " ", t)
t = re.sub(r"\S*[/\\]\S*|https?://\S+", " ", t)
ko = len(re.findall(r"[가-힣]", t))
en = len(re.findall(r"[A-Za-z]", t))
if en >= 40 and ko < en * 0.3:
    print(json.dumps({"decision": "block", "reason": "답을 한국어로 다시 써. 코드·명령·파일 이름만 원문 그대로 둔다."}, ensure_ascii=False))
