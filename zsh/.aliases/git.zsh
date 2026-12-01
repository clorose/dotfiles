############################################################
# 🐙 Git 기본 명령어
############################################################
alias gs="git status"
alias gss="git status -s"
alias ga="git add"
alias gaa="git add ."
alias gc="git commit"
alias gcm="git commit -m"
alias gca="git commit --amend"
alias goops="git commit --amend --no-edit"
alias gpl="git pull"
alias gps="git push"

############################################################
# 🌿 브랜치 관련 (Modern Git: switch/restore 기반)
############################################################
alias gsw="git switch"
alias gswc="git switch -c"

############################################################
# 🔍 변경사항 확인
############################################################
alias gd="git diff"
alias gdh="git diff HEAD"
alias gds="git diff --staged"
alias gnew="git ls-files --others --exclude-standard"

# @desc: git diff HEAD 결과를 diff.txt로 저장
# @usage: gdiff
gdiff() {
    git diff HEAD > diff.txt
    echo "✅ diff.txt"
}

# @desc: 새 파일(untracked) 내용을 new.txt로 저장
# @usage: gnewf
gnewf() {
    # (0): NUL 구분이라 공백 파일명도 안전 / new.txt 자신(이전 결과)은 제외
    local -a files=(${(0)"$(git ls-files -z --others --exclude-standard)"})
    files=(${files:#new.txt})
    (( $#files )) || { echo "✨ 새 파일 없음"; return 0; }
    # --: '-'로 시작하는 파일명을 옵션으로 오인하지 않게
    bat -- "${files[@]}" > new.txt && echo "✅ new.txt"
}

############################################################
# 📜 로그 보기
############################################################
alias glg="git log --graph --oneline"

############################################################
# ♻ 되돌리기 / 리셋
############################################################
# 스테이징된 변경만 취소 (파일 내용은 건드리지 않음 – 안전)
alias grs="git restore --staged"

############################################################
# 📦 Stash
############################################################
alias gst="git stash"
alias gstp="git stash pop"
alias gstl="git stash list"

############################################################
# 🔄 main/master/develop 자동 동기화
############################################################
# @desc: main/master/develop 존재 여부에 따라 자동 pull 후 원래 브랜치 복귀
# @usage: gsync
gsync() {
    local current_branch
    current_branch=$(git branch --show-current)

    # 1. 안전장치: 수정 중이면 중단
    if ! git diff --quiet || ! git diff --cached --quiet; then
        echo "⛔️ 수정사항(Uncommitted changes)이 있어 중단합니다."
        return 1
    fi

    # 2. main 업데이트
    if git show-ref --verify --quiet refs/heads/main; then
        echo "🔄 Syncing main..."
        git switch main && git pull || return 1
    fi

    # 3. master 업데이트
    if git show-ref --verify --quiet refs/heads/master; then
        echo "🔄 Syncing master..."
        git switch master && git pull || return 1
    fi

    # 4. develop 업데이트
    if git show-ref --verify --quiet refs/heads/develop; then
        echo "🔄 Syncing develop..."
        git switch develop && git pull || return 1
    fi

    # 5. 원래 브랜치 복귀
    if [[ "$(git branch --show-current)" != "$current_branch" ]]; then
        echo "🔙 Returning to $current_branch..."
        git switch "$current_branch"
    else
        echo "✅ Already on $current_branch. Done."
    fi
}

############################################################
# 🧹 merged 브랜치 정리
############################################################
# @desc: main/master/develop(있는 것 중 첫 번째)에 이미 머지된 브랜치를 일괄 삭제
# @usage: gbclean
gbclean() {
    local base
    for base in main master develop ''; do
        [[ -n $base ]] && git show-ref --verify --quiet "refs/heads/$base" && break
    done
    [[ -z $base ]] && { echo "⛔️ main/master/develop 브랜치가 없습니다."; return 1; }

    # 이름이 정확히 main/master/develop인 것, worktree에 체크아웃된 것(현재 브랜치 포함)은 제외
    local -a branches=(${(f)"$(
        git branch --merged "$base" --format='%(refname:short)%09%(worktreepath)' \
            | awk -F'\t' '$2 == "" && $1 !~ /^(main|master|develop)$/ { print $1 }'
    )"})

    if (( ! $#branches )); then
        echo "✨ 삭제할 브랜치가 없습니다."
        return 0
    fi

    echo "🧹 ${base}에 머지되어 삭제될 브랜치:"
    print -l -- "${branches[@]}"

    read "ans?⚠️ 위 브랜치를 삭제할까요? (y/N): "
    [[ "$ans" == "y" ]] || return

    git branch -d -- "${branches[@]}"
}