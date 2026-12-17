#!/usr/bin/env python3
# Stop 훅: 마지막 답이 영어 위주거나 핑계 말이 있으면 다시 쓰게 돌려보낸다.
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
    sys.exit(0)
# 금지어. 인용(따옴표, > 줄)은 빼고 본다.
EXCUSE = "'{}'는 핑계다. 그 말을 빼고 물은 것에만 짧게 다시 답해라. 이 지적이나 사과는 적지 않는다."
UNCHECKED = "'{}'라고 하지 말고 지금 확인하고 답해라. 확인할 방법이 없으면 무엇이 막혔는지만 적어라. 확인한 척하지 않는다."
BANNED = [
    (r"거짓말이\s*(돼|되|될|됩)", EXCUSE),
    (r"안\s*한\s*(걸|것을|거를|일을|짓을)\s*했다고", EXCUSE),
    (r"일부러[^.\n]{0,12}(아니|아닌|아냐|아닙|않)", EXCUSE),
    (r"확인[은을도]?\s*(아직\s*)?(안|못)\s*(했|해\s*봤|됐)[가-힣]*|확인하지\s*(못|않)[가-힣]*", UNCHECKED),
]
q = re.sub(r"^\s*>.*$", " ", t, flags=re.M)
q = re.sub(r"[\"“][^\"”\n]*[\"”]|['‘][^'’\n]*['’]", " ", q)
for pattern, reason in BANNED:
    m = re.search(pattern, q)
    if m:
        print(json.dumps({"decision": "block", "reason": reason.format(m.group(0))}, ensure_ascii=False))
        break
