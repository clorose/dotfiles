# ============================================
# 🚀 Node.js / PNPM 전용 Alias & Functions
# ============================================

# --------------------------------------------
# 📦 PNPM 기본 명령어
# --------------------------------------------
alias pn="pnpm"                       # pnpm 단축
alias pni="pnpm install"              # 의존성 설치
alias pna="pnpm add"                  # 패키지 추가
alias pnad="pnpm add -D"              # 개발 의존성 추가
alias pnr="pnpm remove"               # 패키지 제거

# --------------------------------------------
# 🏃 PNPM 스크립트 실행
# --------------------------------------------
alias pndev="pnpm dev"                # 개발 서버 실행
alias pnb="pnpm build"                # 프로덕션 빌드
alias pnpr="pnpm preview"             # Vite/SvelteKit 미리보기

# --------------------------------------------
# 🔍 포트 점유 프로세스 확인 (Safety)
# --------------------------------------------
# @desc: 특정 포트를 점유한 프로세스 정보 표시
# @usage: portinfo <port>
# @example: portinfo 5173
portinfo() {
    local port="$1"
    if [ -z "$port" ]; then
        echo "❗ Usage: portinfo <port>"
        return 1
    fi

    # -sTCP:LISTEN: 포트를 연 서버만 (접속 중인 브라우저 등 제외)
    local -a pids=(${(f)"$(lsof -ti tcp:"$port" -sTCP:LISTEN)"})

    if (( ! $#pids )); then
        echo "⚪ Port $port is free."
        return 0
    fi

    echo "🔍 Port $port is used by PID: ${pids[*]}"
    ps -o pid,ppid,command -p "${(j:,:)pids}"
}

# --------------------------------------------
# 🔪 포트 강제 종료
# --------------------------------------------
# @desc: 포트 번호를 받아서 해당 포트 사용 프로세스 종료
# @usage: killport <port>
# @example: killport 3000
killport() {
    local port="$1"
    if [ -z "$port" ]; then
        echo "❗ Usage: killport <port>"
        return 1
    fi

    # -sTCP:LISTEN: 포트를 연 서버만 (접속 중인 브라우저 등은 죽이지 않음)
    local -a pids=(${(f)"$(lsof -ti tcp:"$port" -sTCP:LISTEN)"})

    if (( ! $#pids )); then
        echo "✨ Port $port is already free."
        return 0
    fi

    kill -9 "${pids[@]}" && echo "🔪 Port $port (PID: ${pids[*]}) cleared."
}

# @desc: 자주 쓰는 개발 포트 일괄 종료 (사용 중인 것만 처리)
# @usage: killports
killports() {
    # 5173(Vite), 4173(Preview) 포함
    # 5000은 macOS AirPlay 수신(ControlCenter)이 쓰므로 제외 → 필요하면 killport 5000
    local p
    local -a pids
    for p in 3000 8000 5173 4173; do
        pids=(${(f)"$(lsof -ti tcp:"$p" -sTCP:LISTEN)"})
        # if로 감싸야 마지막 포트가 비어 있어도 종료 코드가 1이 되지 않음
        if (( $#pids )); then
            kill -9 "${pids[@]}" && echo "🔪 Port $p (PID: ${pids[*]}) killed."
        fi
    done
}