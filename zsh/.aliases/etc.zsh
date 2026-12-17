##############################################
# 🧩 Etc Settings (aliases / helper commands)
# - 카테고리 분류 애매한 잡다한 alias 모음
# - 규모 커지면 별도 모듈로 분리 예정
##############################################

############################################################
# 🟦 mise: version manager
############################################################
alias ml="mise ls"              # 설치된 버전 목록
alias mo="mise outdated"        # 업데이트 확인
alias mob="mise outdated --bump" # 모든 버전 고려 bump 확인

############################################################
# 🟩 Homebrew utilities
############################################################
# Brewfile 재생성
alias brewdump='brew bundle dump --describe --force --file="$HOME/dotfiles/Brewfile"'

############################################################
# 📦 고압축 7z 아카이브 생성 (folder → folder.7z)
############################################################
# @desc: 지정 폴더를 .7z 고압축 파일로 생성 (-mx=9 최고압축)
# @usage: 7zh <folder>  (7zz는 공식 7-Zip 바이너리 이름이라 피함)
7zh() {
    local name="${1%/}"
    echo "📦 Creating $name.7z ..."
    7z a -mx=9 "$name.7z" "$name/" > /dev/null
    echo "✨ Done: $name.7z"
}

############################################################
# 📦 초고압축 tar.xz 생성 (folder → folder.tar.xz)
############################################################
# @desc: 지정 폴더를 .tar.xz로 초고압축
# @usage: txz <folder>
txz() {
    local name="${1%/}"
    echo "📦 Creating $name.tar.xz ..."
    tar -cJf "$name.tar.xz" "$name/"
    echo "✨ Done: $name.tar.xz"
}

############################################################
# 📦 ZIP 압축 해제 (file → 같은 이름 폴더)
############################################################
# @desc: ZIP 계열 파일을 같은 이름의 폴더에 압축 해제
# @usage: unzd <file.zip>
unzd() { unzip "$1" -d "${1%.*}"; }

############################################################
# 🔬 .NET 디컴파일 (STS2 모딩)
############################################################
# @desc: dotnet-ildasm이 netcoreapp2.2 대상 화석 툴이라 최신 런타임으로 roll-forward 필요
# @usage: dotnet-ildasm <assembly.dll>
alias dotnet-ildasm='DOTNET_ROLL_FORWARD=LatestMajor ~/.dotnet/tools/dotnet-ildasm'

############################################################
# ⚾ dugout: 여러 프로젝트의 코딩 AI를 지켜보고 지시하기 (토론·작업, 웹과 Discord)
############################################################
# 설치 위치 (다른 머신에서 경로가 다르면 덮어쓰기)
: ${DUGOUT_HOME:=$HOME/20_Dev/dugout}

# @desc: 대화방을 만들어 토론 시작, 또는 기존 방에 이어서 말하기 (옵션은 dugout --help)
# @usage: dugout "메시지" [--cwd 폴더] [--first codex] [--max-rounds N] [--lang en] | dugout --room <방ID> "메시지"
dugout() {
    [[ -f "${DUGOUT_HOME:-$HOME/20_Dev/dugout}/debate.mjs" ]] || { echo "❌ dugout 없음: ${DUGOUT_HOME:-$HOME/20_Dev/dugout}"; return 1; }
    node "${DUGOUT_HOME:-$HOME/20_Dev/dugout}/debate.mjs" "$@"
}

# @desc: dugout 웹 UI 서버를 켜고 브라우저로 연다 (서버 코드가 바뀌면 알아서 재시작, Ctrl-C로 종료)
# @usage: dugout-ui [--port 4747]
dugout-ui() {
    [[ -f "${DUGOUT_HOME:-$HOME/20_Dev/dugout}/ui/server.mjs" ]] || { echo "❌ dugout 없음: ${DUGOUT_HOME:-$HOME/20_Dev/dugout}"; return 1; }
    local port=4747
    [[ "$1" == "--port" && -n "$2" ]] && port="$2"
    ( sleep 1 && open "http://localhost:$port" ) &!
    node --watch "${DUGOUT_HOME:-$HOME/20_Dev/dugout}/ui/server.mjs" --port "$port"
}

# @desc: duggle (dugout의 새 이름). 인자 없이 치면 웹 화면을 연다
# @usage: duggle | duggle claude | duggle "메시지"
duggle() { dugout "$@"; }

# @desc: duggle 웹 UI 서버를 켜고 브라우저로 연다 (dugout-ui와 같다)
# @usage: duggle-ui [--port 4747]
duggle-ui() { dugout-ui "$@"; }
