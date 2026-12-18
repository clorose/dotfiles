##############################################
# 🔍 FZF & macOS Utility Toolkit (FINAL)
##############################################

# --------------------------------------------
# ⚙️ Global Excludes & Project Roots
# --------------------------------------------
# zsh 배열은 export가 안 되므로 셸 변수로 둠
FD_EXCLUDES=(
    --exclude Library
    --exclude .git
    --exclude node_modules
    --exclude .DS_Store
    --exclude dist
    --exclude build
)

PROJECT_DIRS=(
    ~/20_Dev
)

export FZF_PREVIEW="bat --color=always --style=numbers --line-range=:200 {} 2>/dev/null || cat {}"


# --------------------------------------------
# 📂 파일 선택 → VSCode 열기
# --------------------------------------------
# @desc: 파일 선택 후 VSCode로 열기
# @usage: fzf_code
fzf_code() {
    local file
    file=$(fd . --type f "${FD_EXCLUDES[@]}" \
        | fzf --preview "$FZF_PREVIEW") || return
    code "$file"
}

# --------------------------------------------
# 📂 파일 선택 → Finder 열기
# --------------------------------------------
# @desc: 파일 선택 후 Finder로 열기
# @usage: fzf_open
fzf_open() {
    local file
    file=$(fd . --type f "${FD_EXCLUDES[@]}" \
        | fzf --preview "$FZF_PREVIEW") || return
    open "$file"
}


# --------------------------------------------
# 📁 디렉토리 이동 (인자 사용)
# --------------------------------------------
# @desc: 시작 경로에서 디렉토리 선택 후 이동
# @usage: fzfcd [path]
# @example: fzfcd ~/20_Dev
fzfcd() {
    local start_path="${1:-$HOME}"
    local dir
    dir=$(fd . --type d "${FD_EXCLUDES[@]}" "$start_path" \
        | fzf --preview "eza --tree --level=2 --color=always {} 2>/dev/null") || return
    cd "$dir" || return
}

# --------------------------------------------
# 📁 프로젝트 빠른 이동
# --------------------------------------------
# @desc: PROJECT_DIRS 안에서 프로젝트 선택 후 이동
# @usage: fzf_project
fzf_project() {
    local dir
    # (N/): 실제로 있는 디렉토리만 / 하나도 없으면 fd가 현재 폴더를 뒤지므로 중단
    local -a roots=(${^PROJECT_DIRS}(N/))
    (( $#roots )) || { echo "❌ PROJECT_DIRS 폴더가 하나도 없습니다: ${PROJECT_DIRS[*]}"; return 1; }
    dir=$(fd . --type d --max-depth 2 "${FD_EXCLUDES[@]}" "${roots[@]}" \
        | fzf --preview "eza --tree --level=2 --color=always {} 2>/dev/null") || return
    cd "$dir" || return
}


# --------------------------------------------
# 🧭 최근 방문 디렉토리 이동
# --------------------------------------------
# @desc: 최근 방문 디렉토리 선택 후 이동 (zoxide)
# @usage: fzf_recent_dir
fzf_recent_dir() {
    local dir
    dir=$(zoxide query -l \
        | fzf --preview "eza --tree --level=2 --color=always {} 2>/dev/null") || return
    cd "$dir" || return
}

# --------------------------------------------
# 🔎 빠른 이름·내용 검색 (fd / ripgrep)
# --------------------------------------------
# @desc: 파일/폴더 이름 검색 (fd)
# @usage: search <keyword>
# @example: search config
search() {
    [[ -z "$1" ]] && echo "❗ Usage: search <keyword>" && return 1
    fd -i "$1"
}

# @desc: 파일 내용 검색 (ripgrep)
# @usage: search-in <keyword>
# @example: search-in "TODO:"
search-in() {
    [[ -z "$1" ]] && echo "❗ Usage: search-in <keyword>" && return 1
    rg --color=always -i "$1" .
}

