#!/usr/bin/env python3
"""PreToolUse 훅: git worktree 안의 /local/ 경로 쓰기를 차단하고 원래 저장소의 /local/ 경로를 안내한다."""

import json
import os
import re
import shlex
import sys

FILE_WRITE_TOOLS = {
    "write_file",
    "edit_file",
    "write_to_file",
    "replace_file_content",
    "multi_replace_file_content",
}

REDIRECT_RE = re.compile(r"(?:^|[\s;|&])(?:\d*&)?>>?\s*(?:\"([^\"]+)\"|'([^']+)'|([^\s;|&]+))")
SHELL_SPLIT_RE = re.compile(r"\s*(?:&&|\|\||;|\|)\s*")
WRITE_COMMANDS = {"mkdir", "touch", "tee"}
COPY_MOVE_COMMANDS = {"cp", "mv"}


def resolve_path(raw_path: str, cwd: str) -> str:
    expanded = os.path.expanduser(raw_path)
    if os.path.isabs(expanded):
        return os.path.normpath(expanded)
    base = cwd or os.getcwd()
    return os.path.normpath(os.path.join(base, expanded))


def find_worktree_info(target_path: str):
    """target_path의 상위에서 git worktree 루트와 원래 저장소 루트를 찾는다."""
    cur = target_path
    while True:
        git_entry = os.path.join(cur, ".git")
        if os.path.isdir(git_entry):
            return None  # 일반 메인 저장소
        if os.path.isfile(git_entry):
            try:
                with open(git_entry, encoding="utf-8") as f:
                    first_line = f.readline().strip()
            except OSError:
                return None
            if not first_line.startswith("gitdir:"):
                return None
            gitdir_raw = first_line[len("gitdir:") :].strip()
            gitdir = os.path.normpath(os.path.join(cur, gitdir_raw))
            marker = f"{os.sep}.git{os.sep}worktrees{os.sep}"
            if marker not in gitdir:
                return None  # 서브모듈 등 worktree가 아님
            main_repo = gitdir.split(marker, 1)[0]
            return cur, main_repo
        parent = os.path.dirname(cur)
        if parent == cur:
            return None
        cur = parent


def check_worktree_local(target_path: str):
    """워크트리 안의 /local/ 쓰기이면 안내 메시지를 반환, 허용이면 None."""
    info = find_worktree_info(target_path)
    if not info:
        return None
    wt_root, main_repo = info
    # Lycao 워크트리는 원래 저장소 접근이 금지되어 있으므로 예외로 허용
    if f"{os.sep}.lycao{os.sep}worktrees{os.sep}" in wt_root:
        return None
    wt_local = os.path.join(wt_root, "local")
    if target_path != wt_local and not target_path.startswith(wt_local + os.sep):
        return None

    # 워크트리의 /local 이 이미 원래 저장소의 /local 을 가리키는 심링크라면 허용
    main_local = os.path.join(main_repo, "local")
    if os.path.islink(wt_local) and os.path.realpath(wt_local) == os.path.realpath(main_local):
        return None

    rel = os.path.relpath(target_path, wt_root)
    suggested = os.path.join(main_repo, rel)
    return (
        "워크트리 안의 /local/에는 쓸 수 없습니다 (워크트리 삭제 시 함께 사라집니다). "
        f"대신 원래 저장소 경로를 사용하세요: {suggested}"
    )


def extract_command_write_targets(command: str, cwd: str) -> list[str]:
    """셸 명령에서 명백히 쓰기 대상이 되는 경로 후보들을 추출한다."""
    targets: list[str] = []
    current_cwd = cwd

    for segment in SHELL_SPLIT_RE.split(command):
        segment = segment.strip()
        if not segment:
            continue

        # 1) 리다이렉션 (>, >>, 1>, 2>, &>) 대상
        for m in REDIRECT_RE.finditer(segment):
            path_token = m.group(1) or m.group(2) or m.group(3)
            if path_token and not path_token.startswith("&"):
                targets.append(resolve_path(path_token, current_cwd))

        # 2) 간단한 쓰기 명령 (mkdir, touch, tee, cp, mv)
        try:
            tokens = shlex.split(segment)
        except ValueError:
            tokens = segment.split()
        if not tokens:
            continue

        # 환경변수 대입(FOO=bar) 건너뛰기
        idx = 0
        while idx < len(tokens) and "=" in tokens[idx] and not tokens[idx].startswith("-"):
            idx += 1
        if idx >= len(tokens):
            continue

        cmd = os.path.basename(tokens[idx])
        rest = [t for t in tokens[idx + 1 :] if not t.startswith("-")]

        if cmd == "cd" and rest:
            current_cwd = resolve_path(rest[0], current_cwd)
        elif cmd in WRITE_COMMANDS:
            for arg in rest:
                targets.append(resolve_path(arg, current_cwd))
        elif cmd in COPY_MOVE_COMMANDS and len(rest) >= 2:
            targets.append(resolve_path(rest[-1], current_cwd))

    return targets


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print("{}")
        return

    tool_call = payload.get("toolCall") or {}
    tool_name = (tool_call.get("name") or "").lower()
    args = tool_call.get("args") or {}
    cwd = payload.get("cwd") or ""

    candidates: list[str] = []
    if tool_name in FILE_WRITE_TOOLS:
        raw_path = (
            args.get("Path")
            or args.get("TargetFile")
            or args.get("path")
            or args.get("file_path")
            or ""
        )
        if isinstance(raw_path, str) and raw_path.strip():
            candidates.append(resolve_path(raw_path.strip(), cwd))
    elif tool_name == "run_command":
        cmd = args.get("CommandLine") or args.get("command") or ""
        if isinstance(cmd, str) and cmd.strip():
            candidates.extend(extract_command_write_targets(cmd, cwd))

    for path in candidates:
        reason = check_worktree_local(path)
        if reason:
            print(json.dumps({"decision": "deny", "reason": reason}, ensure_ascii=False))
            return

    print("{}")


if __name__ == "__main__":
    main()
