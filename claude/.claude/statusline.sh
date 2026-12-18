#!/usr/bin/env python3
# Claude Code 상태 표시줄: 자동 압축 창 기준 토큰 사용량 + Cognitive Rot 점수를 보여 준다.
# 예) [Opus 5.5] 301K / 400K (75%) | 🟡 rot 34
from collections import defaultdict
import json
import os
import re
import sys

data = json.load(sys.stdin)
model = data['model']['display_name']
model_id = data['model'].get('id', '')
ctx = data.get('context_window') or {}
size = ctx.get('context_window_size') or 200000  # 모델 최대 창 (Opus 5.5 = 1M)
usage = ctx.get('current_usage') or {}
transcript_path = data.get('transcript_path') or ''

# 자동 압축은 창 끝에서 버퍼(약 33K)를 남기고 일어난다
COMPACT_BUFFER = 33000
# 1M 모델의 auto 기본값 (Claude Code v2.1.334~)
AUTO_FOR_1M = 400_000
WINDOW_SIZE = 10
READ_TOOLS = {'read'}
EDIT_TOOLS = {'write', 'edit', 'multiedit', 'notebookedit'}


def parse_window(v, bare_is_thousands=True):
    """'500k' / '1M' / 200000 / 200(=200K) → 토큰 수. 'auto'·해석 불가면 None"""
    if v is None:
        return None
    s = str(v).strip().lower()
    m = re.fullmatch(r'([\d.]+)\s*([km]?)', s)
    if not m:
        return None
    n = float(m.group(1))
    if m.group(2) == 'k':
        n *= 1_000
    elif m.group(2) == 'm':
        n *= 1_000_000
    elif bare_is_thousands and 100 <= n <= 1000:
        n *= 1_000
    return int(n)


def compact_window():
    """자동 압축 창: 환경 변수 > 모델별 저장값 > 전역 설정 > auto 기본값. 모델 최대 창을 넘지 않는다"""
    w = parse_window(os.environ.get('CLAUDE_CODE_AUTO_COMPACT_WINDOW'), bare_is_thousands=False)
    if w is None:
        try:
            with open(os.path.expanduser('~/.claude/settings.json')) as f:
                st = json.load(f)
        except Exception:
            st = {}
        per_model = (st.get('modelSettings') or {}).get(model_id) or {}
        for key, val in per_model.items() if isinstance(per_model, dict) else []:
            if 'compact' in key.lower():
                w = parse_window(val)
        if w is None:
            w = parse_window(st.get('autoCompactWindow'))
    if w is None:
        w = AUTO_FOR_1M if size >= 1_000_000 else size
    return min(w, size)


def compute_transcript_rot_parts(tp: str):
    """Claude transcript jsonl에서 에러 가속(0~25), 토큰 효율 저하(0~20), 반복 읽기(0~15) 점수를 계산한다."""
    if not tp or not os.path.isfile(tp):
        return None

    try:
        st = os.stat(tp)
        sig = f"{tp}:{st.st_size}:{st.st_mtime_ns}"
    except OSError:
        return None

    cache_path = f"/tmp/claude-rot-cache-{os.getuid()}.json"
    try:
        with open(cache_path, encoding='utf-8') as f:
            cached = json.load(f)
        if cached.get('sig') == sig:
            return cached['parts']
    except Exception:
        pass

    cumulative_tokens = 0
    compactions = 0
    edit_count = 0
    baseline_tpe = None
    tokens_at_last_edit = 0
    file_reads_since_edit = defaultdict(int)
    max_rereads = 0
    tool_outcomes = []
    consecutive_errors = 0

    try:
        with open(tp, encoding='utf-8') as f:
            for line in f:
                if not line.strip():
                    continue
                try:
                    obj = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if obj.get('subtype') == 'compact_boundary':
                    compactions += 1
                msg = obj.get('message')
                if not isinstance(msg, dict):
                    continue
                u = msg.get('usage')
                if isinstance(u, dict):
                    cumulative_tokens += int(u.get('input_tokens') or 0) + int(u.get('output_tokens') or 0)

                content = msg.get('content')
                if not isinstance(content, list):
                    continue
                for b in content:
                    if not isinstance(b, dict):
                        continue
                    btype = b.get('type')
                    if btype == 'tool_use':
                        name = (b.get('name') or '').lower()
                        inp = b.get('input') or {}
                        path = inp.get('file_path') or inp.get('path') or ''
                        if name in READ_TOOLS and isinstance(path, str) and path:
                            file_reads_since_edit[path] += 1
                            if file_reads_since_edit[path] > max_rereads:
                                max_rereads = file_reads_since_edit[path]
                        elif name in EDIT_TOOLS:
                            edit_count += 1
                            tokens_at_last_edit = cumulative_tokens
                            if edit_count == 3 and cumulative_tokens > 0:
                                baseline_tpe = cumulative_tokens / 3.0
                            if isinstance(path, str) and path in file_reads_since_edit:
                                file_reads_since_edit[path] = 0
                    elif btype == 'tool_result':
                        is_err = bool(b.get('is_error'))
                        tool_outcomes.append(is_err)
                        consecutive_errors = consecutive_errors + 1 if is_err else 0
    except OSError:
        return None

    err_score = 0.0
    if len(tool_outcomes) >= WINDOW_SIZE:
        windows = [
            sum(tool_outcomes[i : i + WINDOW_SIZE])
            for i in range(0, len(tool_outcomes), WINDOW_SIZE)
        ]
        if len(windows) >= 2:
            b_win = windows[: min(2, len(windows) - 1)]
            b_err = sum(b_win) / len(b_win)
            r_win = windows[-min(3, len(windows)) :]
            r_err = sum(r_win) / len(r_win)
            r_sum = sum(r_win)
            if b_err > 0:
                err_score = max(0.0, min(r_err / b_err - 1.0, 1.0)) * 25.0
            elif r_sum >= 3:
                err_score = min(r_sum / 6.0, 1.0) * 25.0
    recent_outcomes = tool_outcomes[-30:]
    if len(recent_outcomes) >= 5:
        rate = sum(recent_outcomes) / len(recent_outcomes)
        if rate > 0.15:
            err_score = max(err_score, min((rate - 0.15) / 0.25, 1.0) * 25.0)
    if consecutive_errors >= 3:
        err_score = max(err_score, min(consecutive_errors / 5.0, 1.0) * 25.0)

    eff_score = 0.0
    if baseline_tpe and baseline_tpe > 0 and edit_count > 5:
        eff_score = max(0.0, min((tokens_at_last_edit / edit_count) / baseline_tpe - 1.0, 1.0)) * 20.0

    reread_score = 0.0
    if max_rereads >= 2:
        reread_score = min((max_rereads - 1.0) / 4.0, 1.0) * 15.0

    compact_score = min(compactions * 7.0, 35.0)
    parts = {'compact': compact_score, 'other': err_score + eff_score + reread_score}
    try:
        with open(cache_path, 'w', encoding='utf-8') as f:
            json.dump({'sig': sig, 'parts': parts}, f)
    except Exception:
        pass
    return parts


def format_rot(ctx_pct: float, tp: str) -> str:
    ctx_score = min(max(ctx_pct - 40.0, 0.0) / 60.0, 1.0) * 40.0
    extra = compute_transcript_rot_parts(tp)
    if extra is None:
        return ''
    if isinstance(extra, dict):
        combined_ctx = min(ctx_score + float(extra.get('compact', 0.0)), 55.0)
        score = min(100, round(combined_ctx + float(extra.get('other', 0.0))))
    else:
        score = min(100, round(ctx_score + float(extra)))
    if score >= 80:
        return f" | 🔴 rot {score}"
    if score >= 60:
        return f" | 🟠 rot {score}"
    if score >= 30:
        return f" | 🟡 rot {score}"
    return f" | rot {score}"


def k(n):
    return f"{n/1000:.0f}K" if n < 1_000_000 else f"{n/1_000_000:.2f}M"


window = compact_window()
tokens = sum(usage.get(f, 0) or 0 for f in (
    'input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'))

if tokens:
    pct = tokens * 100 // window
    left = window - COMPACT_BUFFER - tokens
    line = f"[{model}] {k(tokens)} / {k(window)} ({pct}%)"
    line += format_rot((tokens / window) * 100.0, transcript_path)
    if left <= 0:
        line += " | ⚠️ compact 임박"
    elif left < 30000:
        line += f" | 압축까지 {k(left)}"
    print(line)
else:
    print(f"[{model}] 0 / {k(window)}")
