# ============================
# 🐧 Linux 전용
# ============================

# ============================
# 📂 파일 관리자
# ============================
# macOS의 open 명령과 같은 사용법 제공
# alias 대신 함수: 실행 시점에 찾으므로 먼저 로드된 파일의 함수(debate-ui 등)에서도 동작
if   (( $+commands[xdg-open] ));     then _open_cmd=(xdg-open)
elif (( $+commands[explorer.exe] )); then _open_cmd=(explorer.exe)
elif (( $+commands[gio] ));          then _open_cmd=(gio open)
fi

# 예전 설정의 open alias가 남은 셸에서 reload해도 함수 정의가 깨지지 않게
unalias open 2>/dev/null

if (( $#_open_cmd )); then
    # 하드웨어(손가락) 결함으로 발생하는 Human Error 방지용 Error Boundary (`open ,` → `open .`)
    open() {
        [[ "$1" == "," ]] && set -- . "${@:2}"
        "${_open_cmd[@]}" "$@"
    }
fi

alias o="open ."

# ============================
# 🔄 업데이트
# ============================
# @desc: apt + brew + mise 일괄 업데이트 후 정리
# 끝나면 바뀐 버전 목록 출력 + ~/update-log/에 저장 (update.zsh)
update() {
    local before=$(_update_snapshot)
    sudo apt update && sudo apt upgrade -y && sudo apt autoremove -y
    brew update && brew upgrade
    mise upgrade
    # 정리: brew 옛 버전·다운로드 캐시 삭제
    brew cleanup
    _update_report "$before"
}

# ============================
# 💻 시스템 제어 (WSL -> Windows)
# ============================
# @desc: Windows 화면 끄기
screenoff() {
    powershell.exe -NoProfile -Command "(Add-Type '[DllImport(\"user32.dll\")] public static extern int SendMessage(int h,int m,int w,int l);' -Name a -Pas)::SendMessage(-1,0x0112,0xF170,2)"
}

# ============================
# 📦 pnpm 전역 패키지
# ============================
# pnpm add -g로 설치한 명령(omniroute 등)을 찾도록 PATH 뒤에 추가 (mise의 pnpm이 우선)
export PNPM_HOME="$HOME/.local/share/pnpm"
path+=("$PNPM_HOME/bin")
