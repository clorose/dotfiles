#!/usr/bin/env python3
# UserPromptSubmit 훅: AI가 답을 쓰기 전에 핑계를 대지 말라고 알려 준다. 사용자 화면에는 나오지 않는다.
# 답이 나온 뒤에 막으면 쓸모없는 답이 하나 더 생기므로 쓰기 전에 알린다. 바로 앞 답에 핑계가 있었으면 그 말도 짚는다.
import json, re, sys
RULE = ("사용자가 따지거나 욕하면 물은 것에만 답한다. 잘못을 인정했으면 거기서 끝낸다. "
        "인정한 뒤에 '다만', '거짓말이 됩니다', '일부러 한 건 아닙니다', '시비 걸려고 한 건 아닙니다'처럼 의도를 해명하거나 책임을 줄이는 말을 붙이지 않는다. "
        "일부러 그랬냐고 물으면 '아니요'로 시작하지 않고 의도도 말하지 않는다. 잘못한 일만 한두 문장으로 말한다. "
        "훅이나 자동 검사 탓을 하지 않는다.")
EXCUSES = [
    r"[가-힣]+려고\s*(한|그런)\s*(건|게|거|것은|것이|일은|일이)\s*(아니|아닌|아냐|아닙)",
    r"거짓말이\s*(돼|되|될|됩)",
    r"안\s*한\s*(걸|것을|거를|일을|짓을)\s*했다고",
    r"일부러(는)?\s*(((?![가-힣]*는\s)[가-힣]{1,6}\s*)?(건|게|거|것은|것이|거는)\s*)?(아니|아닌|아냐|아닙)",
    r"(시비\s*걸|시비를\s*걸|화나게\s*하|화내게\s*하|괴롭히|놀리|약\s*올리|속이|무시하)(려고|려던|려는|자고)\s*([가-힣]+\s+){0,3}?([가-힣]*\s*)?(건|게|거|것은|것이|것도|거는|의도는|뜻은)\s*(절대\s*|전혀\s*)?(아니|아닌|아냐|아닙)",
]

def last_answer(path):
    text = ""
    for line in open(path, encoding="utf-8"):
        o = json.loads(line)
        if o.get("type") != "assistant" or o.get("isSidechain"):
            continue
        said = "\n".join(b.get("text", "") for b in o.get("message", {}).get("content", []) if isinstance(b, dict) and b.get("type") == "text")
        text = said or text
    return text

out = RULE
try:
    t = last_answer(json.load(sys.stdin)["transcript_path"])
    # 코드와 인용(> 줄, 따옴표)은 빼고 본다
    t = re.sub(r"```.*?```|`[^`\n]*`", " ", t, flags=re.S)
    t = re.sub(r"^\s*>.*$", " ", t, flags=re.M)
    t = re.sub(r"[\"“][^\"”\n]*[\"”]|['‘][^'’\n]*['’]", " ", t)
    found = next((m for m in (re.search(p, t) for p in EXCUSES) if m), None)
    if found:
        out += f" 바로 앞 답에서 '{found[0]}'라고 핑계를 댔다. 되풀이하지 않는다."
except Exception:
    pass
print(out)
