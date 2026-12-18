#!/usr/bin/env python3
"""PreInvocation 훅: transcript.jsonl에서 인지 저하(Cognitive Rot) 신호를 계산해 사용자에게 인라인 경고를 띄운다.

4가지 신호 합산 (0~100점, claudectl health.rs 기반):
- 컨텍스트 사용률 (0~40점): 기준 상한(기본 250K 토큰)의 40%→100% 구간 선형 증가
- 에러 가속 (0~25점): 초반 평균 대비 최근 도구 실패 빈도 증가
- 토큰 효율 저하 (0~20점): 파일 수정 1회당 소모 토큰 증가
- 같은 파일 반복 읽기 (0~15점): 수정 없이 같은 파일을 2회 이상 재읽기
"""

import json
import os
import sys
from collections import defaultdict

READ_TOOLS = {"read_file", "view_file"}
EDIT_TOOLS = {
    "write_file",
    "edit_file",
    "write_to_file",
    "replace_file_content",
    "multi_replace_file_content",
}

DEFAULT_CONTEXT_LIMIT = int(os.environ.get("COGNITIVE_ROT_CONTEXT_LIMIT", "250000"))
WINDOW_SIZE = 10  # 에러 가속 계산용 도구 실행 윈도우 크기


def extract_path(args: dict) -> str:
    if not isinstance(args, dict):
        return ""
    for key in ("Path", "TargetFile", "AbsolutePath", "path", "file_path"):
        val = args.get(key)
        if isinstance(val, str) and val.strip():
            # JSON 문자열로 이중 인코딩된 경우 정리
            return val.strip().strip('"')
    return ""


def analyze_transcript(transcript_path: str, context_limit: int = DEFAULT_CONTEXT_LIMIT) -> dict:
    last_context_tokens = 0
    prev_context_tokens = 0
    compactions = 0
    cumulative_tokens = 0

    edit_count = 0
    baseline_tokens_per_edit = None
    tokens_at_last_edit = 0

    file_reads_since_edit: dict[str, int] = defaultdict(int)
    max_rereads = 0
    most_reread_file = ""

    tool_outcomes: list[bool] = []  # True = error, False = ok
    consecutive_errors = 0
    max_consecutive_errors = 0

    with open(transcript_path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                step = json.loads(line)
            except json.JSONDecodeError:
                continue

            step_type = step.get("type")

            if step_type == "PLANNER_RESPONSE":
                inp = int(step.get("input_tokens") or 0)
                cache = int(step.get("cache_read_tokens") or 0)
                out = int(step.get("output_tokens") or 0)
                ctx = inp + cache
                if ctx > 0:
                    if prev_context_tokens > 80_000 and ctx < prev_context_tokens * 0.6:
                        compactions += 1
                    prev_context_tokens = ctx
                    last_context_tokens = ctx
                cumulative_tokens += inp + out

                for tc in step.get("tool_calls") or []:
                    if not isinstance(tc, dict):
                        continue
                    name = (tc.get("name") or "").lower()
                    args = tc.get("args") or {}
                    path = extract_path(args)

                    if name in READ_TOOLS and path:
                        file_reads_since_edit[path] += 1
                        cnt = file_reads_since_edit[path]
                        if cnt > max_rereads:
                            max_rereads = cnt
                            most_reread_file = os.path.basename(path)
                    elif name in EDIT_TOOLS:
                        edit_count += 1
                        tokens_at_last_edit = cumulative_tokens
                        if edit_count == 3 and cumulative_tokens > 0:
                            baseline_tokens_per_edit = cumulative_tokens / 3.0
                        if path and path in file_reads_since_edit:
                            file_reads_since_edit[path] = 0

            elif step_type == "GENERIC":
                exit_code = step.get("exit_code")
                status = (step.get("status") or "").upper()
                is_err = (exit_code is not None and exit_code != 0) or status in ("ERROR", "FAILED")
                tool_outcomes.append(is_err)
                if is_err:
                    consecutive_errors += 1
                    if consecutive_errors > max_consecutive_errors:
                        max_consecutive_errors = consecutive_errors
                else:
                    consecutive_errors = 0

    # 1) 컨텍스트 사용률 (0~40점) + 압축 누적 (1회 +7점, 최대 35점, 둘 합쳐 최대 55점)
    ctx_pct = (last_context_tokens / context_limit) * 100.0 if context_limit > 0 else 0.0
    ctx_score = 0.0
    if ctx_pct > 40.0:
        ctx_score = min((ctx_pct - 40.0) / 60.0, 1.0) * 40.0
    compact_score = min(compactions * 7.0, 35.0)
    combined_ctx = min(ctx_score + compact_score, 55.0)

    # 2) 에러 가속 + 최근 30회 절대 에러율 (0~25점)
    err_score = 0.0
    recent_err_count = 0
    if len(tool_outcomes) >= WINDOW_SIZE:
        windows = [
            sum(tool_outcomes[i : i + WINDOW_SIZE])
            for i in range(0, len(tool_outcomes), WINDOW_SIZE)
        ]
        if len(windows) >= 2:
            baseline_windows = windows[: min(2, len(windows) - 1)]
            baseline_err = sum(baseline_windows) / len(baseline_windows)
            recent_windows = windows[-min(3, len(windows)) :]
            recent_err = sum(recent_windows) / len(recent_windows)
            recent_err_count = sum(recent_windows)
            if baseline_err > 0:
                ratio = recent_err / baseline_err
                err_score = max(0.0, min(ratio - 1.0, 1.0)) * 25.0
            elif recent_err_count >= 3:
                err_score = min(recent_err_count / 6.0, 1.0) * 25.0
    recent_outcomes = tool_outcomes[-30:]
    if len(recent_outcomes) >= 5:
        rate = sum(recent_outcomes) / len(recent_outcomes)
        if rate > 0.15:
            err_score = max(err_score, min((rate - 0.15) / 0.25, 1.0) * 25.0)
    if consecutive_errors >= 3:
        err_score = max(err_score, min(consecutive_errors / 5.0, 1.0) * 25.0)

    # 3) 토큰 효율 저하 (0~20점)
    eff_score = 0.0
    if baseline_tokens_per_edit and baseline_tokens_per_edit > 0 and edit_count > 5:
        current_tpe = tokens_at_last_edit / edit_count
        ratio = current_tpe / baseline_tokens_per_edit
        eff_score = max(0.0, min(ratio - 1.0, 1.0)) * 20.0

    # 4) 같은 파일 반복 읽기 (0~15점)
    reread_score = 0.0
    if max_rereads >= 2:
        reread_score = min((max_rereads - 1.0) / 4.0, 1.0) * 15.0

    total = min(100, round(combined_ctx + err_score + eff_score + reread_score))

    return {
        "score": total,
        "ctx_score": round(ctx_score, 1),
        "compact_score": round(compact_score, 1),
        "compactions": compactions,
        "err_score": round(err_score, 1),
        "eff_score": round(eff_score, 1),
        "reread_score": round(reread_score, 1),
        "context_tokens": last_context_tokens,
        "context_limit": context_limit,
        "context_pct": round(ctx_pct, 1),
        "max_rereads": max_rereads,
        "most_reread_file": most_reread_file,
        "consecutive_errors": consecutive_errors,
        "recent_err_count": recent_err_count,
    }


def score_to_level(score: int) -> int:
    if score >= 80:
        return 80
    if score >= 60:
        return 60
    if score >= 30:
        return 30
    return 0


def load_state(state_path: str) -> dict:
    try:
        with open(state_path, encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_state(state_path: str, state: dict) -> None:
    try:
        os.makedirs(os.path.dirname(state_path), exist_ok=True)
        with open(state_path, "w", encoding="utf-8") as f:
            json.dump(state, f)
    except Exception:
        pass


def format_banner(level: int, metrics: dict) -> str:
    score = metrics["score"]
    ctx_k = round(metrics["context_tokens"] / 1000)
    lim_k = round(metrics["context_limit"] / 1000)

    details = [f"컨텍스트 {ctx_k}K/{lim_k}K ({metrics['context_pct']}%)"]
    if metrics.get("compactions", 0) > 0:
        details.append(f"압축 {metrics['compactions']}회")
    if metrics["max_rereads"] >= 2:
        details.append(f"반복 읽기 {metrics['max_rereads']}회({metrics['most_reread_file']})")
    if metrics["consecutive_errors"] >= 3:
        details.append(f"연속 에러 {metrics['consecutive_errors']}회")
    elif metrics["err_score"] > 0:
        details.append(f"에러 가속 +{metrics['err_score']}점")
    if metrics["eff_score"] > 0:
        details.append(f"토큰 효율 저하 +{metrics['eff_score']}점")

    detail_str = " · ".join(details)

    if level >= 80:
        return (
            f"> 🔴 **Cognitive Rot 심각 ({score}/100)** — {detail_str}\n"
            f"> 현재 작업 상태를 짧게 정리한 뒤 **새 세션으로 전환**하는 것을 권장합니다."
        )
    if level >= 60:
        return (
            f"> 🟠 **Cognitive Rot 주의 ({score}/100)** — {detail_str}\n"
            f"> `/compact`를 실행하거나 핵심 상태만 넘기고 새 세션을 여는 편이 좋습니다."
        )
    return (
        f"> 🟡 **Cognitive Rot 초기 ({score}/100)** — {detail_str}\n"
        f"> 작업이 더 길어질 예정이면 `/compact`를 고려하세요."
    )


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print("{}")
        return

    invocation_num = int(payload.get("invocationNum") or 0)
    # 턴 시작(0) 또는 긴 루프 중 5회마다만 검사해 critical path 부담 최소화
    if invocation_num != 0 and invocation_num % 5 != 0:
        print("{}")
        return

    transcript_path = payload.get("transcriptPath") or ""
    if not transcript_path or not os.path.isfile(transcript_path):
        print("{}")
        return

    try:
        metrics = analyze_transcript(transcript_path)
    except Exception:
        print("{}")
        return

    level = score_to_level(metrics["score"])
    conv_id = payload.get("conversationId") or "default"
    artifact_dir = payload.get("artifactDirectoryPath") or ""
    state_path = os.path.join(artifact_dir, "scratch", ".cognitive_rot_state.json") if artifact_dir else ""

    state = load_state(state_path) if state_path else {}
    prev_level = int(state.get(conv_id, 0))

    # /compact 등으로 점수가 정상 구간으로 내려왔으면 알림 상태 초기화
    if level == 0:
        if prev_level != 0 and state_path:
            state[conv_id] = 0
            save_state(state_path, state)
        print("{}")
        return

    # 이미 같은 등급 이상을 알렸으면 중복 알림 생략
    if level <= prev_level:
        print("{}")
        return

    if state_path:
        state[conv_id] = level
        save_state(state_path, state)

    banner = format_banner(level, metrics)
    result = {
        "injectSteps": [
            {
                "systemMessage": {
                    "systemMessage": "",
                    "metadata": {
                        "user_markdown": banner,
                    },
                }
            }
        ]
    }
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
