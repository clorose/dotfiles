# ============================
# 🍎 macOS 전용 (darwin에서만 로드됨 - .zshrc의 OS 분기 참고)
# ============================

# ============================
# 🔍 Finder
# ============================
alias o="open ."               # Finder로 열기
# @desc: Finder에서 숨김 파일 표시/숨김
# @usage: show / hide
alias show="defaults write com.apple.finder AppleShowAllFiles YES && killall Finder"
alias hide="defaults write com.apple.finder AppleShowAllFiles NO && killall Finder"

# ============================
# 🌐 네트워크 (macOS 전용 명령)
# ============================
alias localip="ipconfig getifaddr en0 || ipconfig getifaddr en1" # 로컬 IP
alias flush="sudo dscacheutil -flushcache && sudo killall -HUP mDNSResponder" # DNS 캐시 비우기

# ============================
# 💽 Volumes / DMG (Eject)
# ============================
# @desc: Finder의 "추출"(Eject)과 동일 - 마운트된 볼륨(/Volumes/...)을 안전하게 꺼냄
# @usage: ejectvol <VolumeName>
# @example: ejectvol "Cursor Installer"
ejectvol() {
    local name="$1"
    [[ -z "$name" ]] && { echo "usage: ejectvol <VolumeName>"; return 1; }

    local vol="/Volumes/$name"
    if [[ ! -d "$vol" ]]; then
        echo "not mounted: $vol"
        echo "mounted volumes:"
        ls /Volumes
        return 1
    fi

    diskutil eject "$vol"
}

# @desc: ejectvol 인자(볼륨명) 탭 자동완성
# @usage: ejectvol <TAB>
_ejectvol() {
    local -a vols
    vols=(${(f)"$(ls -1 /Volumes 2>/dev/null)"})
    _describe 'volumes' vols
}
compdef _ejectvol ejectvol

# ============================
# 🔄 업데이트
# ============================
# @desc: brew(cask 포함) + App Store + mise 일괄 업데이트 후 brew 정리
# 끝나면 바뀐 버전 목록 출력 + ~/update-log/에 저장 (update.zsh)
update() {
    local before=$(_update_snapshot)
    brew update && brew upgrade
    mas upgrade
    mise upgrade
    # 정리: brew 옛 버전·다운로드 캐시 삭제
    brew cleanup
    _update_report "$before"
}

# ============================
# 🎸 Guitar (기타)
# ============================
# 하드웨어(손가락) 결함으로 발생하는 Human Error 방지용 Error Boundary
# alias는 첫 단어만 보므로 함수로 감싸서 `open ,` → `open .`
open() {
    [[ "$1" == "," ]] && set -- . "${@:2}"
    command open "$@"
}

# ============================
# 🧹 대용량 폴더 확인
# ============================
# @desc: Library에서 대용량 폴더 확인
# @usage: findbig
findbig() {
    du -ah ~/Library/Application\ Support ~/Library/Caches 2>/dev/null \
        | sort -hr \
        | head -n 20
}

# ============================
# 🗑️ 앱 잔여 파일 검색 (Library 전용)
# ============================
# @desc: 앱 이름으로 잔여 파일 검색 (~/Library)
# @usage: findapp <app-name>
# @example: findapp Chrome
findapp() {
    [[ -z "$1" ]] && echo "❗ Usage: findapp <app-name>" && return 1
    local keyword="$1"

    echo "📁 Application Support:"
    fd -i "$keyword" ~/Library/Application\ Support 2>/dev/null || echo "  (없음)"

    echo "\n📁 Caches:"
    fd -i "$keyword" ~/Library/Caches 2>/dev/null || echo "  (없음)"

    echo "\n📁 Preferences:"
    fd -i "$keyword" ~/Library/Preferences 2>/dev/null || echo "  (없음)"

    echo "\n📁 Containers:"
    fd -i "$keyword" ~/Library/Containers 2>/dev/null || echo "  (없음)"

    echo "\n📁 Saved Application State:"
    fd -i "$keyword" ~/Library/Saved\ Application\ State 2>/dev/null || echo "  (없음)"
}
