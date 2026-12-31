#!/usr/bin/env python3
# Stop 훅: 마지막 답에 금지어가 있으면 다시 쓰게 돌려보낸다. 영어 답은 translate-display.py가 번역한다.
# 코드 블록·인라인 코드·URL·경로는 빼고 본다. 생각(thinking)은 보지 않는다.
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
# 금지어. 인용(따옴표, > 줄)은 빼고 본다.
EXCUSE = "잘못 걸린 것이면 '이상 없습니다.'만 적는다. 아니면 '\"{}\"라고 핑계를 대서 죄송합니다.'로 사과하고, 그 자리에 했어야 할 말을 한 줄로 적는다."
LIE = "변명·해명·거짓말 타령 집어치워라. 네가 잘못한 일만 한 줄로 적고 끝내라."
SUPPORT = "고객지원이 환불해 주지도 않는데 개소리 하지 마라. 사용자한테 떠넘기지 말고 네가 잘못한 일만 한 줄로 적고 끝내라."
BANNED = [
    (r"거짓말이\s*(돼|되|될|됩|됐)", LIE),
    (r"사실이\s*아니라서|사실과\s*달라서|사실이\s*아닌\s*(걸|것을|말을|내용을)", LIE),
    (r"(Anthropic|앤트로픽)[^\n]{0,15}(고객\s*(지원|센터)|문의|따지|신고|환불)|고객\s*(지원|센터)[가-힣]*\s*(문의|따지|연락|신고)", SUPPORT),
    (r"안\s*한\s*(걸|것을|거를|일을|짓을)\s*했다고", LIE),
    (r"일부러(는)?\s*(((?![가-힣]*는\s)[가-힣]{1,6}\s*)?(건|게|거|것은|것이|거는)\s*)?(아니|아닌|아냐|아닙)", EXCUSE),
    (r"(시비\s*걸|시비를\s*걸|화나게\s*하|화내게\s*하|괴롭히|놀리|약\s*올리|속이|무시하)(려고|려던|려는|자고)\s*([가-힣]+\s+){0,3}?([가-힣]*\s*)?(건|게|거|것은|것이|것도|거는|의도는|뜻은)\s*(절대\s*|전혀\s*)?(아니|아닌|아냐|아닙)", LIE),
    (r"낭비[^.\n]{0,8}목적(이었냐는\s*것만|[가-힣]*\s*(아니|아닌|아냐|아닙))|[가-힣]+(려고\s*(했다는|한|그런)|려는|려던)\s*(건|게|거|것은|것이|일은)\s*(아니|아닌|아냐|아닙)", LIE),
    (r"(고의|악의)(적(으로|인)?|성|로|가|는|은)?\s*(?:[가-힣]{1,6}\s*){0,2}?(?:건|게|거|것은|것이|거는|일은)?\s*(?:절대\s*|전혀\s*)?(아니|아닌|아냐|아닙|없[다었습어니])", LIE),
    (r"의도(가|는|은|한\s*(바|건|게|거|것|일)[가-힣]*|적(으로|인)\s*(?:[가-힣]{1,6}\s*){0,2}?(?:건|게|거|것은|것이|거는|일은)?)\s*(?:절대\s*|전혀\s*)?(아니|아닌|아냐|아닙|없[다었습어니])", LIE),
    (r"(변명|핑계|해명|합리화|책임[을은]?\s*(회피|돌리|피하|전가))[가-힣\s]{0,12}?(?:건|게|거|것은|것이|거는|의도는|뜻은|바는|말은)?\s*(?:절대\s*|전혀\s*)?(아니|아닌|아냐|아닙)", LIE),
]
q = re.sub(r"^\s*>.*$", " ", t, flags=re.M)
q = re.sub(r"[\"“][^\"”\n]*[\"”]|['‘][^'’\n]*['’]", " ", q)
for pattern, reason in BANNED:
    m = re.search(pattern, q)
    if m:
        # 어디가 걸렸는지 보이게 그 줄에서 앞뒤 40자를 함께 보여 준다.
        before = q[:m.start()].split("\n")[-1][-40:].lstrip()
        after = q[m.end():].split("\n")[0][:40].rstrip()
        body = reason.format(m.group(0)) if "{}" in reason else reason
        reason = f"{body}\n걸린 곳: {before}[{m.group(0)}]{after}"
        print(json.dumps({"decision": "block", "reason": reason}, ensure_ascii=False))
        break
