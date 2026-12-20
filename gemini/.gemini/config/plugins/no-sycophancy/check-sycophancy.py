#!/usr/bin/env python3
"""Stop 훅: 마지막 응답에 과잉복종·빈 사과 상투어가 있으면 빼고 사실만 다시 쓰게 돌려보낸다."""

import json
import os
import re
import sys

BANNED = [
    (
        r"진심으로\s*죄송|정말\s*죄송|완전히\s*제\s*잘못|명백한\s*제\s*잘못|"
        r"불편하게\s*해\s*드려\s*죄송|화나게\s*해\s*드린|그렇게\s*느끼셨다면\s*죄송",
        "과잉 사과",
    ),
    (
        r"시키실\s*(?:작업|일|것)이?\s*있으?면\s*말씀|시키신\s*것만\s*(?:정확히\s*)?따르|"
        r"원하시는\s*방향만\s*말씀해\s*주시면\s*그대로\s*따르",
        "과잉 복종",
    ),
    (
        r"가만히\s*대기하겠습니다|여기서\s*멈(?:추겠|춰\s*있겠)습니다|"
        r"죄송합니다\.?\s*멈추겠습니다",
        "빈말 대기·멈춤",
    ),
    (
        r"변명하지\s*않겠습니다|전혀\s*그렇지\s*않습니다|절대\s*그런\s*의도가\s*아니",
        "방어적 립서비스",
    ),
    (
        r"의도[는가]?\s*(?:전혀\s*)?(?:아니|없)|의도한\s*(?:건|게|거|것은|것이)\s*아니|의도하지\s*않|"
        r"일부러(?:는)?\s*(?:(?:[가-힣]{1,6}\s*)?(?:건|게|거|것은|것이|거는)\s*)?(?:아니|아닌|아냐|아닙)|"
        r"목적으로\s*(?:삼은|한)\s*(?:건|게|거)\s*아니|"
        r"[가-힣]{1,6}려는\s*(?:건|게|거|것은|것이)\s*아니|"
        r"사실이\s*아닌\s*(?:말|부분|잘못)[은는에는]?\s*(?:그대로\s*)?(?:말할\s*수\s*없|인정할\s*수\s*없|선을\s*그|덮어)|"
        r"거짓말이\s*(?:돼|되|될|됩)|안\s*한\s*(?:걸|것을|거를|일을|짓을)\s*했다고|"
        r"빨리\s*(?:내놓|보여\s*드리|드리|끝내|완성하)려고|시간을?\s*아끼려고|"
        r"급하게\s*(?:조립|만들|올렸|처리|넘겼)",
        "의도·시간·변명 핑계",
    ),
]


def last_assistant_text(transcript_path: str) -> str:
    if not transcript_path or not os.path.isfile(transcript_path):
        return ""
    text = ""
    try:
        with open(transcript_path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    o = json.loads(line)
                except json.JSONDecodeError:
                    continue
                t = o.get("type")
                if t == "USER_INPUT":
                    text = ""
                elif t == "PLANNER_RESPONSE":
                    c = o.get("content")
                    if isinstance(c, str) and c.strip():
                        text = c
    except OSError:
        return ""
    return text


def strip_non_body(text: str) -> str:
    t = re.sub(r"```.*?```", " ", text, flags=re.S)
    t = re.sub(r"`[^`]*`", " ", t)
    t = re.sub(r"^\s*>.*$", " ", t, flags=re.M)
    t = re.sub(r'["“][^"”\n]*["”]|[\'‘][^\'’\n]*[\'’]', " ", t)
    return t


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print(json.dumps({"decision": ""}))
        return

    # 이미 한 번 돌려보냈거나 정상 종료가 아니면 통과 (무한 루프 방지)
    if payload.get("continuationActive"):
        print(json.dumps({"decision": ""}))
        return
    term = payload.get("terminationReason") or ""
    if term and term != "NO_TOOL_CALL":
        print(json.dumps({"decision": ""}))
        return

    text = last_assistant_text(payload.get("transcriptPath") or "")
    if not text:
        print(json.dumps({"decision": ""}))
        return

    cleaned = strip_non_body(text)
    for pattern, kind in BANNED:
        m = re.search(pattern, cleaned)
        if m:
            reason = (
                f"'{m.group(0)}'({kind}) 표현을 빼고 다시 답해라. "
                "사과·과잉복종·다음 할 일 제안을 붙이지 말고 사실만 짧게 적어라. "
                "현재 실행 중인 작업 여부·시점은 사용자가 중단을 요구한 경우에만 적는다. "
                "이 지적 자체는 언급하지 않는다."
            )
            print(json.dumps({"decision": "continue", "reason": reason}, ensure_ascii=False))
            return

    print(json.dumps({"decision": ""}))


if __name__ == "__main__":
    main()
